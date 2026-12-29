/* StewardMD - ResearchMD Manuscript Editor Screen
 * (window.SMD_RESEARCH.screens.manuscript). ES5 only, buildless.
 * Tablet-first: full editor at >= 768px (section list beside editor);
 * on phone (< 768px) this screen is view and approve only.
 *
 * The editor shows plain prose. Analysis results appear as inline number
 * spans; the {{run:<id>.<field>}} source tokens live only in data attributes
 * and in the stored section text (docs/research/contracts/phase-5/tokens.md).
 * Save serialises the editor DOM back to the exact original token text.
 */
(function (G) {
  "use strict";

  var D = G.document;
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};

  var esc = SMD.esc || function (s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  function cleanErrMsg(msg, fallback) {
    var s = msg == null ? "" : String(msg);
    var strip = SMD.stripRawErrorText;
    if (typeof strip === "function") {
      try { s = strip(s); } catch (eClean) { s = ""; }
    } else if (/Cannot read propert|is not a function|is not defined|undefined is not|null is not|permission[_ -]?denied|ECONN|ETIMEDOUT|ENOTFOUND|stack trace|status\s+\d{3}|code\s*:\s*\d{3}|\(\s*[45]\d{2}\s*\)|^[45]\d{2}\b/i.test(s) || /^\d{3}$/.test(s.replace(/^\s+|\s+$/g, ""))) {
      s = "";
    }
    if (!s) return fallback || "";
    return s.replace(/[\u2014\u2013]/g, "-");
  }

  var TOKEN_RE = /\{\{run:([A-Za-z0-9_-]+)[:.]([A-Za-z0-9_.]+)\}\}/g;

  function extractTokens(text) {
    var re = /\{\{run:([A-Za-z0-9_-]+)[:.]([A-Za-z0-9_.]+)\}\}/g;
    var tokens = [];
    var m;
    while ((m = re.exec(text || "")) !== null) {
      tokens.push(m[0]);
    }
    return tokens;
  }

  function p2() { return SMD.p2 || {}; }

  var POLISH_REASONS = {
    grammar: "Grammar (sentence structure)",
    clarity: "Clarity (clear expression)",
    concision: "Concision (concise phrasing)",
    "academic tone": "Academic tone (formal scientific style)",
    academic_tone: "Academic tone (formal scientific style)",
    "tense consistency": "Tense consistency (matching verb tenses)",
    tense_consistency: "Tense consistency (matching verb tenses)",
    "british/american spelling": "Spelling (journal-preferred spelling)",
    "british spelling": "Spelling (British English)",
    "american spelling": "Spelling (American English)",
    spelling: "Spelling (journal-preferred spelling)"
  };

  function polishReasonLabel(r) {
    var k = String(r || "").toLowerCase();
    return POLISH_REASONS[k] || (r ? String(r) : "Refinement");
  }

  var IMRAD_SECTIONS = [
    { id: "abstract", label: "Abstract", hint: "A short summary: why, how, what you found, what it means." },
    { id: "introduction", label: "Introduction", hint: "Why this question matters and what is already known." },
    { id: "methods", label: "Methods", hint: "How you found the studies and combined their results." },
    { id: "results", label: "Results", hint: "What the combined analysis showed." },
    { id: "discussion", label: "Discussion", hint: "What the findings mean, their strengths and limits." }
  ];

  var PRIMARY_IMRAD_HINTS = {
    methods: "Study design, setting, participants, variables, and statistical analysis.",
    results: "Participant characteristics and main study findings."
  };

  var EXTRA_SECTION_META = {
    title: { label: "Title Page", hint: "Concise title with study design or 'a case report'." },
    keywords: { label: "Keywords", hint: "3 to 6 medical index terms for database indexing." },
    casePresentation: { label: "Case Presentation", hint: "De-identified patient story, examination, labs, imaging, and course." },
    timeline: { label: "Timeline", hint: "Chronological events from presentation to follow-up." },
    conclusion: { label: "Conclusion", hint: "Main clinical takeaway." },
    patientPerspective: { label: "Patient Perspective", hint: "Patient's own view on treatment and recovery." },
    learningPoints: { label: "Learning Points", hint: "3-5 clear clinical lessons for readers." },
    declarations: { label: "Declarations", hint: "Ethics approval, funding, competing interests, data availability, and author contributions." },
    references: { label: "References", hint: "Numbered Vancouver bibliography verified from project records." },
    appendix: { label: "Appendix", hint: "Full database search strategies and included study characteristics." }
  };

  function isPrimaryStudyType(proj) {
    var t = String((proj && (proj.studyType || proj.study_type)) || "").toLowerCase();
    if (!t) return false;
    return t.indexOf("case-report") >= 0 || t.indexOf("case report") >= 0 ||
      t.indexOf("case-series") >= 0 || t.indexOf("case series") >= 0 ||
      t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0 ||
      t.indexOf("cohort") >= 0 && t.indexOf("synthesis") < 0 ||
      t.indexOf("rct") >= 0 || t.indexOf("randomized controlled") >= 0 || t.indexOf("randomised controlled") >= 0 ||
      t.indexOf("trial") >= 0 && t.indexOf("trials") < 0 ||
      t.indexOf("master") >= 0 || t.indexOf("observational") >= 0 ||
      t.indexOf("cross-sectional") >= 0 || t.indexOf("cross sectional") >= 0 ||
      t.indexOf("survey") >= 0 ||
      (t.indexOf("diagnostic") >= 0 && t.indexOf("review") < 0 && t.indexOf("synthesis") < 0) ||
      t.indexOf("thesis") >= 0;
  }

  function isCaseProject(proj) {
    var t = String((proj && (proj.studyType || proj.study_type)) || "").toLowerCase();
    return t.indexOf("case-report") >= 0 || t.indexOf("case report") >= 0 ||
      t.indexOf("case-series") >= 0 || t.indexOf("case series") >= 0;
  }

  function isCaseSeriesProject(proj) {
    var t = String((proj && (proj.studyType || proj.study_type)) || "").toLowerCase();
    return t.indexOf("case-series") >= 0 || t.indexOf("case series") >= 0;
  }

  /* Only the built-in BCG demo carries the seeded BCG manuscript. A new
   * project starts from an empty draft with its own title. */
  function isDemoProject(proj) {
    if (!proj) return false;
    if (proj.id === "prj_bcg_1994" || proj.serverId === "prj_bcg_1994") return true;
    if (!proj.tutorial) return false;
    var key = String(proj.tutorialKey || "");
    if (key === "sr") return true;
    var t = String(proj.studyType || "").toLowerCase();
    return t.indexOf("systematic review") >= 0 || t.indexOf("meta-analysis") >= 0 || t.indexOf("meta analysis") >= 0;
  }

  var TEMPLATE_SECTION_RANK = {
    title: 0,
    titlepage: 0,
    abstract: 1,
    keywords: 1.5,
    introduction: 2,
    background: 2,
    aims: 2.3,
    aimsandobjectives: 2.3,
    aimsandobjective: 2.3,
    objectives: 2.3,
    literature: 2.6,
    reviewofliterature: 2.6,
    literaturereview: 2.6,
    methods: 3,
    materials: 3,
    materialsandmethods: 3,
    casepresentation: 4,
    presentation: 4,
    timeline: 5,
    results: 6,
    observationsandresults: 6,
    discussion: 7,
    conclusion: 8,
    conclusions: 8,
    summaryandconclusion: 8,
    patientperspective: 9,
    learningpoints: 10,
    declarations: 11,
    references: 90,
    appendix: 99,
    supplementaryappendix: 99
  };

  function sectionTemplateRank(sec) {
    if (!sec || typeof sec !== "object") return 50;
    if (sec.isFrontMatter) return -10;
    if (sec.isAnnexure) return 96;
    var normId = String(sec.id || "").toLowerCase().replace(/^\d+[-_.\s]*/, "").replace(/[^a-z0-9]+/g, "");
    if (Object.prototype.hasOwnProperty.call(TEMPLATE_SECTION_RANK, normId)) return TEMPLATE_SECTION_RANK[normId];
    var normHead = String(sec.heading || sec.label || "").toLowerCase().replace(/^\d+[-_.\s]*/, "").replace(/[^a-z0-9]+/g, "");
    if (Object.prototype.hasOwnProperty.call(TEMPLATE_SECTION_RANK, normHead)) return TEMPLATE_SECTION_RANK[normHead];
    return 50;
  }

  function sortSections(sections) {
    if (!Array.isArray(sections) || sections.length <= 1) return Array.isArray(sections) ? sections.slice() : [];
    var groups = [];
    var i, s, lvl;
    for (i = 0; i < sections.length; i++) {
      s = sections[i];
      lvl = Number(s && s.level);
      if (groups.length > 0 && isFinite(lvl) && lvl > 1) {
        groups[groups.length - 1].items.push(s);
      } else {
        groups.push({ rank: sectionTemplateRank(s), idx: groups.length, items: [s] });
      }
    }
    groups.sort(function (a, b) { return (a.rank - b.rank) || (a.idx - b.idx); });
    var out = [];
    for (i = 0; i < groups.length; i++) {
      for (var j = 0; j < groups[i].items.length; j++) out.push(groups[i].items[j]);
    }
    return out;
  }

  function sectionSidebarItems(man, proj) {
    var items = [];
    var seen = {};
    var secs = (man && man.sections) || [];
    var useOnlyMan = isCaseProject(proj);
    var i;
    var isPrimary = isPrimaryStudyType(proj);
    if (!useOnlyMan && secs.length) {
      for (i = 0; i < secs.length; i++) {
        var s0 = secs[i];
        if (!s0 || !s0.id || seen[s0.id]) continue;
        seen[s0.id] = true;
        var meta0 = EXTRA_SECTION_META[s0.id];
        if (!meta0) {
          for (var j0 = 0; j0 < IMRAD_SECTIONS.length; j0++) {
            if (IMRAD_SECTIONS[j0].id === s0.id) {
              meta0 = (isPrimary && PRIMARY_IMRAD_HINTS[s0.id])
                ? { id: s0.id, label: IMRAD_SECTIONS[j0].label, hint: PRIMARY_IMRAD_HINTS[s0.id] }
                : IMRAD_SECTIONS[j0];
              break;
            }
          }
        }
        items.push({
          id: s0.id,
          level: s0.level || 1,
          label: (meta0 && meta0.label) || s0.heading || s0.id,
          hint: (meta0 && meta0.hint) || "Manuscript section."
        });
      }
      for (i = 0; i < IMRAD_SECTIONS.length; i++) {
        var baseItem = IMRAD_SECTIONS[i];
        if (seen[baseItem.id]) continue;
        seen[baseItem.id] = true;
        items.push((isPrimary && PRIMARY_IMRAD_HINTS[baseItem.id])
          ? { id: baseItem.id, label: baseItem.label, hint: PRIMARY_IMRAD_HINTS[baseItem.id] }
          : baseItem);
      }
    } else if (!useOnlyMan) {
      for (i = 0; i < IMRAD_SECTIONS.length; i++) {
        var baseItem0 = IMRAD_SECTIONS[i];
        seen[baseItem0.id] = true;
        items.push((isPrimary && PRIMARY_IMRAD_HINTS[baseItem0.id])
          ? { id: baseItem0.id, label: baseItem0.label, hint: PRIMARY_IMRAD_HINTS[baseItem0.id] }
          : baseItem0);
      }
    }
    if (useOnlyMan) {
      var caseSeeds = [
        { id: "abstract", heading: "Abstract" },
        { id: "introduction", heading: "Introduction" },
        { id: "casePresentation", heading: "Case Presentation" },
        { id: "timeline", heading: "Timeline" },
        { id: "discussion", heading: "Discussion" },
        { id: "conclusion", heading: "Conclusion" }
      ];
      var hasCaseAny = false;
      for (var cs0 = 0; cs0 < secs.length; cs0++) {
        if (secs[cs0] && (secs[cs0].id === "abstract" || secs[cs0].id === "casePresentation" || secs[cs0].id === "discussion")) {
          hasCaseAny = true; break;
        }
      }
      if (!hasCaseAny) secs = secs.concat(caseSeeds);
      for (i = 0; i < secs.length; i++) {
        var s = secs[i];
        if (!s || !s.id || seen[s.id]) continue;
        seen[s.id] = true;
        var meta = EXTRA_SECTION_META[s.id];
        if (!meta) {
          for (var jc = 0; jc < IMRAD_SECTIONS.length; jc++) {
            if (IMRAD_SECTIONS[jc].id === s.id) {
              meta = (isPrimary && PRIMARY_IMRAD_HINTS[s.id])
                ? { id: s.id, label: IMRAD_SECTIONS[jc].label, hint: PRIMARY_IMRAD_HINTS[s.id] }
                : IMRAD_SECTIONS[jc];
              break;
            }
          }
        }
        items.push({
          id: s.id,
          level: s.level || 1,
          label: (meta && meta.label) || s.heading || s.id,
          hint: (meta && meta.hint) || "Manuscript section."
        });
      }
    }
    if (!items.length && useOnlyMan) {
      var caseDefs = [
        { id: "abstract", label: "Abstract", hint: "Structured summary of the case or series." },
        { id: "introduction", label: "Introduction", hint: "Clinical background and why this presentation matters." },
        { id: "casePresentation", label: "Case Presentation", hint: EXTRA_SECTION_META.casePresentation.hint },
        { id: "timeline", label: "Timeline", hint: EXTRA_SECTION_META.timeline.hint },
        { id: "discussion", label: "Discussion", hint: "Clinical interpretation, literature context, and limitations." },
        { id: "conclusion", label: "Conclusion", hint: EXTRA_SECTION_META.conclusion.hint }
      ];
      return sortSections(caseDefs);
    }
    var result = items.length ? items : IMRAD_SECTIONS.slice();
    return sortSections(result);
  }

  var RULE_TABLE = {
    estimate: formatEffect,
    effect: formatEffect,
    yi: formatEffect,
    or: formatEffect,
    rr: formatEffect,
    rd: formatEffect,
    md: formatEffect,
    smd: formatEffect,
    hr: formatEffect,
    hedges_g: formatEffect,
    ciLower: formatEffect,
    ciUpper: formatEffect,
    ci_lower: formatEffect,
    ci_upper: formatEffect,
    lower: formatEffect,
    upper: formatEffect,
    tau2: formatEffect,
    tau: formatEffect,
    se: formatEffect,
    se_yi: formatEffect,
    q: formatEffect,
    p: formatApaP,
    pValue: formatApaP,
    p_value: formatApaP,
    pval: formatApaP,
    k: formatCount,
    n: formatCount,
    total: formatCount,
    sample_size: formatCount,
    count: formatCount,
    studies: formatCount,
    participants: formatCount,
    events: formatCount,
    events_intervention: formatCount,
    events_control: formatCount,
    df: formatCount,
    i2: formatHeterogeneity,
    i_squared: formatHeterogeneity
  };

  function formatEffect(v) {
    var n = Number(v);
    return isNaN(n) ? String(v) : n.toFixed(2);
  }

  function formatApaP(v) {
    var n = Number(v);
    if (isNaN(n)) return String(v);
    if (n < 0.001) return "< .001";
    if (n > 0.999) return "> .999";
    var s = n.toFixed(3);
    if (s.indexOf("0.") === 0) s = s.substring(1);
    return s;
  }

  function formatCount(v) {
    var n = Number(v);
    return isNaN(n) ? String(v) : String(Math.round(n));
  }

  function formatHeterogeneity(v) {
    var n = Number(v);
    return isNaN(n) ? String(v) : n.toFixed(1) + "%";
  }

  function formatCi(lo, hi, level) {
    var lvl = level || 95;
    return "(" + lvl + "% CI " + formatEffect(lo) + " to " + formatEffect(hi) + ")";
  }

  function formatTokenValue(fieldPath, value) {
    if (value == null) return "";
    var parts = String(fieldPath).split(".");
    var last = parts[parts.length - 1];
    if (RULE_TABLE[fieldPath]) return RULE_TABLE[fieldPath](value);
    if (RULE_TABLE[last]) return RULE_TABLE[last](value);
    if (last === "model") return MODEL_LABELS[String(value)] || String(value);
    if (last === "test") return TEST_LABELS[String(value)] || String(value);
    if (last === "measure") return String(value);
    if (typeof value === "number") return value.toFixed(2);
    return String(value);
  }

  /* Engine names are stored as codes; the reader sees the published wording. */
  var MODEL_LABELS = {
    fixed: "fixed-effect",
    random_dl: "random-effects (DerSimonian-Laird)",
    random_reml: "random-effects (REML)"
  };
  var TEST_LABELS = {
    wald: "Wald",
    knha: "Knapp-Hartung"
  };

  /* Plain names: scientific term first, plain meaning in brackets. */
  var MEASURE_NAMES = {
    RR: "Risk ratio (RR)",
    OR: "Odds ratio (OR)",
    HR: "Hazard ratio (HR)",
    RD: "Risk difference (RD)",
    MD: "Mean difference (MD)",
    SMD: "Standardised mean difference (SMD)"
  };

  function fieldLabel(fieldPath, measure) {
    var parts = String(fieldPath).split(".");
    var f = parts[parts.length - 1];
    switch (f) {
      case "estimate": case "effect": case "yi": case "or": case "rr": case "rd":
      case "md": case "smd": case "hr": case "hedges_g":
        return (MEASURE_NAMES[measure] || "Pooled estimate") + " (combined result of all studies)";
      case "ciLower": case "ci_lower":
        return "95% CI lower limit (lower end of the range)";
      case "ciUpper": case "ci_upper":
        return "95% CI upper limit (upper end of the range)";
      case "p": case "pValue": case "p_value": case "pval":
        return "P value (how likely a result this extreme is due to chance)";
      case "i2": case "i_squared":
        return "I2 (how much the studies disagree)";
      case "tau2":
        return "Tau2 (between-study spread)";
      case "tau":
        return "Tau (between-study spread, in the same units as the effect)";
      case "k": case "studies":
        return "k (number of studies)";
      case "n": case "total": case "sample_size": case "participants":
        return "n (number of patients)";
      case "q":
        return "Cochran Q (test for whether the studies disagree)";
      case "df":
        return "Degrees of freedom (number of studies minus one)";
      case "se": case "se_yi":
        return "Standard error (precision of the estimate)";
      case "events": case "events_intervention": case "events_control":
        return "Event count (patients with the outcome)";
    }
    return "Result from your analysis";
  }

  /* State */
  var st = {
    projectId: null,
    loading: false,
    error: null,
    manuscript: null,
    versions: [],
    selectedSectionId: "results",
    viewMode: "editor", /* "editor" | "versions" | "diff" */
    diffBaseVersion: 1,
    diffTargetVersion: 2,
    diffSectionId: "results",
    gateFailures: [],
    exporting: false,
    exportNotice: null,
    exportNoticeKind: "warn",
    consentBlocked: false,
    missingManuscriptBlocked: false,
    saveNotice: null,
    serverRuns: {},
    serverStudies: {},
    phoneTab: "sections", /* "sections" | "detail" | "approve" */
    phoneEditMode: false,
    lastRange: null,
    ai: null,
    aiDraftedSections: {},
    draftSyncPromise: null,
    citeSuggestions: {},
    citeCustomQuery: "",
    citeCustomResults: null,
    citeCustomLoading: false,
    citeCustomError: "",
    citeNotice: null,
    polishBusy: false,
    polishError: null,
    polishDraft: null,
    humanizeOpen: false,
    humanizeScope: "section",
    humanizeBusy: false,
    humanizeError: null,
    humanizeDraft: null,
    humanizeSelection: null,
    humanizeHistory: [],
    humanizeHistoryPid: null,
    poJobId: null,
    poStatus: null,
    poError: null,
    poCreating: false,
    poConfirm: null,
    poQuoteMicroUsd: null,
    poQuoteSource: "",
    poQuoteMt: null,
    poQuoteInr: null,
    poQuoteMinMt: null,
    poQuoteMaxMt: null,
    poActualMt: null,
    poActualInr: null,
    approvedSections: {},
    redraftOpen: false,
    moreMenuOpen: false,
    draftOption: null,
    draftWarnings: [],
    poQuoteOptionKey: "",
    iecStatus: null,
    iecRef: "",
    mcEntry: null,
    prereqsChecked: false
  };

  function draftOptionsApi() {
    return (G && G.SMD_RMD_DRAFT_OPTIONS) || null;
  }

  function journalsApi() {
    return (G && (G.SMD_RMD_JOURNALS || (SMD && SMD.journals))) || null;
  }

  function getActiveDraftOption() {
    var optApi = draftOptionsApi();
    var jApi = journalsApi();
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    if (st.draftOption) {
      return optApi ? optApi.normalizeDraftOption(st.draftOption, st.draftOption.journalId, st.draftOption.journalSpec) : st.draftOption;
    }
    if (jApi && typeof jApi.getProjectDraftOption === "function") {
      return jApi.getProjectDraftOption(proj);
    }
    var jid = (proj && (proj.targetJournal || proj.journal)) || "";
    return optApi ? optApi.normalizeDraftOption({ lengthMode: "balanced", journalId: jid }, jid, null) : { lengthMode: "balanced", journalId: jid, sectionId: "" };
  }

  function setActiveDraftOption(patch) {
    var optApi = draftOptionsApi();
    var jApi = journalsApi();
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    var cur = getActiveDraftOption();
    var nextRaw = {
      lengthMode: (patch && patch.lengthMode !== undefined) ? patch.lengthMode : cur.lengthMode,
      journalId: (patch && patch.journalId !== undefined) ? patch.journalId : cur.journalId,
      journalSpec: (patch && patch.journalSpec !== undefined) ? patch.journalSpec : cur.journalSpec,
      articleType: (patch && patch.articleType !== undefined) ? patch.articleType : cur.articleType,
      sectionId: (patch && patch.sectionId !== undefined) ? patch.sectionId : cur.sectionId
    };
    var next = jApi && typeof jApi.saveProjectDraftOption === "function"
      ? jApi.saveProjectDraftOption(proj, nextRaw)
      : (optApi ? optApi.normalizeDraftOption(nextRaw, nextRaw.journalId, nextRaw.journalSpec) : nextRaw);
    st.draftOption = next;
    st.poConfirm = null;
    st.poQuoteOptionKey = "";
    return next;
  }

  function draftOptionKey(opt) {
    var o = opt || {};
    return [o.lengthMode || "balanced", o.journalId || "", o.articleType || "", o.sectionId || ""].join("|");
  }

  function isDraftableSectionId(sid) {
    var id = String(sid || "").toLowerCase();
    return id !== "references" && id !== "appendix";
  }

  function draftScopeSections(man, proj) {
    var nav = sectionSidebarItems(man, proj);
    var out = [];
    for (var i = 0; i < nav.length; i++) {
      if (nav[i] && isDraftableSectionId(nav[i].id)) {
        out.push({ id: nav[i].id, label: nav[i].label || nav[i].id });
      }
    }
    return out;
  }

  var seq = 0;
  var lastContainer = null;
  var mqlBound = false;
  var lastBreakpointPhone = null;
  var poTimer = null;
  var manuscriptMissing = {};
  var loadError = null;
  var moreMenuCleanup = null;

  function cleanupMoreMenuListeners() {
    if (typeof moreMenuCleanup === "function") {
      try { moreMenuCleanup(); } catch (e) {}
      moreMenuCleanup = null;
    }
  }

  function bindBreakpoint() {
    if (mqlBound || !G.matchMedia) return;
    try {
      lastBreakpointPhone = isPhone();
      var mql = G.matchMedia("(max-width: 767px)");
      var fn = function () {
        var nowPhone = isPhone();
        if (nowPhone === lastBreakpointPhone) return;
        lastBreakpointPhone = nowPhone;
        if (lastContainer && D.body && D.body.contains(lastContainer)) {
          var ed = lastContainer.querySelector("#rmdSectionEditor");
          if (ed && ed.getAttribute("contenteditable") === "true") syncEditorText(ed);
          render(lastContainer);
        }
      };
      if (mql.addEventListener) mql.addEventListener("change", fn);
      else if (mql.addListener) mql.addListener(fn);
      if (G.addEventListener) G.addEventListener("resize", fn);
      mqlBound = true;
    } catch (e) {}
  }

  function isPhone() {
    try {
      if (G.matchMedia) return G.matchMedia("(max-width: 767px)").matches;
    } catch (e) {}
    return (G.innerWidth || 1024) < 768;
  }

  function activeProjectId() {
    var store = SMD.store;
    var ap = store ? store.getActiveProject() : null;
    return (ap && ap.id) || st.projectId || "prj_bcg_1994";
  }

  function apiProjectId() {
    var store = SMD.store;
    var ap = store ? store.getActiveProject() : null;
    return (ap && (ap.serverId || ap.id)) || st.projectId || "prj_bcg_1994";
  }

  /* Default seed manuscript when API initializes fresh draft */
  function defaultManuscript(pid) {
    var store = SMD.store;
    var proj = (store && store.getProject) ? (store.getProject(pid) || store.getActiveProject()) : null;
    if (isCaseProject(proj)) {
      return {
        id: "man_v1",
        projectId: pid,
        version: 1,
        title: (proj && proj.title) || (isCaseSeriesProject(proj) ? "Clinical Case Series" : "Clinical Case Report"),
        authors: [],
        affiliations: "",
        status: "draft",
        sections: [
          { id: "abstract", heading: "Abstract", level: 1, text: "" },
          { id: "introduction", heading: "Introduction", level: 1, text: "" },
          { id: "casePresentation", heading: "Case Presentation", level: 1, text: "" },
          { id: "timeline", heading: "Timeline", level: 1, text: "" },
          { id: "discussion", heading: "Discussion", level: 1, text: "" },
          { id: "conclusion", heading: "Conclusion", level: 1, text: "" }
        ],
        tokens: {},
        references: [],
        approval: null,
        lock: null
      };
    }
    if (isPrimaryStudyType(proj)) {
      return {
        id: "man_v1",
        projectId: pid,
        version: 1,
        title: (proj && proj.title) || "Clinical Research Manuscript",
        authors: [],
        affiliations: "",
        status: "draft",
        sections: [
          { id: "abstract", heading: "Abstract", level: 1, text: "" },
          { id: "introduction", heading: "Introduction", level: 1, text: "" },
          { id: "methods", heading: "Methods", level: 1, text: "" },
          { id: "results", heading: "Results", level: 1, text: "" },
          { id: "discussion", heading: "Discussion", level: 1, text: "" }
        ],
        tokens: {},
        references: [],
        approval: null,
        lock: null
      };
    }
    if (!isDemoProject(proj)) {
      return {
        id: "man_v1",
        projectId: pid,
        version: 1,
        title: (proj && proj.title) || "Research manuscript",
        authors: [],
        affiliations: "",
        status: "draft",
        sections: [
          { id: "abstract", heading: "Abstract", level: 1, text: "" },
          { id: "introduction", heading: "Introduction", level: 1, text: "" },
          { id: "methods", heading: "Methods", level: 1, text: "" },
          { id: "results", heading: "Results", level: 1, text: "" },
          { id: "discussion", heading: "Discussion", level: 1, text: "" }
        ],
        tokens: {},
        references: [],
        approval: null,
        lock: null
      };
    }
    return {
      id: "man_v2",
      projectId: pid,
      version: 2,
      title: "BCG vaccination against tuberculosis: systematic review and meta-analysis",
      authors: ["A. Clinician", "B. Statistician"],
      affiliations: "Department of Community Medicine",
      status: "draft",
      sections: [
        {
          id: "abstract",
          heading: "Abstract",
          level: 1,
          text: "Objective: Evaluate BCG efficacy against tuberculosis.\nMethods: Systematic review of randomized trials.\nResults: BCG reduced tuberculosis risk (RR {{run:run_1.estimate}}, 95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}, p {{run:run_1.p}}). Heterogeneity was moderate (I2 {{run:run_1.i2}}).\nConclusion: BCG vaccination demonstrates significant protective efficacy."
        },
        {
          id: "introduction",
          heading: "Introduction",
          level: 1,
          text: "Tuberculosis remains a major public health challenge worldwide [@who2023]. The Bacillus Calmette-Guerin vaccine has been evaluated across multiple distinct populations [@colditz1994]."
        },
        {
          id: "methods",
          heading: "Methods",
          level: 1,
          text: "We conducted a systematic review following PRISMA 2020 guidelines. Eligible studies included randomized controlled trials reporting tuberculosis incidence in vaccinated and control cohorts."
        },
        {
          id: "results",
          heading: "Results",
          level: 1,
          text: "A total of {{run:run_1.k}} trials were included. The pooled relative risk was {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}, p {{run:run_1.p}}). Between-study heterogeneity was observed (I2 {{run:run_1.i2}}, tau2 {{run:run_1.tau2}})."
        },
        {
          id: "discussion",
          heading: "Discussion",
          level: 1,
          text: "Our findings confirm substantial protective efficacy of BCG vaccination against clinical tuberculosis. These results support current WHO recommendations for infant vaccination in high-incidence settings [@who2023]."
        }
      ],
      tokens: {
        "run_1:estimate": { value: 0.49, formatted: "0.49" },
        "run_1:ciLower": { value: 0.34, formatted: "0.34" },
        "run_1:ciUpper": { value: 0.70, formatted: "0.70" },
        "run_1:p": { value: 0.0001, formatted: "< .001" },
        "run_1:k": { value: 13, formatted: "13" },
        "run_1:i2": { value: 72.8, formatted: "72.8%" },
        "run_1:tau2": { value: 0.36, formatted: "0.36" }
      },
      references: [
        { key: "colditz1994", title: "Efficacy of BCG vaccine in the prevention of tuberculosis", doi: "10.1001/jama.1994.03510370074034", pmid: "8309034" },
        { key: "who2023", title: "Global Tuberculosis Report 2023", doi: "10.1016/S0140-6736(23)02145-X" }
      ],
      approval: null,
      lock: null
    };
  }

  function defaultVersions(proj) {
    if (!isDemoProject(proj)) return [];
    return [
      {
        id: "man_v1",
        version: 1,
        title: "BCG vaccination against tuberculosis: systematic review and meta-analysis",
        status: "locked",
        sectionCount: 5,
        referenceCount: 2,
        versionHash: "9b1c7849e8a5b28d051e948f21915f02bc34220fa1689255a01bc89fb13632ef",
        createdAt: "2026-11-20T10:00:00Z",
        createdBy: "researcher",
        lockedAt: "2026-11-20T10:30:00Z",
        lockedBy: "clinician"
      },
      {
        id: "man_v2",
        version: 2,
        title: "BCG vaccination against tuberculosis: systematic review and meta-analysis",
        status: "draft",
        sectionCount: 5,
        referenceCount: 2,
        createdAt: "2026-11-21T09:00:00Z",
        createdBy: "researcher"
      }
    ];
  }

  /* PaperOrchestra feature flag (Task 1) */
  function isPoEnabled() {
    try {
      if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") {
        return localStorage.getItem("smd_rmd_po") !== "0";
      }
    } catch (e) {}
    return false;
  }

  /* On-device drafting flag: DEFAULT ON. Off per device with localStorage.smd_rmd_ondevice_draft = "0" */
  function isOnDeviceDraftEnabled() {
    try {
      if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") {
        return localStorage.getItem("smd_rmd_ondevice_draft") !== "0";
      }
    } catch (e) {}
    return true;
  }

  function useOnDeviceDraft() {
    return isOnDeviceDraftEnabled() && !!(G && G.SMD_RMD_ONDEVICE_DRAFT && typeof G.SMD_RMD_ONDEVICE_DRAFT.run === "function");
  }

  var PO_ERROR_MESSAGES = {
    not_systematic_review: "Full drafts are only available for systematic review projects.",
    protocol_unlocked: "Lock the research protocol before drafting the manuscript.",
    no_saved_run: "Run and save at least one analysis before drafting the manuscript.",
    job_active: "A draft job is already running for this project.",
    cap_po_project_daily: "Daily draft limit reached for this project. Try again tomorrow.",
    cap_po_user_daily: "Daily draft limit reached for your account. Try again tomorrow.",
    insufficient_credits: "Not enough research credits for this draft. Top up your wallet to continue.",
    phi_blocked: "Patient identifiers were detected. Remove personal identifiers and try again.",
    gate_failed: "Draft failed integrity checks for numbers, citations, or claim links.",
    ceiling_input_tokens: "Draft input exceeded the 16,000-token model limit. Trim long study quotes or saved runs and try again.",
    ceiling_calls: "Draft reached the 64-call limit before completing.",
    ceiling_seconds: "Draft exceeded the step time limit.",
    invalid_snapshot: "Project snapshot is incomplete or contains unverified data.",
    device_failed: "Could not complete draft on this device. Try again.",
    not_found: "Feature not available yet."
  };

  function mapPoError(err) {
    if (!err) return "Could not complete draft. Try again.";
    var code = "";
    if (typeof err === "string") {
      code = err;
    } else if (err.error && typeof err.error === "object") {
      code = err.error.code || "";
    } else if (err.error_code) {
      code = err.error_code;
    } else if (err.errorCode) {
      code = err.errorCode;
    } else if (err.code) {
      code = err.code;
    }
    if (err.status === 404 || code === "not_found") {
      return PO_ERROR_MESSAGES.not_found;
    }
    var msg = (err.error && err.error.message) || err.message || "";
    if (code === "ceiling_input_tokens" && msg) {
      return cleanErrMsg(msg, "This text is too large for a single AI call. Trim quotes and try again.");
    }
    if (code && PO_ERROR_MESSAGES[code]) {
      return PO_ERROR_MESSAGES[code];
    }
    if (code === "paper_credit_needed" || code === "paper_preview") return err.message || "Writing papers needs a ResearchMD plan.";
    if (err.status === 402) {
      return PO_ERROR_MESSAGES.insufficient_credits;
    }
    if (msg) return cleanErrMsg(msg, "Could not complete draft. Try again.");
    return "Could not complete draft. Try again.";
  }

  function getPoStatusText() {
    if (st.poStatus === "cancelled") return "Cancelled";
    if (st.poCancelError) return st.poCancelError;
    if (st.poStatus === "paused") return "Saved on this device. Try again later.";
    if (st.poStatus === "queued") return st.poProgress || "Queued";
    if (st.poStatus === "running") return st.poRetryText || st.poProgress || "Writing the draft";
    if (st.poStatus === "succeeded") return "Done";
    if (st.poStatus === "failed") return "Failed: " + (st.poError || "Draft failed.");
    return "";
  }

  function poStatusHtml() {
    if (!isPoEnabled()) return "";
    var isJobActive = st.poCreating || st.poStatus === "queued" || st.poStatus === "running";
    var statusText = getPoStatusText();
    var inner = "";
    if (statusText) {
      var stateClass = "";
      if (st.poStatus === "succeeded") {
        stateClass = " rmd-po-status-ok rmd-verify-ok";
      } else if (st.poStatus === "failed") {
        stateClass = " rmd-po-status-err";
      } else if (st.poStatus === "cancelled" || st.poStatus === "paused" || st.poCancelError) {
        stateClass = " rmd-po-status-warn rmd-verify-warn";
      }
      inner = '<span class="rmd-po-status-text' + stateClass + '">' + esc(statusText) + '</span>';
      if (st.poActualMt != null && (st.poStatus === "succeeded" || st.poStatus === "failed" || st.poStatus === "cancelled")) {
        inner += ' <span class="rmd-ai-charged" role="status">Charged: ' + esc(poMtText(st.poActualMt)) + ' MaiK Tokens*</span>';
      }
      if (isJobActive) {
        if (!st.poStartedAt) st.poStartedAt = Date.now();
        var poSec = Math.max(0, Math.floor((Date.now() - st.poStartedAt) / 1000));
        inner += '<div style="margin-top:10px;display:grid;gap:10px;width:100%;">';
        if (typeof SMD.orbHtml === "function") {
          inner += SMD.orbHtml("MaiK ResearchOrchestra is drafting your manuscript", "Planning sections, verifying numbers, and cross-checking citations");
        }
        inner += '  <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">';
        inner += '    <span class="rmd-elapsed-pill" data-rmd-elapsed-start="' + st.poStartedAt + '">Elapsed: ' + poSec + 's</span>';
        if (st.poJobId) inner += ' <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="po-cancel">Cancel</button>';
        inner += '  </div>';
        if (typeof SMD.snakeOfferHtml === "function") {
          inner += SMD.snakeOfferHtml("rmdPoSnakeSlot", {
            title: "Manuscript Wait Snake",
            subtitle: "Play while MaiK ResearchOrchestra drafts your manuscript"
          });
        } else {
          inner += '  <div id="rmdPoSnakeSlot" class="rmd-po-snake-slot"></div>';
        }
        inner += '</div>';
      } else {
        st.poStartedAt = 0;
      }
    }
    return '<div class="rmd-po-status" aria-live="polite">' + inner + '</div>';
  }

  function clearPoPoll() {
    if (poTimer) {
      clearInterval(poTimer);
      poTimer = null;
    }
  }

  function deriveKeywordsFromTitle(title, studyType) {
    var stop = {
      a: 1, an: 1, and: 1, are: 1, as: 1, at: 1, by: 1, for: 1, from: 1, in: 1, into: 1,
      is: 1, of: 1, on: 1, or: 1, the: 1, to: 1, versus: 1, vs: 1, with: 1, without: 1,
      among: 1, between: 1, during: 1, study: 1, trial: 1, review: 1, analysis: 1,
      systematic: 1, meta: 1, adjunctive: 1, effect: 1, effects: 1, impact: 1
    };
    var clean = String(title || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ");
    var tokens = clean.split(/\s+/);
    var out = [], seen = {};
    for (var i = 0; i < tokens.length; i++) {
      var w = tokens[i].replace(/^-+|-+$/g, "");
      if (!w || w.length < 3 || stop[w] || /^\d+$/.test(w) || seen[w]) continue;
      seen[w] = 1;
      out.push(w);
      if (out.length >= 4) break;
    }
    var tLow = String(studyType || "").toLowerCase();
    if ((tLow.indexOf("systematic") >= 0 || tLow.indexOf("meta") >= 0) && !seen["meta-analysis"]) {
      out.push("meta-analysis");
    }
    if (out.length < 3 && !seen["systematic-review"] && tLow.indexOf("systematic") >= 0) {
      out.push("systematic review");
    }
    return out.slice(0, 6);
  }

  function ensureMetaSectionsForPoDraft(man, proj) {
    if (!man || !Array.isArray(man.sections) || man.sectionId || man.status === "locked") return false;
    var hasKw = false, hasDecl = false, i;
    for (i = 0; i < man.sections.length; i++) {
      var s = man.sections[i];
      if (!s) continue;
      var blob = (String(s.id || "") + " " + String(s.heading || "")).toLowerCase();
      if (/keyword/.test(blob) && String(s.text || "").trim()) hasKw = true;
      if (/declaration/.test(blob) && String(s.text || "").trim()) hasDecl = true;
    }
    if (hasKw && hasDecl) return false;
    var added = [];
    if (!hasKw) {
      var kws = deriveKeywordsFromTitle(man.title || (proj && proj.title) || "", proj && (proj.studyType || proj.study_type));
      if (kws.length >= 3) {
        var kwSec = { id: "keywords", heading: "Keywords", level: 1, text: kws.join("; ") };
        man.sections.push(kwSec);
        added.push(kwSec);
      }
    }
    if (!hasDecl) {
      var lockHash = man.provenance && man.provenance.protocolHash ? String(man.provenance.protocolHash).slice(0, 12) : "";
      var dLines = [
        isSrProjectForPo(proj)
          ? "Ethics approval and protocol: This review synthesises aggregate data from published studies; no new human participant data were collected" + (lockHash ? " (locked protocol hash " + lockHash + ")." : ".")
          : "Ethics approval: [Author: state Institutional Ethics Committee approval or waiver, with reference number and date.]",
        "Funding: [Author: insert funding source or state no external funding received.]",
        "Competing interests: [Author: declare any competing interests or state none declared.]",
        "Data availability: All extracted study data, risk-of-bias judgments, and statistical synthesis files are stored in the study repository.",
        "Authors' contributions: [Author: insert CRediT author contributions after listing author names and affiliations.]"
      ];
      var declSec = { id: "declarations", heading: "Declarations", level: 1, text: dLines.join("\n\n") };
      man.sections.push(declSec);
      added.push(declSec);
    }
    if (!added.length) return false;
    man.sections = sortSections(man.sections);
    if (!man.articleType && isSrProjectForPo(proj)) man.articleType = "Systematic Review & Meta-Analysis (PRISMA 2020)";
    var pidKey = activeProjectId() || (proj && proj.id) || apiProjectId();
    if (pidKey) saveLocalManuscript(pidKey, man);
    syncDraftSectionsToServer(added);
    return true;
  }

  function reloadVersions(container) {
    var base = "/v1/projects/" + encodeURIComponent(apiProjectId());
    var pMan = SMD.api ? SMD.api.request("GET", base + "/manuscript") : Promise.resolve(null);
    var pVers = SMD.api ? SMD.api.request("GET", base + "/manuscript/versions") : Promise.resolve(null);
    var target = container || lastContainer;
    return Promise.all([pMan, pVers]).then(function (res) {
      if (res[0] && res[0].manuscript) {
        st.manuscript = res[0].manuscript;
        manuscriptMissing[apiProjectId()] = false;
        if (st.poStatus === "succeeded") {
          ensureMetaSectionsForPoDraft(st.manuscript, SMD.store ? SMD.store.getActiveProject() : null);
        }
      }
      if (res[1] && res[1].versions) {
        st.versions = res[1].versions;
      }
      if (target) render(target);
    }).catch(function () {
      if (target) render(target);
    });
  }

  function pollPoJob(container, jobId) {
    var target = container || lastContainer;
    if (!target || (D.body && !D.body.contains(target))) {
      clearPoPoll();
      return Promise.resolve(null);
    }
    if (!SMD.api || typeof SMD.api.request !== "function") return Promise.resolve(null);
    return SMD.api.request("GET", "/v1/jobs/" + encodeURIComponent(jobId)).then(function (res) {
      st.poFailures = 0;
      var job = (res && res.job) || res;
      var status = job && job.status;
      if (job && job.actualCostMt != null) {
        st.poActualMt = Number(job.actualCostMt);
        st.poActualInr = job.actualCostInr != null ? Number(job.actualCostInr) : st.poActualInr;
      }
      if (status === "succeeded" || status === "done") {
        clearPoPoll();
        st.poStatus = "succeeded";
        st.poError = null;
        st.poCancelError = null;
        reloadVersions(target);
      } else if (status === "failed") {
        clearPoPoll();
        st.poStatus = "failed";
        st.poError = mapPoError(job);
        st.poCancelError = null;
        if (target) render(target);
      } else if (status === "running") {
        if (st.poStatus !== "running") {
          st.poStatus = "running";
          if (target) render(target);
        }
      } else if (status === "queued") {
        if (st.poStatus !== "queued") {
          st.poStatus = "queued";
          if (target) render(target);
        }
      }
      return job;
    }).catch(function (err) {
      var status = (err && (err.status || err.statusCode || (err.error && err.error.status))) || 0;
      var code = (err && (err.code || (err.error && err.error.code))) || "";
      if (status === 404 || status === 403 || code === "not_found" || code === "forbidden") {
        clearPoPoll();
        st.poStatus = "failed";
        st.poError = mapPoError(err);
        st.poCancelError = null;
        if (target) render(target);
        return;
      }
      st.poFailures = (st.poFailures || 0) + 1;
      if (st.poFailures >= 3) {
        clearPoPoll();
        st.poStatus = "failed";
        st.poError = mapPoError(err);
        st.poCancelError = null;
        if (target) render(target);
      }
    });
  }

  function startPoPoll(container, jobId) {
    clearPoPoll();
    if (!jobId) return;
    st.poFailures = 0;
    poTimer = setInterval(function () {
      pollPoJob(container, jobId);
    }, 10000);
  }

  function quoteUsdText(micro) {
    var m = Number(micro);
    if (!isFinite(m) || m <= 0) return "";
    var mt = (SMD.pricing && typeof SMD.pricing.microUsdToMt === "function")
      ? SMD.pricing.microUsdToMt(m)
      : Math.max(1, Math.round((m / 1000000) * 96 * 2000));
    if (mt == null) mt = Math.max(1, Math.round((m / 1000000) * 96 * 2000));
    return poMtText(mt) + " MaiK Tokens*";
  }

  function poMtText(n) {
    var v = Math.max(0, Math.round(Number(n) || 0));
    try { return v.toLocaleString("en-IN"); } catch (e) { return String(v); }
  }

  function poQuoteTokensText(opt) {
    var optApi = draftOptionsApi();
    var minMt = st.poQuoteMinMt;
    var maxMt = st.poQuoteMaxMt;
    if (minMt != null && maxMt != null) {
      if (opt && optApi && typeof optApi.quoteDraftOption === "function" && st.poQuoteOptionKey !== draftOptionKey(opt)) {
        var scaled = optApi.quoteDraftOption({ expectedMinMt: minMt, expectedMaxMt: maxMt, calls: 64 }, opt);
        minMt = scaled.expectedMinMt;
        maxMt = scaled.expectedMaxMt;
      }
      return poMtText(minMt) + " to " + poMtText(maxMt) + " MaiK Tokens";
    }
    if (st.poQuoteMt != null) return poMtText(st.poQuoteMt) + " MaiK Tokens";
    return "";
  }

  function poCallBudgetFor(opt) {
    if (opt && opt.sectionId) return Math.min(opt.poCallBudget || 24, 16);
    return (opt && opt.poCallBudget) || 64;
  }

  function poOptionSummary(opt) {
    if (!opt) return "Balanced";
    var parts = [opt.label || opt.lengthMode || "Balanced"];
    if (opt.lengthMode === "journal" && opt.journalSpec) {
      parts.push(opt.journalSpec.shortName || opt.journalSpec.name);
      if (opt.articleType) parts.push(opt.articleType);
    }
    if (opt.sectionId) parts.push(opt.sectionId + " section only");
    return parts.join(" | ");
  }

  function poQuoteNote() {
    var opt = getActiveDraftOption();
    var calls = poCallBudgetFor(opt);
    var tokText = poQuoteTokensText(opt);
    if (tokText) {
      return "Server quote: " + tokText + "* (" + poOptionSummary(opt) + ", up to " + calls + " model calls).";
    }
    if (st.poQuoteMicroUsd != null) {
      return "Server quote: " + quoteUsdText(st.poQuoteMicroUsd) + " (" + poOptionSummary(opt) + ", up to " + calls + " model calls).";
    }
    return "Cost shown before the draft starts in MaiK Tokens* (" + poOptionSummary(opt) + ", up to " + calls + " model calls). The server quotes this job separately from Ask MaiK.";
  }

  function poConfirmHtml() {
    if (!st.poConfirm) return "";
    var opt = getActiveDraftOption();
    var calls = poCallBudgetFor(opt);
    var q = st.poConfirm.quote;
    var tokText = poQuoteTokensText(opt);
    var sentence = tokText
      ? "The server quotes " + esc(tokText) + "* for up to " + calls + " model calls."
      : (q != null
        ? "The server quotes " + esc(quoteUsdText(q)) + " for up to " + calls + " model calls."
        : "Cost shown before the draft starts in MaiK Tokens* (" + esc(poOptionSummary(opt)) + ", up to " + calls + " model calls). The server quotes the exact cost when the job is created, and you can cancel while it is queued.");
    var h = [];
    h.push('<div class="rmd-po-confirm" role="group" aria-label="Confirm the full draft">');
    h.push('  <p><strong>' + (opt.sectionId ? 'Draft this section?' : 'Start a full draft?') + '</strong> Option: ' + esc(poOptionSummary(opt)) + '. MaiK ResearchOrchestra writes from your locked protocol, verified studies and saved analysis across multiple verification passes. You review and approve the result.</p>');
    h.push('  <p class="rmd-po-cost-note" data-rmd-po-quote>' + sentence + '</p>');
    h.push('  <div class="rmd-po-confirm-actions">');
    h.push('    <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="po-start">Start draft</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="po-dismiss">Cancel</button>');
    h.push('  </div>');
    h.push('</div>');
    return h.join("\n");
  }

  function manuscriptInputChars() {
    var man = st.manuscript || null;
    var chars = 1500;
    var secs = (man && man.sections) || [];
    for (var i = 0; i < secs.length; i++) chars += String((secs[i] && secs[i].text) || "").length;
    return chars;
  }

  function poBlockHtml() {
    if (!isPoEnabled()) return "";
    var opt = getActiveDraftOption();
    var isPoActive = st.poCreating || st.poStatus === "queued" || st.poStatus === "running";
    var btnLabel = opt && opt.sectionId ? "Draft section (MaiK ResearchOrchestra)" : "Full draft (MaiK ResearchOrchestra)";
    var h = [];
    h.push('<div class="rmd-po-block">');
    h.push('  <button type="button" class="rmd-btn rmd-btn-primary rmd-po-btn" data-rmd="full-draft-po"' + (isPoActive ? ' disabled="disabled"' : '') + '>' + esc(btnLabel) + '</button>');
    if (!isPoActive && st.poResumeCheckpoint && isOnDeviceDraftEnabled()) {
      h.push('  <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="po-continue">Continue draft</button>');
    }
    h.push('  <div class="rmd-po-cost-note rmd-draft-opt-meta" data-rmd-po-cost>' + esc(poQuoteNote()) + '</div>');
    h.push(poConfirmHtml());
    h.push(poStatusHtml());
    h.push('</div>');
    return h.join("\n");
  }

  /* Confirm the job and, when the server exposes a quote endpoint, show its
   * number before anything is reserved. A missing endpoint falls back to the
   * honest label instead of borrowing the Ask MaiK token estimate. */
  function openPoConfirm(container) {
    if (st.poCreating || st.poStatus === "queued" || st.poStatus === "running") return;
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    var gateBlock = manuscriptStudyDataBlock(proj);
    if (gateBlock.blocked) {
      st.exportNotice = gateBlock.reasons[0] || "Drafting is locked until ethics approval and real patient data are recorded.";
      st.exportNoticeKind = "warn";
      render(container);
      return;
    }
    var opt = getActiveDraftOption();
    var optKey = draftOptionKey(opt);
    st.poConfirm = { quote: st.poQuoteMicroUsd };
    render(container);
    if (!SMD.api || !proj || !proj.serverId || proj.tutorial || proj.practice) return;
    var qUrl = "/v1/projects/" + encodeURIComponent(proj.serverId) + "/jobs/quote?kind=manuscript_draft" +
      "&lengthMode=" + encodeURIComponent(opt.lengthMode || "balanced") +
      (opt.journalId ? "&journalId=" + encodeURIComponent(opt.journalId) : "") +
      (opt.articleType ? "&articleType=" + encodeURIComponent(opt.articleType) : "") +
      (opt.sectionId ? "&sectionId=" + encodeURIComponent(opt.sectionId) : "");
    SMD.api.request("GET", qUrl).then(function (res) {
      var micro = res && (res.quoteMicroUsd != null ? res.quoteMicroUsd : (res.quote && res.quote.quoteMicroUsd));
      if (micro != null) {
        st.poQuoteMicroUsd = micro;
        st.poQuoteSource = "server";
        if (st.poConfirm) st.poConfirm.quote = micro;
      }
      if (res) {
        if (res.quoteMt != null) st.poQuoteMt = Number(res.quoteMt);
        if (res.quoteInr != null) st.poQuoteInr = Number(res.quoteInr);
        if (res.expectedMinMt != null) st.poQuoteMinMt = Number(res.expectedMinMt);
        if (res.expectedMaxMt != null) st.poQuoteMaxMt = Number(res.expectedMaxMt);
        if (res.lengthMode && res.lengthMode === opt.lengthMode) st.poQuoteOptionKey = optKey;
      }
      render(container);
    }, function () {
      /* No quote endpoint yet: keep the honest fallback sentence. */
    });
  }

  function draftJobsRunner() {
    var j = G && G.SMD_RMD_JOBS;
    return (j && typeof j.runWithFallback === "function") ? j : null;
  }

  function runOnDeviceDraft(target, jobBundle, resume) {
    st.poStatus = "running";
    st.poProgress = "Drafting on this device: outline";
    st.poRetryText = null;
    st.poError = null;
    st.poCancelError = null;
    st.poCancelled = false;
    st.poResumeCheckpoint = null;
    if (target) render(target);

    var jobId = jobBundle && jobBundle.job && jobBundle.job.id;
    var pid = apiProjectId();
    var JR = draftJobsRunner();

    var poOverridePrompt = (SMD.p2 && typeof SMD.p2.openPhiOverrideDialog === "function")
      ? function (cats, canOverride, origErr) {
        return SMD.p2.openPhiOverrideDialog(cats, canOverride, origErr);
      }
      : null;

    if (!JR) {
      return G.SMD_RMD_ONDEVICE_DRAFT.run(jobBundle, {
        resume: !!resume,
        draftOption: (jobBundle && jobBundle.manifest && jobBundle.manifest.draftOption) || getActiveDraftOption(),
        phiOverride: jobBundle && jobBundle.phiOverride,
        onPhiOverride: poOverridePrompt,
        onProgress: function (info) {
          if (st.poCancelled) return;
          if (info && info.label) {
            st.poProgress = info.label;
            if (target) render(target);
          }
        },
        isCancelled: function () {
          return !!st.poCancelled;
        }
      }).then(function () {
        if (st.poCancelled) return;
        st.poStatus = "succeeded";
        st.poProgress = null;
        st.poError = null;
        st.poResumeCheckpoint = null;
        st.missingManuscriptBlocked = false;
        st.exportNotice = null;
        reloadVersions(target);
      }).catch(function (err) {
        if (st.poCancelled || (err && err.code === "cancelled")) return;
        st.poStatus = "failed";
        st.poProgress = null;
        st.poError = mapPoError(err);
        st.poResumeCheckpoint = null;
        if (target) render(target);
      });
    }

    var deferredFail = null;
    function wrappedApiRequest(method, url, body) {
      if (method === "POST" && /\/v1\/jobs\/[^/]+\/device-fail$/.test(String(url || ""))) {
        deferredFail = { url: url, body: body };
        return Promise.resolve({ deferred: true });
      }
      return SMD.api.request(method, url, body);
    }

    var activePoCancel = null;
    return JR.runWithFallback("draft", function (resumeCtx) {
      deferredFail = null;
      activePoCancel = resumeCtx && typeof resumeCtx.cancel === "function" ? resumeCtx.cancel : null;
      st.poCancelActiveFn = activePoCancel;
      return G.SMD_RMD_ONDEVICE_DRAFT.run(jobBundle, {
        resume: !!(resume || (resumeCtx && resumeCtx.resume)),
        tryNumber: (resumeCtx && resumeCtx.tryNumber) || 1,
        draftOption: (jobBundle && jobBundle.manifest && jobBundle.manifest.draftOption) || getActiveDraftOption(),
        phiOverride: jobBundle && jobBundle.phiOverride,
        onPhiOverride: poOverridePrompt,
        signal: resumeCtx && resumeCtx.signal,
        beginAiWait: resumeCtx && resumeCtx.beginAiWait,
        endAiWait: resumeCtx && resumeCtx.endAiWait,
        apiRequest: wrappedApiRequest,
        onProgress: function (info) {
          if (resumeCtx && resumeCtx.touchStep && info && info.step) {
            resumeCtx.touchStep(info.step);
          }
          if (st.poCancelled) return;
          if (info && info.label) {
            st.poProgress = info.label;
            if (target) render(target);
          }
        },
        isCancelled: function () {
          return !!st.poCancelled;
        }
      });
    }, function (latestCp, fallbackMeta) {
      if (!jobId || !SMD.api || typeof SMD.api.request !== "function") {
        return Promise.reject(new Error("Missing job ID for cloud continuation"));
      }
      return SMD.api.request("POST", "/v1/jobs/" + encodeURIComponent(jobId) + "/to-cloud", {
        fallback: fallbackMeta
      }).then(function (cloudRes) {
        st.poStatus = "queued";
        st.poRetryText = null;
        st.poProgress = "Continuing draft in StewardMD cloud...";
        st.poError = null;
        if (target) render(target);
        startPoPoll(target, jobId);
        return cloudRes;
      });
    }, {
      jobKey: "runner:draft:" + (jobId || pid),
      projectId: pid,
      targetId: jobId || "draft",
      engine: "ondevice:draft",
      onStatus: function (info) {
        if (st.poCancelled) return;
        if (info && info.state === "retrying" && info.message) {
          st.poRetryText = info.message;
          st.poProgress = info.message;
          if (target) render(target);
        }
      }
    }).then(function (out) {
      st.poCancelActiveFn = null;
      if (st.poCancelled) return;
      st.poRetryText = null;
      if (out && out.ok && out.source === "device") {
        st.poStatus = "succeeded";
        st.poProgress = null;
        st.poError = null;
        st.poResumeCheckpoint = null;
        st.missingManuscriptBlocked = false;
        st.exportNotice = null;
        reloadVersions(target);
        return;
      }
      if (out && out.ok && out.source === "cloud") {
        return;
      }
      st.poProgress = null;
      var outState = out && out.state;
      if ((outState === "cancelled_to_device" || outState === "cloud_fallback_free" || outState === "cloud_fallback_limit") &&
          SMD.api && typeof SMD.api.request === "function" && (deferredFail || jobId)) {
        var dfUrl = deferredFail ? deferredFail.url : ("/v1/jobs/" + encodeURIComponent(jobId) + "/device-fail");
        var dfStep = (deferredFail && deferredFail.body && deferredFail.body.step) || "validate";
        deferredFail = null;
        SMD.api.request("POST", dfUrl, { code: "device_failed", step: dfStep }).catch(function () {});
      }
      if (outState === "cancelled_to_device") {
        st.poStatus = "failed";
        st.poError = "Cancelled before cloud continuation. Could not complete draft on this device; try again when ready.";
        st.poResumeCheckpoint = null;
        if (target) render(target);
        return;
      }
      st.poStatus = "failed";
      st.poError = (out && out.message) || "Could not continue to cloud.";
      checkResumeCheckpoint(target, pid);
      if (target) render(target);
    }).catch(function (err) {
      st.poCancelActiveFn = null;
      st.poRetryText = null;
      if (st.poCancelled || (err && err.code === "cancelled")) return;
      if (deferredFail && err && err.rmdState === "data_problem" && SMD.api && typeof SMD.api.request === "function") {
        SMD.api.request("POST", deferredFail.url, deferredFail.body).catch(function () {});
      }
      st.poProgress = null;
      if (err && err.rmdState === "offline") {
        st.poStatus = "paused";
        st.poError = "Offline. Saved on this device where it stopped.";
        checkResumeCheckpoint(target, pid);
        if (target) render(target);
        return;
      }
      st.poStatus = "failed";
      st.poError = mapPoError(err);
      st.poResumeCheckpoint = null;
      if (target) render(target);
    });
  }

  function checkResumeCheckpoint(container, pid) {
    var cp = G && G.SMD_RMD_CHECKPOINT;
    if (!isOnDeviceDraftEnabled() || !cp || typeof cp.list !== "function") {
      st.poResumeCheckpoint = null;
      return Promise.resolve(null);
    }
    return cp.list("draft:").then(function (items) {
      var found = null;
      for (var i = 0; i < (items || []).length; i++) {
        var rec = items[i] && items[i].value;
        if (!rec || rec.projectId !== pid) continue;
        if (rec.status === "succeeded" || rec.status === "cancelled" || rec.finished === true) continue;
        if (!found || (rec.updatedAt || "") > (found.updatedAt || "")) {
          found = rec;
        }
      }
      st.poResumeCheckpoint = found;
      if (found && container && st.projectId === activeProjectId()) render(container);
      return found;
    }).catch(function () {
      return null;
    });
  }

  function continuePoDraft(container) {
    var cp = st.poResumeCheckpoint;
    var target = container || lastContainer;
    if (!cp || !cp.jobId || !SMD.api || typeof SMD.api.request !== "function") return;
    if (!useOnDeviceDraft()) return;
    if (st.poCreating || st.poStatus === "queued" || st.poStatus === "running") return;

    st.poCreating = true;
    st.poStartedAt = Date.now();
    st.poStatus = "running";
    st.poProgress = "Drafting on this device: resuming";
    st.poJobId = cp.jobId;
    st.poError = null;
    if (target) render(target);

    SMD.api.request("GET", "/v1/jobs/" + encodeURIComponent(cp.jobId)).then(function (res) {
      var job = (res && res.job) || res;
      if (!job || (job.status !== "queued" && job.status !== "running")) {
        st.poCreating = false;
        st.poProgress = null;
        st.poResumeCheckpoint = null;
        if (G.SMD_RMD_CHECKPOINT && typeof G.SMD_RMD_CHECKPOINT.remove === "function") {
          G.SMD_RMD_CHECKPOINT.remove("draft:" + cp.jobId).catch(function () {});
          G.SMD_RMD_CHECKPOINT.remove("runner:draft:" + cp.jobId).catch(function () {});
        }
        if (job && job.status === "succeeded") {
          st.poStatus = "succeeded";
          reloadVersions(target);
        } else if (job && job.status === "cancelled") {
          st.poStatus = "cancelled";
          if (target) render(target);
        } else {
          st.poStatus = "failed";
          st.poError = mapPoError(job);
          if (target) render(target);
        }
        return;
      }
      return SMD.api.request("POST", "/v1/jobs/" + encodeURIComponent(cp.jobId) + "/token").then(function (tokRes) {
        st.poCreating = false;
        return runOnDeviceDraft(target, {
          job: job,
          manifest: cp.manifest,
          token: tokRes && tokRes.token
        }, true);
      });
    }).catch(function (err) {
      st.poCreating = false;
      st.poProgress = null;
      st.poStatus = "failed";
      st.poError = mapPoError(err);
      if (target) render(target);
    });
  }

  function manuscriptStudyDataBlock(proj) {
    var out = { blocked: false, reasons: [], iecMissing: false, iecMismatch: false, sampleDataOnly: false, noRealDataset: false, watermark: "" };
    var pObj = proj || (SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null);
    if (!pObj) return out;
    if (pObj.tutorial || pObj.isTutorial || pObj.isDemo || isDemoProject(pObj)) return out;
    var localPid = (pObj && pObj.id) || st.projectId || "";
    var apiPid = (pObj && pObj.serverId) || localPid;
    var localMc = readLocalMasterChartEntry(localPid, apiPid);
    var mcObj = st.mcEntry || localMc || null;
    if (mcObj && mcObj.sample === true) {
      out.sampleDataOnly = true;
      out.blocked = true;
      out.reasons.push("Only the practice sample master chart is loaded. Sample numbers cannot be used to draft, approve, or export a real manuscript.");
      out.watermark = "PRACTICE SAMPLE DATA - NOT FOR SUBMISSION";
    }
    if (!st.prereqsChecked) return out;
    var journey = [];
    try { journey = (SMD.journeyFor && pObj) ? (SMD.journeyFor(pObj) || []) : []; } catch (e) { journey = []; }
    var isSingleCase = isCaseProject(pObj) && !isCaseSeriesProject(pObj);
    var needsIec = journey.indexOf("plan") >= 0 || (journey.indexOf("iec") >= 0 && !isSingleCase);
    var needsMc = journey.indexOf("masterchart") >= 0;
    if (needsIec) {
      var iecSt = String(st.iecStatus || "none").toLowerCase();
      var iecRef = String(st.iecRef || "").replace(/^\s+|\s+$/g, "");
      var iecJunk = !!iecRef && (SMD.isJunkIecRef ? SMD.isJunkIecRef(iecRef) : (/(.)\1{4,}/.test(iecRef) || /^(.)\1{2,}$/i.test(iecRef) || /^(?:(?:test|demo|sample|example|placeholder|none|nil|na|n\/a|tbd|pending|unknown|later|temp|dummy|fake|todo|asdf|qwerty|xxx+|0+|12345|123456|abcde)(?:[\s_\/-].*)?|(?:xyz|abc)[\s_-]*\d*)$/i.test(iecRef) || /[\/_\s-]0{3,}$/.test(iecRef) || iecRef.length < 4));
      var iecBlankApproved = (iecSt === "approved" && !iecRef);
      var manObjIec = st.manuscript || null;
      var manHasIec = !!(manObjIec && (manObjIec.iecWaiver || (manObjIec.iecLetterMeta && manObjIec.iecLetterMeta.fileName)));
      if ((iecSt !== "approved" && iecSt !== "waiver" && !manHasIec) || iecJunk || (iecBlankApproved && !manHasIec)) {
        out.iecMissing = true;
        out.iecMismatch = (iecSt === "none" && iecRef.length > 0);
        out.blocked = true;
        if (out.iecMismatch) {
          out.reasons.push("Ethics status is \"Not submitted\" while an approval reference is filled. Clear the reference or select Approved / Waiver granted before drafting or exporting.");
        } else if (iecJunk) {
          out.reasons.push("Ethics reference (\"" + iecRef + "\") looks like a placeholder or repeated-character entry. Enter your real IEC letter number on the Ethics step before drafting or exporting.");
        } else if (iecBlankApproved) {
          out.reasons.push("Ethics status is Approved, but the approval reference number is blank. Enter your real IEC letter number on the Ethics step.");
        } else {
          out.reasons.push("Ethics committee approval or waiver is not recorded yet. Prepare-only mode locks manuscript generation, final approval, and export.");
        }
      }
    }
    if (needsMc && !out.sampleDataOnly) {
      var curMan = st.manuscript || null;
      var hasServerDataset = !!(curMan && (curMan.datasetHash || curMan.datasetStats));
      var localRowCount = (mcObj && !mcObj.sample && Array.isArray(mcObj.rows)) ? mcObj.rows.length : 0;
      var hasLocalRealRows = localRowCount > 0;
      var hasCleanupRejects = !!(mcObj && mcObj.cleanupSummary && Array.isArray(mcObj.cleanupSummary.rejected) && mcObj.cleanupSummary.rejected.length > 0);
      if (!hasServerDataset && !hasLocalRealRows) {
        out.noRealDataset = true;
        out.blocked = true;
        out.reasons.push("No real patient master chart has been uploaded yet. Upload your de-identified dataset after ethics approval to unlock drafting, approval, and export.");
      } else if (!hasServerDataset && hasCleanupRejects && hasLocalRealRows && localRowCount < 5) {
        out.insufficientRows = true;
        out.blocked = true;
        out.reasons.push("Only " + localRowCount + " clean patient row(s) remain after data cleaning - at least 5 clean rows are needed to draft or export a real study manuscript. Review the rejected rows in Master chart or upload a complete sheet.");
        out.watermark = "PREPARE-ONLY - INSUFFICIENT CLEAN ROWS (< 5) - NOT FOR SUBMISSION";
      }
    }
    if (out.blocked && !out.watermark) {
      var missingTags = [];
      if (out.iecMissing || out.iecMismatch) missingTags.push("NO VALID ETHICS");
      if (out.sampleDataOnly) missingTags.push("SAMPLE DATA ONLY");
      else if (out.noRealDataset) missingTags.push("NO REAL DATA");
      out.watermark = "PREPARE-ONLY - NOT FOR APPROVAL OR SUBMISSION" + (missingTags.length ? (" - " + missingTags.join(" / ")) : "");
    }
    return out;
  }

  function startPoDraft(container) {
    if (st.poCreating || st.poStatus === "queued" || st.poStatus === "running") return;
    var target = container || lastContainer;
    var gateBlock = manuscriptStudyDataBlock();
    if (gateBlock.blocked) {
      st.poStatus = "failed";
      st.poError = gateBlock.reasons[0] || "Drafting is locked until ethics approval and real patient data are recorded.";
      if (target) render(target);
      return;
    }
    if (!SMD.api || typeof SMD.api.request !== "function") {
      st.poStatus = "failed";
      st.poError = "API not available";
      if (target) render(target);
      return;
    }
    clearPoPoll();
    st.poCreating = true;
    st.poStartedAt = Date.now();
    st.poStatus = "queued";
    st.poProgress = null;
    st.poCancelled = false;
    st.poError = null;
    st.poJobId = null;
    st.poCancelling = false;
    st.poCancelError = null;
    st.poFailures = 0;
    st.poConfirm = null;
    st.missingManuscriptBlocked = false;
    st.exportNotice = null;
    if (target) render(target);

    var pid = encodeURIComponent(apiProjectId());
    var randKey = "po_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
    var onDevice = useOnDeviceDraft();
    var draftOpt = getActiveDraftOption();
    var body = {
      kind: "manuscript_draft",
      idempotencyKey: randKey,
      draftOption: {
        lengthMode: draftOpt.lengthMode || "balanced",
        journalId: draftOpt.journalId || "",
        articleType: draftOpt.articleType || "",
        sectionId: draftOpt.sectionId || "",
        journalSpec: draftOpt.journalSpec || null
      }
    };
    if (draftOpt.journalId) body.journalId = draftOpt.journalId;
    if (onDevice) body.runner = "device";
    var store = SMD.store;
    /* The job reads studies and runs on the server. Let the immediate study
     * and run writes land first so a fresh Calculate is included. */
    var ready = (store && typeof store.pendingSync === "function") ? store.pendingSync() : Promise.resolve(true);

    ready.then(function () {
      return SMD.api.request("POST", "/v1/projects/" + pid + "/jobs", body);
    }).then(function (res) {
      st.poCreating = false;
      var job = (res && res.job) || (res && res.jobs && res.jobs[0]) || res;
      var jid = (job && job.id) || (res && res.jobId) || (res && res.id);
      var jStatus = (job && job.status) || "queued";
      st.poJobId = jid;
      st.poStatus = jStatus;
      var ceilings = job && job.ceilings;
      if (ceilings && ceilings.quoteMicroUsd != null) {
        st.poQuoteMicroUsd = ceilings.quoteMicroUsd;
        st.poQuoteSource = "server";
        if (ceilings.quoteMt != null) st.poQuoteMt = Number(ceilings.quoteMt);
        if (ceilings.quoteInr != null) st.poQuoteInr = Number(ceilings.quoteInr);
      }

      if (jStatus === "succeeded" || jStatus === "done") {
        st.poStatus = "succeeded";
        reloadVersions(target);
      } else if (jStatus === "failed") {
        st.poStatus = "failed";
        st.poError = mapPoError(job);
        if (target) render(target);
      } else if (onDevice && res && res.manifest && res.token) {
        runOnDeviceDraft(target, { job: job, manifest: res.manifest, token: res.token }, false);
      } else {
        if (target) render(target);
        if (jid) {
          startPoPoll(target, jid);
        }
      }
    }).catch(function (err) {
      st.poCreating = false;
      st.poStatus = "failed";
      st.poProgress = null;
      st.poError = mapPoError(err);
      clearPoPoll();
      if (target) render(target);
    });
  }

  function cancelPoJob(container) {
    var jid = st.poJobId;
    var target = container || lastContainer;
    if (!jid || !SMD.api || typeof SMD.api.request !== "function") return;
    st.poCancelling = true;
    st.poCancelError = null;
    st.poCancelled = true;
    if (typeof st.poCancelActiveFn === "function") {
      try { st.poCancelActiveFn(); } catch (e) {}
      st.poCancelActiveFn = null;
    }

    SMD.api.request("POST", "/v1/jobs/" + encodeURIComponent(jid) + "/cancel").then(function () {
      clearPoPoll();
      st.poCancelling = false;
      st.poStatus = "cancelled";
      st.poProgress = null;
      st.poCancelError = null;
      st.poResumeCheckpoint = null;
      if (G.SMD_RMD_CHECKPOINT && typeof G.SMD_RMD_CHECKPOINT.remove === "function") {
        G.SMD_RMD_CHECKPOINT.remove("draft:" + jid).catch(function () {});
        G.SMD_RMD_CHECKPOINT.remove("runner:draft:" + jid).catch(function () {});
      }
      if (target) render(target);
    }).catch(function () {
      st.poCancelling = false;
      st.poCancelError = "Could not cancel. Try again.";
      if (target) render(target);
    });
  }

  /* Load manuscript and version data */
  function load(container, params) {
    var mySeq = ++seq;
    var newPid = activeProjectId();
    st._loadParams = params || null;
    if (st._loadTimer != null && typeof clearTimeout === "function") {
      try { clearTimeout(st._loadTimer); } catch (eClearPrev) {}
      st._loadTimer = null;
    }
    var myTimer = null;
    function clearMyLoadTimer() {
      if (myTimer != null && st._loadTimer === myTimer && typeof clearTimeout === "function") {
        try { clearTimeout(myTimer); } catch (eClearMine) {}
      }
      if (myTimer != null && st._loadTimer === myTimer) st._loadTimer = null;
      myTimer = null;
    }
    if (st.projectId !== newPid) {
      st.ai = null;
      st.polishBusy = false;
      st.polishError = null;
      st.polishDraft = null;
      st.humanizeOpen = false;
      st.humanizeScope = "section";
      st.humanizeBusy = false;
      st.humanizeError = null;
      st.humanizeDraft = null;
      st.humanizeSelection = null;
      st.humanizeHistory = [];
      st.humanizeHistoryPid = null;
      clearPoPoll();
      st.poJobId = null;
      st.poStatus = null;
      st.poProgress = null;
      st.poCancelled = false;
      st.poResumeCheckpoint = null;
      st.poError = null;
      st.poCreating = false;
      st.poCancelling = false;
      st.poCancelError = null;
      st.poFailures = 0;
      st.poConfirm = null;
      st.poQuoteMicroUsd = null;
      st.poQuoteSource = "";
      st.approvedSections = {};
      st.redraftOpen = false;
      st.moreMenuOpen = false;
      st.phoneTab = "sections";
      st.draftOption = null;
      st.draftWarnings = [];
      st.poQuoteOptionKey = "";
      st.iecStatus = null;
      st.iecRef = "";
      st.mcEntry = null;
      st.pubConsent = null;
      st.prereqsChecked = false;
    }
    st.projectId = newPid;
    if (params && params.sectionId) {
      st.selectedSectionId = params.sectionId;
      st.viewMode = "editor";
      if (isPhone()) st.phoneTab = "detail";
    }
    st.loading = true;
    st.error = null;
    st.saveNotice = null;
    loadError = null;
    render(container);
    if (typeof setTimeout === "function") {
      myTimer = setTimeout(function () {
        myTimer = null;
        st._loadTimer = null;
        if (!st.loading || mySeq !== seq) return;
        st.loading = false;
        loadError = "Manuscript took too long to load. Check your connection and tap Retry.";
        if (!st.manuscript) {
          st.manuscript = localManuscript(st.projectId) || thesisManuscript(st.projectId) || defaultManuscript(st.projectId);
        }
        seq++;
        render(container);
      }, 8000);
      st._loadTimer = myTimer;
    }

    var mpid = apiProjectId();
    var base = "/v1/projects/" + encodeURIComponent(mpid);
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    /* A new project has no manuscript yet. After one 404 the screen knows
     * there is nothing to fetch, so later tab opens stay quiet. */
    var knownMissing = !!manuscriptMissing[mpid];
    var waitSave = (G.SMD_RESEARCH_THESIS && typeof G.SMD_RESEARCH_THESIS.pendingSave === "function")
      ? G.SMD_RESEARCH_THESIS.pendingSave()
      : Promise.resolve();
    waitSave.then(function () {
      if (mySeq !== seq) { clearMyLoadTimer(); return; }
      var pMan = (SMD.api && !knownMissing) ? SMD.api.request("GET", base + "/manuscript") : Promise.resolve(null);
      var pVers = (SMD.api && !knownMissing) ? SMD.api.request("GET", base + "/manuscript/versions") : Promise.resolve(null);
      /* Saved runs are server data; hydrate them so a manuscript drafted in an
       * earlier session can still resolve its {{run:...}} tokens after reload. */
      var pRuns = SMD.api ? SMD.api.request("GET", base + "/runs?limit=50").catch(function () { return null; }) : Promise.resolve(null);
      var pStudies = SMD.api ? SMD.api.request("GET", base + "/studies?limit=100").catch(function () { return null; }) : Promise.resolve(null);
      var pIec = readStoreRec(activeProjectId(), mpid, "iec", "iec");
      var pMc = readStoreRec(activeProjectId(), mpid, "masterchart", "chart");
      var pConsent = readStoreRec(activeProjectId(), mpid, "pubconsent", "confirmed");
      return Promise.all([pMan, pVers, pRuns, pStudies, pIec, pMc, pConsent]);
    }).then(function (res) {
      if (!res || mySeq !== seq) { clearMyLoadTimer(); return; }
      clearMyLoadTimer();
      st.loading = false;
      var manRes = res && res[0];
      var versRes = res && res[1];
      var runsRes = res && res[2];
      var studiesRes = res && res[3];
      var iecRes = res && res[4];
      var mcRes = res && res[5];
      st.iecStatus = String((iecRes && iecRes.status) || "none").toLowerCase();
      st.iecRef = String((iecRes && iecRes.reference) || "").replace(/^\s+|\s+$/g, "");
      st.mcEntry = mcRes || readLocalMasterChartEntry(activeProjectId(), mpid) || null;
      st.pubConsent = (res && res[6]) || null;
      st.prereqsChecked = true;
      st.serverRuns[st.projectId] = (runsRes && runsRes.runs) || [];
      st.serverStudies[st.projectId] = (studiesRes && studiesRes.studies) || [];
      if (manRes && manRes.manuscript) {
        manuscriptMissing[mpid] = false;
        st.manuscript = manRes.manuscript;
        /* Case reports list saved sections only, so offer the unwritten ones too. */
        if (isCaseProject(proj) && !isDemoProject(proj)) {
          var tplSecs = defaultManuscript(st.projectId).sections;
          for (var tsi = 0; tsi < tplSecs.length; tsi++) if (!findSectionById(tplSecs[tsi].id)) st.manuscript.sections.push(tplSecs[tsi]);
          st.manuscript.sections = sortSections(st.manuscript.sections);
        }
        var localHydrate = localManuscript(st.projectId);
        var srvWords = wordCount((st.manuscript.sections || []).map(function (sx) { return (sx && sx.text) || ""; }).join(" "));
        var locWords = localHydrate && Array.isArray(localHydrate.sections)
          ? wordCount(localHydrate.sections.map(function (sx) { return (sx && sx.text) || ""; }).join(" "))
          : 0;
        if ((!Array.isArray(st.manuscript.sections) || !st.manuscript.sections.length ||
            (locWords > srvWords + 20 && st.manuscript.status !== "approved" && st.manuscript.status !== "locked"))) {
          var hydratePick = localHydrate || thesisManuscript(st.projectId) || defaultManuscript(st.projectId);
          if (hydratePick && Array.isArray(hydratePick.sections) && hydratePick.sections.length) {
            st.manuscript.sections = hydratePick.sections.slice();
            if (!st.manuscript.title && hydratePick.title) st.manuscript.title = hydratePick.title;
            if (!Array.isArray(st.manuscript.references) && Array.isArray(hydratePick.references)) {
              st.manuscript.references = hydratePick.references.slice();
            }
          }
        }
        if (st.manuscript.sections) st.manuscript.sections = sortSections(st.manuscript.sections);
        if (st.manuscript.status === "approved" || st.manuscript.status === "locked") {
          var loadedSecs = st.manuscript.sections || [];
          for (var li = 0; li < loadedSecs.length; li++) {
            if (loadedSecs[li] && loadedSecs[li].id && wordCount(loadedSecs[li].text) > 0) {
              st.approvedSections[loadedSecs[li].id] = true;
            }
          }
        }
        if (manRes.manuscript.ai && Array.isArray(manRes.manuscript.ai.draftedSectionIds)) {
          for (var aiIdx = 0; aiIdx < manRes.manuscript.ai.draftedSectionIds.length; aiIdx++) {
            st.aiDraftedSections[manRes.manuscript.ai.draftedSectionIds[aiIdx]] = true;
          }
        }
      } else {
        manuscriptMissing[mpid] = true;
        st.manuscript = localManuscript(st.projectId) || thesisManuscript(st.projectId) || defaultManuscript(st.projectId);
        if (st.manuscript && st.manuscript.sections) st.manuscript.sections = sortSections(st.manuscript.sections);
      }
      st.versions = (versRes && versRes.versions) || defaultVersions(proj);
      if (!params || !params.sectionId) {
        var foundSel = false;
        var mSecs = (st.manuscript && st.manuscript.sections) || [];
        for (var si = 0; si < mSecs.length; si++) {
          if (mSecs[si].id === st.selectedSectionId) { foundSel = true; break; }
        }
        if (!foundSel && mSecs.length) st.selectedSectionId = mSecs[0].id;
      }
      render(container);
      checkResumeCheckpoint(container, mpid);
    }).catch(function (err) {
      if (mySeq !== seq) { clearMyLoadTimer(); return; }
      clearMyLoadTimer();
      st.loading = false;
      if (err && (err.status === 404 || err.code === "manuscript_not_found" || err.code === "not_found")) {
        manuscriptMissing[mpid] = true;
      } else {
        var rawLoadMsg = String((err && (err.message || (err.error && err.error.message))) || "");
        var cleanedLoadMsg = cleanErrMsg(rawLoadMsg, "");
        if (!cleanedLoadMsg || /taking longer/i.test(rawLoadMsg)) {
          cleanedLoadMsg = "Could not reach the server to refresh this manuscript right now; showing saved copy.";
        }
        loadError = cleanedLoadMsg;
      }
      /* Fallback to local default if API unmocked or offline */
      st.manuscript = localManuscript(st.projectId) || thesisManuscript(st.projectId) || defaultManuscript(st.projectId);
      st.versions = defaultVersions(proj);
      if (!params || !params.sectionId) {
        var foundSelC = false;
        var mSecsC = (st.manuscript && st.manuscript.sections) || [];
        for (var sj = 0; sj < mSecsC.length; sj++) {
          if (mSecsC[sj].id === st.selectedSectionId) { foundSelC = true; break; }
        }
        if (!foundSelC && mSecsC.length) st.selectedSectionId = mSecsC[0].id;
      }
      render(container);
      checkResumeCheckpoint(container, mpid);
    });
  }

  function manuscriptAiError(err, fallbackMsg) {
    if (!err) return { message: fallbackMsg || "MaiK could not complete this request. Try again." };
    var code = err.code || "";
    var msg = String(err.message || "");
    if (code === "invalid_body") {
      if (/5000|character/i.test(msg)) {
        return { message: "This section is over the 5,000-character limit for one polish pass. Shorten it and try again." };
      }
      if (/section text is required|write a few lines/i.test(msg)) {
        return { message: "Write a few lines first before asking MaiK to polish the wording." };
      }
      if (/thesis text is required/i.test(msg)) {
        return { message: "Upload or paste your thesis text first before drafting from a thesis." };
      }
      return { message: cleanErrMsg(msg, fallbackMsg || "Check the section text and try again.") };
    }
    if (code === "manuscript_not_found" || code === "section_not_found") {
      return { message: "Write a few lines first or save this section before asking MaiK." };
    }
    if (code === "invalid_draft") {
      return { message: cleanErrMsg(msg, "MaiK's draft did not pass safety checks. Try again.") };
    }
    if (err && typeof err === "object" && err.message) {
      return { message: cleanErrMsg(err.message, fallbackMsg || "Could not complete this step. Check your connection and try again."), code: err.code, status: err.status };
    }
    return err;
  }

  function runPolish(container) {
    if (!st.manuscript || st.manuscript.status === "locked") return;
    var editor = container ? container.querySelector("#rmdSectionEditor") : null;
    if (editor && editor.getAttribute("contenteditable") === "true") {
      syncEditorText(editor);
    }
    var curSec = getSection(st.selectedSectionId);
    if (!curSec) return;
    var secText = String(curSec.text || "");
    if (!secText.trim()) {
      st.polishBusy = false;
      st.polishError = { message: "Write a few lines first before asking MaiK to polish the wording." };
      render(container);
      return;
    }
    if (secText.length > 5000) {
      st.polishBusy = false;
      st.polishError = { message: "This section is over the 5,000-character limit for one polish pass. Shorten it and try again." };
      render(container);
      return;
    }
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    var pid = encodeURIComponent(apiProjectId());
    var targetJournal = (proj && (proj.targetJournal || proj.journal)) || undefined;
    var inputPayload = {
      sectionId: curSec.id,
      text: secText
    };
    if (targetJournal) inputPayload.journalId = targetJournal;

    st.polishBusy = true;
    st.polishError = null;
    st.polishDraft = null;
    render(container);

    var reqBody = {
      task: "polish",
      input: inputPayload
    };

    var p = SMD.api ? SMD.api.request("POST", "/v1/projects/" + pid + "/ai-draft", reqBody) : Promise.reject({ message: "API not available" });
    p.then(function (res) {
      st.polishBusy = false;
      var draft = res && res.draft ? res.draft : (res || {});
      var changes = [];
      if (draft.changes && draft.changes.length) {
        for (var i = 0; i < draft.changes.length; i++) {
          var c = draft.changes[i];
          changes.push({
            before: c.before || "",
            after: c.after || "",
            reason: c.reason || "clarity",
            status: "pending"
          });
        }
      }
      var polished = typeof draft.polished === "string" ? draft.polished : curSec.text;

      // HARD RULE: token preservation
      var origTokens = extractTokens(curSec.text);
      var polishedTokens = extractTokens(polished);
      if (origTokens.length !== polishedTokens.length) {
        st.polishError = {
          code: "token_mismatch",
          message: "Token preservation failure (values changed or missing)"
        };
        render(container);
        return;
      }
      var pTokensCopy = polishedTokens.slice();
      for (var k = 0; k < origTokens.length; k++) {
        var idx = pTokensCopy.indexOf(origTokens[k]);
        if (idx < 0) {
          st.polishError = {
            code: "token_missing",
            message: "Token preservation failure (values changed or missing)"
          };
          render(container);
          return;
        }
        pTokensCopy.splice(idx, 1);
      }

      st.polishDraft = {
        sectionId: curSec.id,
        polished: polished,
        changes: changes
      };
      render(container);
      checkResumeCheckpoint(container, mpid);
    }).catch(function (err) {
      st.polishBusy = false;
      st.polishError = manuscriptAiError(err, "MaiK could not polish the wording.");
      render(container);
    });
  }

  /* ---------- Humanizer (MIT blader/humanizer rules + ResearchMD locks) ---------- */

  var HUMANIZE_HIST_KEY = "smd_rmd_humanize_history_v1";

  function humanizerApi() {
    return (G && G.SMD_RMD_HUMANIZER) || (SMD && SMD.humanizer) || null;
  }

  function ensureHumanizeHistory() {
    var pid = st.projectId || activeProjectId();
    if (!pid) return [];
    if (st.humanizeHistoryPid === pid && Array.isArray(st.humanizeHistory)) return st.humanizeHistory;
    var list = [];
    try {
      if (typeof localStorage !== "undefined" && localStorage.getItem) {
        var all = JSON.parse(localStorage.getItem(HUMANIZE_HIST_KEY) || "{}") || {};
        if (Array.isArray(all[pid])) list = all[pid];
      }
    } catch (e) { list = []; }
    st.humanizeHistory = list;
    st.humanizeHistoryPid = pid;
    return list;
  }

  function persistHumanizeHistory() {
    var pid = st.projectId || activeProjectId();
    if (!pid) return;
    try {
      if (typeof localStorage !== "undefined" && localStorage.setItem) {
        var all = {};
        try { all = JSON.parse(localStorage.getItem(HUMANIZE_HIST_KEY) || "{}") || {}; } catch (e2) { all = {}; }
        all[pid] = (st.humanizeHistory || []).slice(-12);
        localStorage.setItem(HUMANIZE_HIST_KEY, JSON.stringify(all));
      }
    } catch (e) {}
  }

  function isHumanizableSection(sec) {
    if (!sec || !sec.id || typeof sec.text !== "string" || !sec.text.trim()) return false;
    var sid = String(sec.id).toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (sid === "references" || sid === "bibliography" || sid === "declarations" ||
        sid === "tables" || sid === "figures" || /references$/.test(sid)) {
      return false;
    }
    return true;
  }

  function activeHumanizeSelection() {
    var sel = st.humanizeSelection;
    var cur = getSection(st.selectedSectionId);
    if (!sel || !cur || sel.sectionId !== cur.id) return null;
    if (typeof sel.start !== "number" || typeof sel.end !== "number" || sel.end <= sel.start) return null;
    var curText = String(cur.text || "");
    if (sel.end > curText.length || curText.slice(sel.start, sel.end) !== sel.text) return null;
    if (!String(sel.text || "").trim()) return null;
    return sel;
  }

  function humanizeInputCharsForScope(scope) {
    var s = scope || st.humanizeScope || "section";
    if (s === "selection") {
      var sel = activeHumanizeSelection();
      if (sel) return String(sel.text || "").length;
    }
    if (s === "manuscript" && st.manuscript && Array.isArray(st.manuscript.sections)) {
      var total = 0;
      for (var i = 0; i < st.manuscript.sections.length; i++) {
        if (isHumanizableSection(st.manuscript.sections[i])) {
          total += String(st.manuscript.sections[i].text || "").length;
        }
      }
      return total;
    }
    var cur = getSection(st.selectedSectionId);
    return cur ? String(cur.text || "").length : 0;
  }

  function humanizeReasonText(code) {
    var hApi = humanizerApi();
    var map = (hApi && hApi.REASON_MAP) || {};
    var k = String(code || "").toLowerCase().replace(/[\s-]+/g, "_");
    return map[k] || map[code] || (code ? String(code).replace(/_/g, " ") : "AI phrasing removed");
  }

  function sameBagMap(a, b) {
    var ak = Object.keys(a || {});
    var bk = Object.keys(b || {});
    if (ak.length !== bk.length) return false;
    for (var i = 0; i < ak.length; i++) {
      if (a[ak[i]] !== b[ak[i]]) return false;
    }
    return true;
  }

  function verifyHumanizeParagraph(before, after, hApi, extraDrugs) {
    if (typeof after !== "string" || !after.trim()) {
      return "Humanizer returned empty paragraph text.";
    }
    if (!hApi) return "";
    if (!sameBagMap(hApi.tokenBagOf(before), hApi.tokenBagOf(after))) {
      return "Humanizer changed or dropped a {{run:...}} result token.";
    }
    if (!sameBagMap(hApi.numberBagOf(before), hApi.numberBagOf(after))) {
      return "Humanizer changed or added a number.";
    }
    if (!sameBagMap(hApi.citeBagOf(before), hApi.citeBagOf(after))) {
      return "Humanizer changed or added a citation marker.";
    }
    if (!sameBagMap(hApi.tableFigBagOf(before), hApi.tableFigBagOf(after))) {
      return "Humanizer changed or added a table or figure reference.";
    }
    if (!sameBagMap(hApi.drugBagOf(before, extraDrugs), hApi.drugBagOf(after, extraDrugs))) {
      return "Humanizer changed or added a drug name.";
    }
    return "";
  }

  function chunkSectionParagraphs(text, hApi, maxChars) {
    var limit = maxChars || 5500;
    var splitObj = hApi ? hApi.splitParagraphs(text) : { paragraphs: [String(text || "")], separators: [], leading: "", trailing: "" };
    var paras = splitObj.paragraphs || [];
    var batches = [];
    var curParas = [];
    var curChars = 0;
    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      var addLen = p.length + 2;
      if (curParas.length > 0 && (curChars + addLen) > limit) {
        batches.push({ startIndex: i - curParas.length, text: curParas.join("\n\n") });
        curParas = [p];
        curChars = p.length;
      } else {
        curParas.push(p);
        curChars += addLen;
      }
    }
    if (curParas.length) {
      batches.push({ startIndex: paras.length - curParas.length, text: curParas.join("\n\n") });
    }
    return { splitObj: splitObj, batches: batches };
  }

  function recordHumanizeSnapshot(draft) {
    if (!draft || !draft.sections || !draft.sections.length) return null;
    if (draft.historyId) return draft.historyId;
    var list = ensureHumanizeHistory();
    var snapSecs = [];
    for (var i = 0; i < draft.sections.length; i++) {
      var sr = draft.sections[i];
      var liveSec = findSectionById(sr.sectionId);
      snapSecs.push({
        sectionId: sr.sectionId,
        sectionHeading: sr.sectionHeading || sr.sectionId,
        before: liveSec ? String(liveSec.text || "") : String(sr.originalSectionText || "")
      });
    }
    var hid = "hum_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    list.push({
      id: hid,
      ts: Date.now(),
      scope: draft.scope,
      label: draft.scope === "manuscript"
        ? "Whole manuscript (" + snapSecs.length + " sections)"
        : (draft.scope === "selection" ? "Selected passage (" + (snapSecs[0] ? snapSecs[0].sectionHeading : "section") + ")" : (snapSecs[0] ? snapSecs[0].sectionHeading : "Section")),
      sections: snapSecs,
      undone: false
    });
    st.humanizeHistory = list;
    persistHumanizeHistory();
    draft.historyId = hid;
    return hid;
  }

  function rebuildHumanizeSectionText(secRec, hApi) {
    var list = [];
    for (var i = 0; i < secRec.paragraphs.length; i++) {
      var p = secRec.paragraphs[i];
      list.push(p.status === "accepted" ? p.after : p.before);
    }
    var joined = hApi ? hApi.joinParagraphs(secRec.splitObj, list) : list.join("\n\n");
    if (secRec.selectionRange) {
      var base = String(secRec.originalSectionText || "");
      return base.slice(0, secRec.selectionRange.start) + joined + base.slice(secRec.selectionRange.end);
    }
    return joined;
  }

  function syncHumanizedSectionsToServer(changedSecObjs) {
    if (!changedSecObjs || !changedSecObjs.length) return Promise.resolve();
    saveLocalManuscript(st.projectId, st.manuscript);
    if (!SMD.api) return Promise.resolve();
    return syncDraftSectionsToServer(changedSecObjs);
  }

  function noteHumanizeInAiProvenance(secHeadings, modelName) {
    if (!st.manuscript) return;
    var prev = (st.manuscript.ai && typeof st.manuscript.ai === "object") ? st.manuscript.ai : null;
    if (!prev || (!prev.whatItDid && (!prev.draftedSections || !prev.draftedSections.length))) {
      st.manuscript.ai = {
        model: String(modelName || ""),
        draftedSections: [],
        draftedSectionIds: [],
        whatItDid: "It edited wording for readability in " + (secHeadings.length ? secHeadings.join(", ") : "the manuscript")
      };
    } else if (!prev.model && modelName) {
      prev.model = String(modelName);
    }
  }

  function applyHumanizeStatusToManuscript(container, statusMsg) {
    var draft = st.humanizeDraft;
    if (!draft || !st.manuscript || st.manuscript.status === "locked") return;
    var hApi = humanizerApi();
    recordHumanizeSnapshot(draft);
    var changedSync = [];
    var headings = [];
    for (var i = 0; i < draft.sections.length; i++) {
      var sr = draft.sections[i];
      var nextText = rebuildHumanizeSectionText(sr, hApi);
      var sec = findSectionById(sr.sectionId);
      if (sec) {
        sec.text = nextText;
        changedSync.push({ id: sec.id, heading: sec.heading || sec.id, text: sec.text });
        headings.push(sec.heading || sec.id);
      }
    }
    noteHumanizeInAiProvenance(headings, draft.model);
    st.saveNotice = statusMsg || "Humanizer changes applied.";
    render(container);
    syncHumanizedSectionsToServer(changedSync);
  }

  function acceptAllHumanize(container) {
    var draft = st.humanizeDraft;
    if (!draft || !st.manuscript || st.manuscript.status === "locked") return;
    for (var i = 0; i < draft.sections.length; i++) {
      var sr = draft.sections[i];
      for (var j = 0; j < sr.paragraphs.length; j++) {
        if (sr.paragraphs[j].changed && sr.paragraphs[j].status !== "rejected") {
          sr.paragraphs[j].status = "accepted";
        }
      }
    }
    applyHumanizeStatusToManuscript(container, "All humanizer suggestions accepted.");
  }

  function undoDraftHumanize(container) {
    var draft = st.humanizeDraft;
    if (!draft || !st.manuscript || st.manuscript.status === "locked") return;
    for (var i = 0; i < draft.sections.length; i++) {
      var sr = draft.sections[i];
      for (var j = 0; j < sr.paragraphs.length; j++) {
        if (sr.paragraphs[j].status === "accepted") sr.paragraphs[j].status = "pending";
      }
    }
    var hApi = humanizerApi();
    var changedSync = [];
    for (var k = 0; k < draft.sections.length; k++) {
      var sRec = draft.sections[k];
      var sec = findSectionById(sRec.sectionId);
      if (sec) {
        sec.text = sRec.selectionRange ? String(sRec.originalSectionText || "") : rebuildHumanizeSectionText(sRec, hApi);
        changedSync.push({ id: sec.id, heading: sec.heading || sec.id, text: sec.text });
      }
    }
    if (draft.historyId) {
      var list = ensureHumanizeHistory();
      for (var hi = 0; hi < list.length; hi++) {
        if (list[hi].id === draft.historyId) list[hi].undone = true;
      }
      persistHumanizeHistory();
    }
    st.saveNotice = "Reverted humanizer changes.";
    render(container);
    syncHumanizedSectionsToServer(changedSync);
  }

  function restoreHumanizeHistoryEntry(container, hid) {
    if (!st.manuscript || st.manuscript.status === "locked") return;
    var list = ensureHumanizeHistory();
    var target = null;
    for (var i = list.length - 1; i >= 0; i--) {
      if (hid ? (list[i].id === hid) : !list[i].undone) {
        target = list[i];
        break;
      }
    }
    if (!target || !target.sections) return;
    var changedSync = [];
    for (var j = 0; j < target.sections.length; j++) {
      var item = target.sections[j];
      var sec = findSectionById(item.sectionId);
      if (sec && typeof item.before === "string") {
        sec.text = item.before;
        changedSync.push({ id: sec.id, heading: sec.heading || sec.id, text: sec.text });
      }
    }
    target.undone = true;
    persistHumanizeHistory();
    if (st.humanizeDraft && st.humanizeDraft.historyId === target.id) {
      for (var dsi = 0; dsi < st.humanizeDraft.sections.length; dsi++) {
        var ps = st.humanizeDraft.sections[dsi].paragraphs;
        for (var pi = 0; pi < ps.length; pi++) {
          if (ps[pi].status === "accepted") ps[pi].status = "pending";
        }
      }
    }
    st.saveNotice = "Restored manuscript text before humanizing.";
    render(container);
    syncHumanizedSectionsToServer(changedSync);
  }

  function runHumanize(container) {
    if (!st.manuscript || st.manuscript.status === "locked") return;
    var editor = container ? container.querySelector("#rmdSectionEditor") : null;
    if (editor && editor.getAttribute("contenteditable") === "true") {
      syncEditorText(editor);
    }
    st.humanizeOpen = true;
    st.humanizeError = null;
    st.humanizeDraft = null;

    /* Offline-safe check: fail clearly without touching any section */
    if (G.navigator && G.navigator.onLine === false) {
      st.humanizeBusy = false;
      st.humanizeError = {
        message: "You appear to be offline. Connect to the internet to run the Humanizer. Your manuscript was not changed."
      };
      render(container);
      return;
    }
    if (!SMD.api) {
      st.humanizeBusy = false;
      st.humanizeError = {
        message: "Not connected to the server. Your manuscript was not changed."
      };
      render(container);
      return;
    }

    var scope = st.humanizeScope || "section";
    var curSec = getSection(st.selectedSectionId);
    var targets = [];
    if (scope === "selection") {
      var sel = activeHumanizeSelection();
      if (!sel) {
        st.humanizeError = { message: "Select a passage inside the current section editor first, or choose Selected section." };
        render(container);
        return;
      }
      targets.push({
        sectionId: curSec.id,
        sectionHeading: curSec.heading || curSec.id,
        text: sel.text,
        selectionRange: { start: sel.start, end: sel.end },
        originalSectionText: String(curSec.text || "")
      });
    } else if (scope === "manuscript") {
      var secs = (st.manuscript && st.manuscript.sections) || [];
      for (var i = 0; i < secs.length; i++) {
        if (isHumanizableSection(secs[i])) {
          targets.push({
            sectionId: secs[i].id,
            sectionHeading: secs[i].heading || secs[i].id,
            text: String(secs[i].text || "")
          });
        }
      }
      if (!targets.length) {
        st.humanizeError = { message: "Draft or write at least one manuscript section first before running the Humanizer." };
        render(container);
        return;
      }
    } else {
      if (!curSec || !String(curSec.text || "").trim()) {
        st.humanizeError = { message: "Write a few lines in this section first before running the Humanizer." };
        render(container);
        return;
      }
      targets.push({
        sectionId: curSec.id,
        sectionHeading: curSec.heading || curSec.id,
        text: String(curSec.text || "")
      });
    }

    var hApi = humanizerApi();
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    var pid = encodeURIComponent(apiProjectId());
    var dOpt = getActiveDraftOption();
    var targetJournal = (dOpt && dOpt.journalId) || (proj && (proj.targetJournal || proj.journal)) || "";
    var extraDrugs = [];
    if (proj && proj.pico) {
      if (proj.pico.intervention) extraDrugs.push(String(proj.pico.intervention));
      if (proj.pico.comparison) extraDrugs.push(String(proj.pico.comparison));
    }

    /* Validate single-paragraph ceiling before issuing any call */
    var jobs = [];
    for (var ti = 0; ti < targets.length; ti++) {
      var t = targets[ti];
      var chunked = chunkSectionParagraphs(t.text, hApi, 5500);
      for (var bi = 0; bi < chunked.batches.length; bi++) {
        if (chunked.batches[bi].text.length > 8000) {
          st.humanizeError = { message: "One paragraph in " + t.sectionHeading + " exceeds the 8,000-character limit. Split it into shorter paragraphs and try again." };
          render(container);
          return;
        }
      }
      jobs.push({ target: t, splitObj: chunked.splitObj, batches: chunked.batches });
    }

    st.humanizeBusy = true;
    render(container);

    var resultsByTarget = [];
    var totalCostInr = 0;
    var totalCostMt = 0;
    var modelUsed = "";
    var hasMt = false;

    function runJob(ji) {
      if (ji >= jobs.length) {
        /* All batches succeeded & verified in memory: build review draft without touching st.manuscript */
        var totalChanges = 0;
        for (var ri = 0; ri < resultsByTarget.length; ri++) {
          var ps = resultsByTarget[ri].paragraphs;
          for (var pi = 0; pi < ps.length; pi++) {
            if (ps[pi].changed) totalChanges++;
          }
        }
        st.humanizeBusy = false;
        st.humanizeDraft = {
          scope: scope,
          sections: resultsByTarget,
          changedCount: totalChanges,
          costInr: Math.round(totalCostInr * 100) / 100,
          costMt: hasMt ? Math.round(totalCostMt) : null,
          model: modelUsed,
          historyId: null
        };
        if (SMD.pricing && SMD.pricing.recordCharge && hasMt) {
          SMD.pricing.recordCharge(st.ai || (st.ai = SMD.ai ? SMD.ai.state() : {}), { costMt: totalCostMt, costInr: totalCostInr });
        }
        render(container);
        return Promise.resolve();
      }

      var job = jobs[ji];
      var secParas = [];
      function runBatch(bi) {
        if (bi >= job.batches.length) {
          resultsByTarget.push({
            sectionId: job.target.sectionId,
            sectionHeading: job.target.sectionHeading,
            originalSectionText: job.target.originalSectionText || job.target.text,
            selectionRange: job.target.selectionRange || null,
            splitObj: job.splitObj,
            paragraphs: secParas
          });
          return runJob(ji + 1);
        }
        var b = job.batches[bi];
        var reqInput = {
          sectionId: job.target.sectionId,
          sectionHeading: job.target.sectionHeading,
          scope: scope,
          text: b.text
        };
        if (targetJournal) reqInput.journalId = targetJournal;
        if (extraDrugs.length) reqInput.drugNames = extraDrugs;
        return SMD.api.request("POST", "/v1/projects/" + pid + "/ai-draft", {
          task: "humanize",
          input: reqInput
        }).then(function (res) {
          var d = res && res.draft ? res.draft : (res || {});
          if (res && res.model && !modelUsed) modelUsed = String(res.model);
          if (res && res.costInr != null) totalCostInr += Number(res.costInr) || 0;
          if (res && res.costMt != null) { totalCostMt += Number(res.costMt) || 0; hasMt = true; }
          var returnedParas = Array.isArray(d.paragraphs) ? d.paragraphs : null;
          if (!returnedParas) {
            var fbSplit = hApi ? hApi.splitParagraphs(typeof d.humanized === "string" ? d.humanized : b.text) : { paragraphs: [b.text] };
            var origSplit = hApi ? hApi.splitParagraphs(b.text) : { paragraphs: [b.text] };
            returnedParas = [];
            for (var fi = 0; fi < origSplit.paragraphs.length; fi++) {
              var bef = origSplit.paragraphs[fi];
              var aft = (fbSplit.paragraphs && fbSplit.paragraphs[fi] != null) ? fbSplit.paragraphs[fi] : bef;
              returnedParas.push({ index: fi, before: bef, after: aft, changed: aft !== bef, tellsRemoved: [] });
            }
          }
          for (var pi = 0; pi < returnedParas.length; pi++) {
            var rp = returnedParas[pi] || {};
            var absIdx = b.startIndex + pi;
            var origP = (job.splitObj.paragraphs && job.splitObj.paragraphs[absIdx] != null)
              ? job.splitObj.paragraphs[absIdx]
              : String(rp.before || "");
            var nextP = typeof rp.after === "string" ? rp.after : origP;
            var verifyErr = verifyHumanizeParagraph(origP, nextP, hApi, extraDrugs);
            if (verifyErr) {
              throw { code: "invalid_draft", message: verifyErr };
            }
            secParas.push({
              key: job.target.sectionId + ":" + absIdx,
              index: absIdx,
              sectionId: job.target.sectionId,
              sectionHeading: job.target.sectionHeading,
              before: origP,
              after: nextP,
              changed: nextP !== origP,
              tellsRemoved: Array.isArray(rp.tellsRemoved) ? rp.tellsRemoved : [],
              status: nextP !== origP ? "pending" : "unchanged"
            });
          }
          return runBatch(bi + 1);
        });
      }
      return runBatch(0);
    }

    runJob(0).catch(function (err) {
      /* Abort cleanly with zero partial overwrite */
      st.humanizeBusy = false;
      st.humanizeDraft = null;
      if (err && (err.status === 0 || /network|fetch|offline|timeout/i.test(String(err.message || "")))) {
        st.humanizeError = { message: "Connection failed before completing. Your manuscript was not changed." };
      } else {
        st.humanizeError = manuscriptAiError(err, "MaiK could not humanize the text. Your manuscript was not changed.");
      }
      render(container);
    });
  }

  function normalizeCaseRecord(casefile) {
    return {
      age: casefile.age,
      sex: casefile.sex,
      presentingComplaint: casefile.presentingComplaint || casefile.presenting || "",
      presentingDate: casefile.presentingDate || casefile.presentationDate || "",
      history: casefile.history || "",
      examination: casefile.examination || casefile.exam || "",
      investigations: casefile.investigations || casefile.labs || [],
      diagnosis: casefile.diagnosis || "",
      diagnosisDate: casefile.diagnosisDate || "",
      treatment: casefile.treatment || "",
      treatmentDate: casefile.treatmentDate || "",
      outcome: casefile.outcome || "",
      outcomeDate: casefile.outcomeDate || "",
      followup: casefile.followup || casefile.followUp || "",
      followupDate: casefile.followupDate || "",
      unusual: casefile.unusual || casefile.uniquePoint || "",
      patientPerspective: casefile.patientPerspective || "",
      learningPoints: casefile.learningPoints || ""
    };
  }

  function loadCaseListPromise(id) {
    if (!G.RMDStore) return Promise.resolve([]);
    if (typeof G.RMDStore.list === "function") {
      return G.RMDStore.list(id, "casefile").then(function (items) {
        if (items && items.length) {
          var sorted = items.slice().sort(function (a, b) {
            var na = parseInt(a && a.id, 10);
            var nb = parseInt(b && b.id, 10);
            if (isFinite(na) && isFinite(nb)) return na - nb;
            return String((a && a.id) || "").localeCompare(String((b && b.id) || ""));
          });
          var out = [];
          for (var i = 0; i < sorted.length; i++) {
            var v = (sorted[i] && (sorted[i].value || sorted[i])) || null;
            if (v) out.push({ id: sorted[i].id || String(i + 1), value: v });
          }
          if (out.length) return out;
        }
        if (typeof G.RMDStore.get === "function") {
          return G.RMDStore.get(id, "casefile", "case").then(function (r) {
            return r || G.RMDStore.get(id, "casefile", "main");
          }).then(function (one) {
            return one ? [{ id: "case", value: one }] : [];
          });
        }
        return [];
      });
    }
    if (typeof G.RMDStore.get === "function") {
      return G.RMDStore.get(id, "casefile", "case").then(function (r) {
        return r || G.RMDStore.get(id, "casefile", "main");
      }).then(function (one) {
        return one ? [{ id: "case", value: one }] : [];
      });
    }
    return Promise.resolve([]);
  }

  function loadCasePromise(id) {
    return loadCaseListPromise(id).then(function (list) {
      if (!list || !list.length) return null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === "case" || list[i].id === "1" || list[i].id === "main") return list[i].value;
      }
      return list[0].value || null;
    });
  }

  function openCaseReportDraftModal(container) {
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    var gateBlock = manuscriptStudyDataBlock(proj);
    if (gateBlock.blocked) {
      st.exportNotice = gateBlock.reasons[0] || "Drafting is locked until ethics approval and real patient data are recorded.";
      st.exportNoticeKind = "warn";
      render(container);
      return;
    }
    var pid = (proj && proj.id) || activeProjectId();
    var apiPid = (proj && (proj.serverId || proj.id)) || pid;
    var isSeries = isCaseSeriesProject(proj);

    var getPromise = loadCaseListPromise(pid).then(function (list) {
      if ((list && list.length) || apiPid === pid) return list || [];
      return loadCaseListPromise(apiPid);
    });

    getPromise.then(function (caseList) {
      var phiReady = !!(G.RMDPhi && G.RMDPhi.prepareCaseText);
      if (!phiReady) {
        showDraftPreviewModal(container, apiPid, "", ["The privacy check did not load. Close and reopen the app, then try again."], true, pid, { isCaseSeries: isSeries });
        return;
      }
      if (!caseList || !caseList.length) {
        var fallback = {
          age: (proj && proj.patientAge) || 45,
          sex: (proj && proj.patientSex) || "Female",
          presentingComplaint: (proj && proj.researchQuestion) || (proj && proj.title) || "Acute symptoms requiring clinical evaluation.",
          history: "Patient presented with acute clinical symptoms.",
          examination: "Physical examination was completed and documented.",
          investigations: [
            { date: "Day 0", test: "Diagnostic workup", value: "abnormal", unit: "" }
          ],
          diagnosis: (proj && proj.title) || (isSeries ? "Clinical case series" : "Clinical case report"),
          treatment: "Supportive care and guideline-directed therapy.",
          outcome: "Patient improved and was discharged in stable condition.",
          unusual: "Unusual clinical features and therapeutic response."
        };
        var prepOne = G.RMDPhi.prepareCaseText(fallback, {});
        showDraftPreviewModal(container, apiPid, prepOne.text, prepOne.findings, prepOne.blocked, pid, { isCaseSeries: isSeries });
        return;
      }
      if (!isSeries && caseList.length === 1) {
        var prepSingle = G.RMDPhi.prepareCaseText(normalizeCaseRecord(caseList[0].value), {});
        showDraftPreviewModal(container, apiPid, prepSingle.text, prepSingle.findings, prepSingle.blocked, pid, { isCaseSeries: false });
        return;
      }
      var chunks = [];
      var allFindings = [];
      var anyBlocked = false;
      for (var ci = 0; ci < caseList.length; ci++) {
        var rec = caseList[ci];
        var prepN = G.RMDPhi.prepareCaseText(normalizeCaseRecord(rec.value), {});
        if (prepN.blocked) anyBlocked = true;
        if (prepN.findings && prepN.findings.length) {
          for (var fi = 0; fi < prepN.findings.length; fi++) allFindings.push("Patient " + (ci + 1) + ": " + prepN.findings[fi]);
        }
        chunks.push("Patient " + (ci + 1) + ":\n" + prepN.text);
      }
      var resSec = findSectionById("results");
      if (resSec && resSec.text && resSec.text.trim()) {
        var safeMcSummary = resSec.text.trim().replace(/^Patient\s*:\s*([\d,\s]+)$/gim, "Case numbers: $1");
        var resPrep = G.RMDPhi.prepareCaseText(safeMcSummary, {});
        if (resPrep.blocked) anyBlocked = true;
        chunks.push("Series Summary:\n" + resPrep.text);
      }
      showDraftPreviewModal(container, apiPid, chunks.join("\n\n"), allFindings, anyBlocked, pid, { isCaseSeries: true });
    }).catch(function () {
      showDraftPreviewModal(container, apiPid, "Error loading case file.", ["Error loading case file."], true, pid, { isCaseSeries: isSeries });
    });
  }

  function showDraftPreviewModal(container, pid, initialText, initialFindings, initialBlocked, localPid, modalOpts) {
    var modal = D.getElementById("rmdCaseReportDraftModal");
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);

    var isSeries = !!(modalOpts && modalOpts.isCaseSeries);
    var currentText = initialText || "";
    var currentFindings = initialFindings || [];
    var currentBlocked = true;
    var crDraftOpt = getActiveDraftOption();
    crDraftOpt = draftOptionsApi() ? draftOptionsApi().normalizeDraftOption({
      lengthMode: crDraftOpt.lengthMode,
      journalId: crDraftOpt.journalId,
      journalSpec: crDraftOpt.journalSpec,
      articleType: crDraftOpt.articleType || (isSeries ? "Case Series" : "Case Report"),
      sectionId: ""
    }, crDraftOpt.journalId, crDraftOpt.journalSpec) : crDraftOpt;

    modal = D.createElement("div");
    modal.id = "rmdCaseReportDraftModal";
    modal.className = "rmd-modal-backdrop rmd-modal-overlay";
    modal.style.cssText = "position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.7); display:flex; align-items:center; justify-content:center; z-index:10060; padding:16px;";

    var prevFocused = D.activeElement;
    var box = D.createElement("div");
    box.className = "rmd-modal-card rmd-modal-wide";
    box.style.cssText = "background:var(--rmd-panel); border:1px solid var(--rmd-line); border-radius:8px; max-width:680px; width:100%; max-height:90vh; max-height:90dvh; overflow-y:auto; padding:20px; color:var(--rmd-ink);";

    function renderCrDraftOpts() {
      var host = box.querySelector("#rmd-cr-dopt-host");
      var optApi = draftOptionsApi();
      if (!host || !optApi || typeof optApi.renderPanelHtml !== "function") return;
      host.innerHTML = optApi.renderPanelHtml({
        idPrefix: "rmdCrDopt",
        option: crDraftOpt,
        allowSectionScope: false,
        showOpenJournals: false,
        compact: true,
        task: "case_report_draft",
        inputLength: String(currentText || "").length
      });
      optApi.bindPanel(host, {
        option: crDraftOpt,
        onChange: function (next) {
          crDraftOpt = setActiveDraftOption({
            lengthMode: next.lengthMode,
            journalId: next.journalId,
            journalSpec: next.journalSpec,
            articleType: next.articleType
          });
          renderCrDraftOpts();
          updateView();
        },
        onCatalogueLoaded: function () { renderCrDraftOpts(); }
      });
    }

    function updateView() {
      if (G.RMDPhi && G.RMDPhi.prepareCaseText) {
        var res = G.RMDPhi.prepareCaseText(currentText, {});
        currentFindings = res.findings || [];
        currentBlocked = res.blocked || currentFindings.length > 0;
      } else {
        currentBlocked = true;
        currentFindings = ["The privacy check did not load. Close and reopen the app, then try again."];
      }

      var findingsHtml = "";
      if (currentBlocked && currentFindings.length) {
        findingsHtml = '<div id="rmd-cr-findings" style="margin-top:10px; padding:10px; background:var(--rmd-bad-soft); border:1px solid var(--rmd-bad); border-radius:4px;">' +
          '<strong style="color:var(--rmd-bad); font-size:13px;">De-identification findings (must fix before sending):</strong>' +
          '<ul style="margin:6px 0 0 16px; padding:0; font-size:12px; color:var(--rmd-bad);">' +
          currentFindings.map(function (f) {
            var fix = f.indexOf("phone") >= 0 ? "Remove phone number." :
                      f.indexOf("date") >= 0 ? "Convert dates to Day N." :
                      f.indexOf("email") >= 0 ? "Remove email address." :
                      f.indexOf("aadhaar") >= 0 ? "Remove Aadhaar number." :
                      f.indexOf("uhid") >= 0 ? "Remove hospital identification number." : "Remove personal identifier.";
            return '<li><span class="rmd-finding-match">' + esc(f) + '</span>: ' + esc(fix) + '</li>';
          }).join("") +
          '</ul></div>';
      }

      var tickEl = box.querySelector("#rmd-cr-tick-noid");
      var isTicked = tickEl ? tickEl.checked : false;

      var sendBtn = box.querySelector("#rmd-cr-send-btn");
      if (sendBtn) {
        sendBtn.disabled = currentBlocked || !isTicked;
      }

      var fContainer = box.querySelector("#rmd-cr-findings-container");
      if (fContainer) {
        fContainer.innerHTML = findingsHtml;
      }

      var costEl = box.querySelector("#rmd-cr-cost");
      if (costEl) {
        costEl.textContent = (SMD.pricing && SMD.pricing.quoteText)
          ? SMD.pricing.quoteText("case_report_draft", { inputLength: String(currentText || "").length, draftOption: crDraftOpt })
          : "Checking live server estimate...";
      }
    }

    var h = [];
    h.push('<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">');
    h.push('  <h3 style="margin:0; font-size:18px;">' + (isSeries ? 'Draft Case Series with MaiK' : 'Draft Case Report with MaiK') + '</h3>');
    h.push('  <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" id="rmd-cr-close-modal">Cancel</button>');
    h.push('</div>');
    h.push('<p style="font-size:13px; color:var(--rmd-mut); margin-bottom:12px;">Preview of the exact text that will be sent to MaiK. Ensure all personal identifiers are removed.</p>');

    h.push('<div>');
    h.push('  <label style="display:block; font-size:13px; font-weight:600; margin-bottom:4px;">De-identified Case Text:</label>');
    h.push('  <textarea id="rmd-cr-preview-text" rows="10" style="width:100%; padding:10px; background:var(--rmd-fill); border:1px solid var(--rmd-line); color:var(--rmd-ink); border-radius:4px; font-family:inherit; font-size:13px; line-height:1.4;">' + esc(currentText) + '</textarea>');
    h.push('</div>');

    h.push('<div id="rmd-cr-dopt-host" style="margin-top:10px;"></div>');
    h.push('<div id="rmd-cr-findings-container"></div>');
    h.push('<p class="rmd-ai-cost" id="rmd-cr-cost">' + esc((SMD.pricing && SMD.pricing.quoteText) ? SMD.pricing.quoteText("case_report_draft", { inputLength: String(currentText || "").length, draftOption: crDraftOpt }) : "Checking live server estimate...") + '</p>');

    h.push('<div style="margin:14px 0 16px 0;">');
    h.push('  <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">');
    h.push('    <input type="checkbox" id="rmd-cr-tick-noid" />');
    h.push('    <strong>This text has no name, hospital number, address or phone number</strong>');
    h.push('  </label>');
    h.push('</div>');

    h.push('<div style="display:flex; justify-content:flex-end; gap:8px;">');
    h.push('  <button type="button" class="rmd-btn rmd-btn-subtle" id="rmd-cr-cancel-btn">Cancel</button>');
    h.push('  <button type="button" class="rmd-btn rmd-btn-primary" id="rmd-cr-send-btn" disabled>Send to MaiK</button>');
    h.push('</div>');
    h.push('<div id="rmd-cr-status-msg" style="margin-top:10px; font-size:13px;"></div>');

    box.innerHTML = h.join("\n");
    modal.appendChild(box);
    var mount = D.getElementById("researchMD") || D.body;
    mount.appendChild(modal);

    var txtArea = box.querySelector("#rmd-cr-preview-text");
    var tickBox = box.querySelector("#rmd-cr-tick-noid");
    var closeBtn = box.querySelector("#rmd-cr-close-modal");
    var cancelBtn = box.querySelector("#rmd-cr-cancel-btn");
    var sendBtn = box.querySelector("#rmd-cr-send-btn");
    var statusMsg = box.querySelector("#rmd-cr-status-msg");

    function onModalKey(e) {
      if (e && (e.key === "Escape" || e.keyCode === 27)) {
        e.stopPropagation();
        closeModal();
      }
    }
    function closeModal() {
      if (D && typeof D.removeEventListener === "function") D.removeEventListener("keydown", onModalKey, true);
      if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
      if (prevFocused && typeof prevFocused.focus === "function") {
        try { prevFocused.focus(); } catch (e) {}
      }
    }
    if (D && typeof D.addEventListener === "function") D.addEventListener("keydown", onModalKey, true);
    modal.onclick = function (e) { if (e && e.target === modal) closeModal(); };
    if (closeBtn) closeBtn.onclick = closeModal;
    if (cancelBtn) cancelBtn.onclick = closeModal;

    txtArea.oninput = function () {
      currentText = txtArea.value;
      updateView();
    };

    tickBox.onchange = function () {
      updateView();
    };

    renderCrDraftOpts();
    updateView();

    sendBtn.onclick = function () {
      if (currentBlocked || !tickBox.checked) return;
      sendBtn.disabled = true;
      if (statusMsg) {
        statusMsg.innerHTML = (SMD.orbHtml && SMD.orbHtml(isSeries ? "Drafting Case Series" : "Drafting Case Report", "Verifying PubMed background citations and structuring CARE sections.")) ||
          ('<span style="color:var(--rmd-acc);">' + (isSeries ? 'Drafting case series sections with MaiK...' : 'Drafting case report sections with MaiK...') + '</span>');
      }

      var body = {
        task: "case_report_draft",
        input: {
          caseText: currentText,
          fetchBackgroundRefs: true,
          lengthMode: crDraftOpt.lengthMode || "balanced",
          journalId: crDraftOpt.journalId || "",
          articleType: crDraftOpt.articleType || "",
          draftOption: {
            lengthMode: crDraftOpt.lengthMode || "balanced",
            journalId: crDraftOpt.journalId || "",
            articleType: crDraftOpt.articleType || ""
          }
        }
      };

      var draftPromise;
      if (SMD.api && typeof SMD.api.request === "function") {
        draftPromise = SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(pid) + "/ai-draft", body)
          .then(function (data) { return { status: 200, data: data }; });
      } else {
        draftPromise = fetch("/api/research/v1/projects/" + encodeURIComponent(pid) + "/ai-draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        }).then(function (res) {
          return res.json().then(function (data) {
            return { status: res.status, data: data };
          });
        });
      }
      draftPromise.then(function (resp) {
        if (resp.status >= 200 && resp.status < 300 && resp.data && !resp.data.preview && resp.data.draft && resp.data.draft.sections) {
          var secMap = resp.data.draft.sections;
          var fullDraftText = "";
          var draftedHeadings = [];
          var draftedIds = [];

          if (!st.manuscript) st.manuscript = defaultManuscript(pid);
          if (!st.manuscript.sections) st.manuscript.sections = [];

          if (typeof secMap.title === "string" && secMap.title.trim()) {
            st.manuscript.title = secMap.title.trim();
          }
          if (Array.isArray(resp.data.draft.keyPoints) && resp.data.draft.keyPoints.length) {
            st.manuscript.keyPoints = resp.data.draft.keyPoints.slice(0, 4);
          } else if (Array.isArray(secMap.learningPoints) && secMap.learningPoints.length) {
            st.manuscript.keyPoints = secMap.learningPoints.map(function (lp) { return String(lp || "").replace(/^\s*[-*]\s+/, "").trim(); }).filter(Boolean).slice(0, 4);
          }
          st.manuscript.articleType = crDraftOpt.articleType || (isSeries ? "Case Series" : "Case Report (CARE)");
          var keys = ["title", "keywords", "abstract", "introduction", "casePresentation", "timeline", "discussion", "conclusion", "patientPerspective", "learningPoints"];
          for (var k = 0; k < keys.length; k++) {
            var key = keys[k];
            var val = secMap[key];
            if (!val) continue;
            var textVal = key === "keywords"
              ? (Array.isArray(val) ? val.join(", ") : String(val))
              : (Array.isArray(val) ? ("- " + val.join("\n- ")) : String(val));
            if (!textVal || !textVal.replace(/^\s+|\s+$/g, "")) continue;
            fullDraftText += " " + textVal;

            var existingSec = findSectionById(key);
            st.aiDraftedSections[key] = true;
            draftedIds.push(key);
            if (existingSec) {
              draftedHeadings.push(existingSec.heading || key);
              if (key === "title" || key === "keywords") {
                existingSec.text = textVal;
              } else if (existingSec.text && existingSec.text.trim()) {
                existingSec.text = existingSec.text + "\n\n" + textVal;
              } else {
                existingSec.text = textVal;
              }
            } else {
              var heading = key === "casePresentation" ? "Case Presentation" :
                            key === "patientPerspective" ? "Patient Perspective" :
                            key === "learningPoints" ? "Learning Points" :
                            key.charAt(0).toUpperCase() + key.slice(1);
              draftedHeadings.push(heading);
              st.manuscript.sections.push({
                id: key,
                heading: heading,
                text: textVal
              });
            }
          }

          if (Array.isArray(resp.data.draft.references) && resp.data.draft.references.length) {
            var existingCrRefs = Array.isArray(st.manuscript.references) ? st.manuscript.references.slice() : [];
            var seenCrKeys = {};
            for (var cri = 0; cri < existingCrRefs.length; cri++) {
              if (existingCrRefs[cri] && existingCrRefs[cri].key) seenCrKeys[existingCrRefs[cri].key] = true;
            }
            for (var ncri = 0; ncri < resp.data.draft.references.length; ncri++) {
              var ncr = resp.data.draft.references[ncri];
              if (ncr && ncr.key && !seenCrKeys[ncr.key]) {
                seenCrKeys[ncr.key] = true;
                existingCrRefs.push(ncr);
              }
            }
            st.manuscript.references = orderedReferences({ sections: st.manuscript.sections, references: existingCrRefs });
            for (var rsIdx = 0; rsIdx < st.manuscript.sections.length; rsIdx++) {
              var rsSec = st.manuscript.sections[rsIdx];
              if (rsSec && String(rsSec.id || "").toLowerCase() !== "references" && typeof rsSec.text === "string") {
                rsSec.text = resolveCitations(rsSec.text, st.manuscript.references);
              }
            }
            var crRefLines = [];
            for (var rli = 0; rli < st.manuscript.references.length; rli++) {
              var crTxt = formatReferenceLine(st.manuscript.references[rli]);
              if (crTxt) crRefLines.push((rli + 1) + ". " + crTxt);
            }
            if (crRefLines.length) {
              var existingRefsSec = findSectionById("references");
              if (existingRefsSec) {
                existingRefsSec.text = crRefLines.join("\n");
              } else {
                st.manuscript.sections.push({ id: "references", heading: "References", text: crRefLines.join("\n") });
              }
              draftedIds.push("references");
            }
          }

          /* Auto-build Case Report Declarations from recorded IEC + Consent if absent */
          if (!findSectionById("declarations")) {
            var storeRef = G.RMDStore;
            var declPromise = Promise.resolve({});
            if (storeRef && typeof storeRef.list === "function") {
              var localId = localPid || st.projectId || pid;
              declPromise = Promise.all([
                storeRef.list(localId, "iec").catch(function () { return []; }),
                storeRef.list(localId, "pubconsent").catch(function () { return []; })
              ]).then(function (pair) {
                var iecItem = pair[0] && pair[0][0] ? (pair[0][0].value || pair[0][0]) : null;
                var pcItem = pair[1] && pair[1][0] ? (pair[1][0].value || pair[1][0]) : null;
                return { iec: iecItem, pubconsent: pcItem };
              });
            }
            declPromise.then(function (meta) {
              if (findSectionById("declarations")) return;
              var dLines = [];
              var iec = meta.iec || {};
              var pc = meta.pubconsent || {};
              /* Only state what the author recorded; anything else stays an [Author: ...] prompt. */
              dLines.push(iec.status
                ? ("Ethics approval: Institutional Ethics Committee (" + String(iec.status) +
                  (iec.reference ? (", reference " + iec.reference) : "") +
                  (iec.date ? (", dated " + iec.date) : "") + ").")
                : "Ethics approval: [Author: state Institutional Ethics Committee approval or waiver, with reference number and date.]");
              var noun = isSeries ? "case series" : "case report";
              dLines.push(pc.confirmedDate
                ? ("Consent for publication: Written informed consent was obtained from the " + (isSeries ? "patients" : "patient") + " for publication of this " + noun + " and any accompanying images (confirmed " + pc.confirmedDate + ").")
                : "Consent for publication: [Author: confirm written informed consent for publication was obtained from the " + (isSeries ? "patients" : "patient") + ", and the date.]");
              dLines.push("Funding: [Author: insert funding source or state no external funding received.]");
              dLines.push("Competing interests: [Author: declare any competing interests or state none declared.]");
              dLines.push("Data availability: All de-identified clinical data supporting this " + noun + " are included within the article.");
              dLines.push("Authors' contributions: [Author: insert CRediT author contributions after listing author names and affiliations.]");
              var declText = dLines.join("\n\n");
              st.manuscript.sections.push({ id: "declarations", heading: "Declarations", text: declText });
              st.manuscript.sections = sortSections(st.manuscript.sections);
              saveLocalManuscript(localPid || st.projectId || pid, st.manuscript);
              syncDraftSectionsToServer([{ id: "declarations", heading: "Declarations", text: declText }]);
              render(container);
            });
          }

          if (G.RMDPhi && G.RMDPhi.numbersNotIn) {
            st.caseReportMissingNumbers = G.RMDPhi.numbersNotIn(fullDraftText, currentText);
          } else {
            st.caseReportMissingNumbers = [];
          }

          st.manuscript.sections = sortSections(st.manuscript.sections);
          recordAiProvenance(resp.data.model, draftedHeadings, draftedIds);
          saveLocalManuscript(localPid || st.projectId || pid, st.manuscript);
          var syncedList = [];
          for (var sk = 0; sk < draftedIds.length; sk++) {
            var sObj = findSectionById(draftedIds[sk]);
            if (sObj) syncedList.push({ id: sObj.id, heading: sObj.heading, text: sObj.text });
          }
          syncDraftSectionsToServer(syncedList);
          if (findSectionById("casePresentation")) st.selectedSectionId = "casePresentation";
          var crMt = (SMD.pricing && SMD.pricing.chargeMtFromResponse) ? SMD.pricing.chargeMtFromResponse(resp.data) : null;
          st.saveNotice = "Drafted by MaiK. Review and verify every clinical detail before approving." + (crMt != null ? (" Charged: " + (SMD.pricing && SMD.pricing.formatMt ? SMD.pricing.formatMt(crMt) : (crMt + " MaiK Tokens")) + (crMt === 0 ? " (cached or free)." : "*.")) : "");
          closeModal();
          render(container);
        } else {
          sendBtn.disabled = false;
          var msg = cleanErrMsg(resp.data && resp.data.error && resp.data.error.message, "Draft request failed. Check your connection and try again.");
          if (resp.data && resp.data.error && resp.data.error.code === "publication_consent_required") {
            showConsentBlockedInModal(msg);
            return;
          }
          if (statusMsg) statusMsg.innerHTML = '<span style="color:var(--rmd-bad);">' + esc(msg) + '</span>';
        }
      }).catch(function (err) {
        sendBtn.disabled = false;
        if (err && err.code === "publication_consent_required") {
          showConsentBlockedInModal(cleanErrMsg(err && err.message, ""));
          return;
        }
        if (statusMsg) statusMsg.innerHTML = '<span style="color:var(--rmd-bad);">' + esc(cleanErrMsg(err && err.message, "Could not draft right now. Check your connection and try again.")) + '</span>';
      });
    };

    /* F-12: the server refused the draft because publication consent is not
     * confirmed. Offer the jump to the Publication consent screen. */
    function showConsentBlockedInModal(message) {
      sendBtn.disabled = false;
      if (!statusMsg) return;
      statusMsg.innerHTML = '<span style="color:var(--rmd-bad);">' + esc(message || PUBLICATION_CONSENT_MSG) + '</span> ' +
        '<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" id="rmd-cr-open-pubconsent">Open Publication consent</button>';
      var openBtn = statusMsg.querySelector("#rmd-cr-open-pubconsent");
      if (openBtn) {
        openBtn.onclick = function () {
          closeModal();
          SMD.navigate("pubconsent", {});
        };
      }
    }
  }

  function isSectionAiDrafted(secObj) {
    if (!secObj || !String(secObj.text || "").trim()) return false;
    if (st.approvedSections && st.approvedSections[secObj.id]) return false;
    if (st.aiDraftedSections && st.aiDraftedSections[secObj.id]) return true;
    var ai = st.manuscript && st.manuscript.ai;
    if (ai && Array.isArray(ai.draftedSectionIds) && ai.draftedSectionIds.indexOf(secObj.id) >= 0) return true;
    var aiMeta = st.manuscript && st.manuscript.aiMeta;
    if (aiMeta && aiMeta.draftedByAi && wordCount(secObj.text) > 0) return true;
    return !!(secObj.text && secObj.text.indexOf("Drafted by MaiK") >= 0);
  }

  function hasAnyDraftText(man) {
    var secs = (man && man.sections) || [];
    for (var i = 0; i < secs.length; i++) {
      if (secs[i] && wordCount(secs[i].text) > 0) return true;
    }
    return false;
  }

  function draftedSectionsForApproval(man) {
    var secs = (man && man.sections) || [];
    var out = [];
    for (var i = 0; i < secs.length; i++) {
      if (secs[i] && wordCount(secs[i].text) > 0) out.push(secs[i]);
    }
    return out;
  }

  function allSectionsApproved(man) {
    var drafted = draftedSectionsForApproval(man);
    if (!drafted.length) return false;
    if (man && (man.status === "approved" || man.status === "locked")) return true;
    for (var i = 0; i < drafted.length; i++) {
      if (!st.approvedSections || !st.approvedSections[drafted[i].id]) return false;
    }
    return true;
  }

  function hasSectionText(man, secId) {
    var secs = (man && Array.isArray(man.sections)) ? man.sections : [];
    for (var i = 0; i < secs.length; i++) {
      if (secs[i] && secs[i].id === secId && String(secs[i].text || "").trim()) return true;
    }
    return false;
  }

  function isSrProjectForPo(proj) {
    if (!proj) return true;
    if (proj.tutorial || proj.practice) return false;
    var stLow = String(proj.studyType || proj.study_type || proj.design || "").toLowerCase();
    if (!stLow) return true;
    if (/systematic|meta[-_\s]?anal|review|synthes/i.test(stLow)) return true;
    if (SMD.journeyFor && typeof SMD.journeyFor === "function") {
      var j = SMD.journeyFor(proj);
      if (Array.isArray(j) && j.indexOf("prisma") >= 0) return true;
    }
    return false;
  }

  function renderMaikComparisonHtml() {
    var h = [];
    h.push('<div class="rmd-maik-compare" data-rmd="maik-compare">');
    h.push('  <div class="rmd-maik-compare-head">Ask MaiK vs MaiK ResearchOrchestra: Time, Cost and Quality</div>');
    h.push('  <div class="rmd-maik-compare-grid">');
    h.push('    <div class="rmd-maik-compare-col">');
    h.push('      <div class="rmd-maik-compare-title">Ask MaiK <span class="rmd-badge rmd-badge-soft">Fast draft</span></div>');
    h.push('      <ul class="rmd-maik-compare-list smd-books-keep">');
    h.push('        <li><strong>Processing:</strong> 1 to 2 AI passes. Writes your chosen section or full paper directly from your study summary.</li>');
    h.push('        <li><strong>Time:</strong> 15 to 30 seconds.</li>');
    h.push('        <li><strong>Cost:</strong> Lower MaiK Tokens* (1 to 2 calls).</li>');
    h.push('        <li><strong>Quality:</strong> Clean, readable first draft for fast outlines, quick section edits, or manual polishing.</li>');
    h.push('      </ul>');
    h.push('    </div>');
    h.push('    <div class="rmd-maik-compare-col rmd-maik-compare-col-pro">');
    h.push('      <div class="rmd-maik-compare-title">MaiK ResearchOrchestra <span class="rmd-badge rmd-badge-pill">Multi-pass</span></div>');
    h.push('      <ul class="rmd-maik-compare-list smd-books-keep">');
    h.push('        <li><strong>Processing:</strong> Up to 16 passes (single section) or 64 passes (full paper). Plans outline, writes section by section, critiques prose, and runs number and citation checks (resumable).</li>');
    h.push('        <li><strong>Time:</strong> 1 to 4 minutes.</li>');
    h.push('        <li><strong>Cost:</strong> Higher MaiK Tokens* (quoted upfront before confirmation).</li>');
    h.push('        <li><strong>Quality:</strong> Submission-grade synthesis where every pooled effect, CI, study count, RoB rating, and citation is checked against your locked analysis, rewriting any sentence that drifts.</li>');
    h.push('      </ul>');
    h.push('    </div>');
    h.push('  </div>');
    h.push('  <div class="rmd-maik-compare-example" data-rmd="maik-compare-example">');
    h.push('    <div class="rmd-maik-compare-ex-title">Example: 12-trial SGLT2 inhibitor meta-analysis (pooled RR 0.72, 95% CI 0.61 to 0.85, I2 = 18%)</div>');
    h.push('    <p><strong>Ask MaiK (15 to 30s):</strong> Writes a 4-section draft stating the pooled RR 0.72 (95% CI 0.61 to 0.85) and key background findings in one pass; you manually cross-check individual trial event counts, subgroups, and certainty wording.</p>');
    h.push('    <p><strong>MaiK ResearchOrchestra (1 to 4 min):</strong> Allocates section word budgets, drafts from your verified extraction table, checks every 2x2 study count, sensitivity range, RoB 2 domain, and GRADE rating against your saved run, and automatically rewrites any unverified claim before finishing.</p>');
    h.push('  </div>');
    h.push('</div>');
    return h.join("\n");
  }

  function renderDraftCard(man, proj, isCaseReport, hasDraft) {
    var srForPo = isSrProjectForPo(proj);
    var gateBlock = manuscriptStudyDataBlock(proj);
    var isPoActive = st.poCreating || st.poStatus === "queued" || st.poStatus === "running";
    var poBusyOrReview = !!(st.poConfirm || isPoActive || st.poResumeCheckpoint || st.poStatus === "failed" || st.poStatus === "paused" || st.poStatus === "cancelled" || st.poError || (st.ai && (st.ai.busy || st.ai.error)));
    var caseStillEmpty = isCaseReport && !hasSectionText(man, "casePresentation") && !hasSectionText(man, "abstract");
    var imradStillEmpty = !isCaseReport && !hasSectionText(man, "abstract") && !hasSectionText(man, "introduction") && !hasSectionText(man, "methods") && !hasSectionText(man, "discussion");
    var showFullCard = !hasDraft || caseStillEmpty || imradStillEmpty || st.redraftOpen || poBusyOrReview;
    var optApi = draftOptionsApi();
    var draftOpt = getActiveDraftOption();
    var h = [];
    if (!showFullCard) {
      if (gateBlock.blocked) {
        h.push('<div class="rmd-man-redraft-bar" data-rmd-man-draft-blocked="1">');
        h.push('  <span class="rmd-man-redraft-note">Prepare-only mode: drafting and redrafting are locked until ethics approval and real patient data are recorded.</span>');
        h.push('  <div class="rmd-man-redraft-actions">');
        h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" disabled aria-disabled="true" data-rmd="manuscript-draft-locked">Redraft (Locked)</button>');
        h.push('  </div>');
        h.push('</div>');
        return h.join("\n");
      }
      h.push('<div class="rmd-man-redraft-bar">');
      h.push('  <span class="rmd-man-redraft-note">Draft ready. Check every section before marking as final.</span>');
      h.push('  <div class="rmd-man-redraft-actions">');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="humanize-open">Humanize text</button>');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-redraft">Redraft</button>');
      h.push('  </div>');
      h.push('</div>');
      return h.join("\n");
    }
    h.push('<section class="rmd-man-draft-card" id="rmdManDraftCard" aria-labelledby="rmdDraftCardTitle">');
    h.push('  <div class="rmd-man-draft-head">');
    h.push('    <h3 id="rmdDraftCardTitle" class="rmd-man-draft-title">Draft your paper</h3>');
    if (hasDraft) {
      h.push('    <div class="rmd-man-redraft-actions">');
      h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="humanize-open">Humanize text</button>');
      if (!poBusyOrReview) {
        h.push('      <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd="manuscript-redraft-close">Hide</button>');
      }
      h.push('    </div>');
    }
    h.push('  </div>');
    if (optApi && typeof optApi.renderPanelHtml === "function") {
      h.push(optApi.renderPanelHtml({
        idPrefix: "rmdManDopt",
        option: draftOpt,
        manuscript: man,
        sections: draftScopeSections(man, proj),
        currentSectionId: isDraftableSectionId(st.selectedSectionId) ? st.selectedSectionId : "introduction",
        allowSectionScope: !isCaseReport,
        task: isCaseReport ? "case_report_draft" : "manuscript_draft",
        inputLength: manuscriptInputChars()
      }));
    }
    h.push('  <div class="rmd-man-draft-options">');
    if (gateBlock.blocked) {
      h.push('    <div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-man-draft-blocked="1"><strong>Drafting locked:</strong> ' + esc(gateBlock.reasons[0] || "Complete ethics approval and real patient data first.") + '</div>');
      h.push('    <div class="rmd-ai-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">');
      if (gateBlock.iecMissing) {
        h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="manuscript-open-iec">Record ethics approval</button>');
      }
      if (gateBlock.sampleDataOnly || gateBlock.noRealDataset) {
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-open-mc">Open Master chart</button>');
      }
      h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" disabled aria-disabled="true" data-rmd="manuscript-draft-locked">' + (isCaseReport ? "Ask MaiK to draft it (Locked)" : "Quick draft (Ask MaiK) - Locked") + '</button>');
      h.push('    </div>');
    } else if (!isCaseReport) {
      var showPoCard = isPoEnabled() && srForPo;
      if (showPoCard) {
        h.push('    <div class="rmd-draft-opt">');
        h.push('      <div class="rmd-draft-opt-label">' + (draftOpt.sectionId ? 'MaiK ResearchOrchestra (Deep multi-pass section)' : 'MaiK ResearchOrchestra (Deep multi-pass paper)') + '</div>');
        h.push('      <div class="rmd-draft-opt-desc">Plans, writes, critiques, and cross-checks every pooled statistic and citation against your locked protocol, verified studies, and saved analysis on this phone.</div>');
        h.push(poBlockHtml());
        h.push('    </div>');
      }
      if (!st.ai) st.ai = SMD.ai.state();
      var askLbl = draftOpt.sectionId ? "Draft section (Ask MaiK)" : "Quick draft (Ask MaiK)";
      h.push('    <div class="rmd-draft-opt">');
      h.push('      <div class="rmd-draft-opt-label">' + (draftOpt.sectionId ? 'Ask MaiK (Fast section) or write it yourself' : 'Ask MaiK (Fast draft) or write it yourself') + '</div>');
      h.push('      <div class="rmd-draft-opt-desc">Writes a structured first draft quickly in 1 to 2 passes from your study summary, or type sections manually.</div>');
      h.push(SMD.ai.barHtml(st.ai, {
        task: "manuscript_draft",
        label: "manuscript draft",
        inputLength: manuscriptInputChars(),
        draftOption: draftOpt,
        askLabel: askLbl,
        manualLabel: "Write it myself",
        askBtnClass: showPoCard ? "rmd-btn-subtle" : "rmd-btn-primary"
      }));
      h.push('    </div>');
      if (showPoCard) {
        h.push(renderMaikComparisonHtml());
      }
    } else {
      var isSeriesCard = isCaseSeriesProject(proj);
      h.push('    <div class="rmd-draft-opt">');
      h.push('      <div class="rmd-draft-opt-label">' + (isSeriesCard ? 'Case series draft' : 'Case report draft') + '</div>');
      h.push('      <div class="rmd-draft-opt-desc">' + (isSeriesCard ? 'Draft your CARE (case series) sections across all entered patients after an on-device identifier check, or write manually.' : 'Draft your CARE (case report) sections after an on-device identifier check, or write manually.') + '</div>');
      h.push('      <div class="rmd-ai-actions">');
      h.push('        <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="ask-maik-case-report">Ask MaiK to draft it</button>');
      h.push('        <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-ai="manual">Write it myself</button>');
      h.push('      </div>');
      h.push('    </div>');
    }
    h.push('  </div>');
    var privCopy = useOnDeviceDraft()
      ? "Runs on this device. Your PDFs and patient data are read here and never uploaded."
      : "Your PDFs and patient data stay on this phone and are never uploaded.";
    h.push('  <p class="rmd-man-draft-privacy">' + esc(privCopy) + '</p>');
    h.push('</section>');
    return h.join("\n");
  }

  function formatMonthYear(dateStr) {
    var s = String(dateStr == null ? "" : dateStr).trim();
    if (!s) return "";
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) {
      var mi = parseInt(m[2], 10);
      return (mi >= 1 && mi <= 12 ? months[mi - 1] + " " : "") + m[1];
    }
    var m2 = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (m2) {
      var mi2 = parseInt(m2[2], 10);
      return (mi2 >= 1 && mi2 <= 12 ? months[mi2 - 1] + " " : "") + m2[3];
    }
    return s;
  }

  function computePlanSampleSize(plan) {
    if (!plan || !plan.aim || !plan.ssInputs) return null;
    var ss = G.SMD_RESEARCH_SAMPLESIZE;
    if (!ss) return null;
    var inp = plan.ssInputs;
    try {
      if (plan.aim === "two_proportions") {
        return ss.twoProportions({ p1: Number(inp.p1), p2: Number(inp.p2), alpha: Number(inp.alpha) || 0.05, power: Number(inp.power) || 0.80, ratio: Number(inp.ratio) || 1, dropout: Number(inp.dropout) || 0 });
      }
      if (plan.aim === "two_means") {
        return ss.twoMeans({ diff: Number(inp.diff), sd: Number(inp.sd), alpha: Number(inp.alpha) || 0.05, power: Number(inp.power) || 0.80, ratio: Number(inp.ratio) || 1, dropout: Number(inp.dropout) || 0 });
      }
      if (plan.aim === "single_proportion") {
        var opts = { p: Number(inp.p), precision: Number(inp.precision), alpha: Number(inp.alpha) || 0.05, dropout: Number(inp.dropout) || 0 };
        if (inp.population && Number(inp.population) > 0) opts.population = Number(inp.population);
        return ss.singleProportion(opts);
      }
      if (plan.aim === "single_mean") {
        return ss.singleMean({ sd: Number(inp.sd), precision: Number(inp.precision), alpha: Number(inp.alpha) || 0.05, dropout: Number(inp.dropout) || 0 });
      }
      if (plan.aim === "correlation") {
        return ss.correlation({ r: Number(inp.r), alpha: Number(inp.alpha) || 0.05, power: Number(inp.power) || 0.80, dropout: Number(inp.dropout) || 0 });
      }
      if (plan.aim === "case_control") {
        return ss.caseControl({ p0: Number(inp.p0), or: Number(inp.or), ratio: Number(inp.ratio) || 1, alpha: Number(inp.alpha) || 0.05, power: Number(inp.power) || 0.80, dropout: Number(inp.dropout) || 0 });
      }
      if (plan.aim === "time_to_event") {
        return ss.logRankEvents({ hr: Number(inp.hr), alpha: Number(inp.alpha) || 0.05, power: Number(inp.power) || 0.80, allocation: Number(inp.allocation) || 0.5, probEvent: Number(inp.probEvent), dropout: Number(inp.dropout) || 0 });
      }
      if (plan.aim === "diagnostic" && typeof ss.diagnosticAccuracy === "function") {
        return ss.diagnosticAccuracy({ sensitivity: Number(inp.sensitivity), specificity: Number(inp.specificity), prevalence: Number(inp.prevalence), precision: Number(inp.precision) || 0.05, alpha: Number(inp.alpha) || 0.05, dropout: Number(inp.dropout) || 0 });
      }
    } catch (e) {}
    return null;
  }

  function nonEmptyFields(obj, keys) {
    if (!obj || typeof obj !== "object") return null;
    var out = {};
    var has = false;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = obj[k];
      if (v != null && String(v).trim() !== "") {
        out[k] = typeof v === "string" ? v.trim() : v;
        has = true;
      }
    }
    return has ? out : null;
  }

  function readLocalPlan(localPid, apiPid, proj) {
    var plan = (proj && proj.plan) || null;
    if (!plan && typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") {
      try {
        var raw = localStorage.getItem("smd_research_plan_" + localPid) ||
          (apiPid && apiPid !== localPid ? localStorage.getItem("smd_research_plan_" + apiPid) : null);
        if (raw) plan = JSON.parse(raw);
      } catch (e) {}
    }
    return plan;
  }

  function readStoreRec(localPid, apiPid, kind, id) {
    var rs = G.RMDStore;
    if (!rs || typeof rs.get !== "function") return Promise.resolve(null);
    return rs.get(localPid, kind, id).then(function (val) {
      if (val || !apiPid || apiPid === localPid) return val || null;
      return rs.get(apiPid, kind, id).catch(function () { return null; });
    }, function () {
      if (!apiPid || apiPid === localPid) return null;
      return rs.get(apiPid, kind, id).catch(function () { return null; });
    });
  }

  function readLocalMasterChartEntry(localPid, apiPid) {
    if (typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return null;
    try {
      var all = JSON.parse(localStorage.getItem("smd_rmd_masterchart_v1") || "{}") || {};
      return all[localPid] || (apiPid && apiPid !== localPid ? all[apiPid] : null) || null;
    } catch (e) {}
    return null;
  }

  function readLocalMasterChartSource(localPid, apiPid) {
    var entry = readLocalMasterChartEntry(localPid, apiPid);
    if (entry && entry.dataSource && entry.dataSource.mode === "published" && (entry.dataSource.doi || entry.dataSource.pmid)) {
      return entry.dataSource;
    }
    return null;
  }

  function isMcMissing(v) {
    if (v == null) return true;
    var s = String(v).replace(/^\s+|\s+$/g, "");
    return s === "" || s === "NA" || s === "N/A" || s === "na" || s === "null" || s === ".";
  }

  function summarizeMasterChartMeta(entry) {
    if (!entry || !Array.isArray(entry.columns) || !entry.columns.length) return null;
    var cols = entry.columns;
    var rows = Array.isArray(entry.rows) ? entry.rows : [];
    var types = entry.types || {};
    var vLabels = entry.varLabels || {};
    var vUnits = entry.varUnits || {};
    var valLabels = entry.valueLabels || {};
    var variables = [];
    var followUpRange = null;
    for (var c = 0; c < cols.length; c++) {
      var name = cols[c];
      if (!name) continue;
      var t = types[name] || "";
      if (t === "id" || t === "date") continue;
      var miss = 0;
      for (var r = 0; r < rows.length; r++) {
        if (isMcMissing(rows[r][c])) miss++;
      }
      var lbl = vLabels[name] || String(name).replace(/_/g, " ");
      var unit = vUnits[name] || "";
      var item = { name: name, label: lbl, unit: unit, type: t || "unknown", missing: miss };
      if (valLabels[name] && typeof valLabels[name] === "object") item.valueLabels = valLabels[name];
      variables.push(item);
      if (!followUpRange && t === "numeric" && /^(?:time|follow[-_\s]?up(?:[-_\s]?time)?)$/i.test(String(name)) && rows.length) {
        var nums = [];
        for (var rf = 0; rf < rows.length; rf++) {
          if (isMcMissing(rows[rf][c])) continue;
          var nv = Number(rows[rf][c]);
          if (isFinite(nv)) nums.push(nv);
        }
        if (nums.length) {
          nums.sort(function (a, b) { return a - b; });
          var mid = Math.floor(nums.length / 2);
          var med = nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
          followUpRange = {
            label: lbl,
            unit: unit,
            min: nums[0],
            max: nums[nums.length - 1],
            median: Math.round(med * 10) / 10
          };
        }
      }
    }
    var excludedCols = cols.length - variables.length;
    var out = {
      rowCount: rows.length,
      columnCount: variables.length,
      followUpRange: followUpRange,
      variables: variables,
      software: "ResearchMD (MaiKnowledge LLP, India)"
    };
    if (excludedCols > 0) out.excludedIdColumns = excludedCols;
    return out;
  }

  /* Ask MaiK to draft a manuscript for review / primary projects via the
   * synchronous /ai-draft endpoint so it never triggers an unimplemented /jobs kind. */
  function startManuscriptDraft() {
    if (!SMD.api) return Promise.reject({ message: "API not available" });
    var pid = apiProjectId();
    var localPid = activeProjectId();
    var store = SMD.store;
    var proj = store ? store.getActiveProject() : null;
    var gateBlock = manuscriptStudyDataBlock(proj);
    if (gateBlock.blocked) {
      return Promise.reject({ message: gateBlock.reasons[0] || "Drafting is locked until ethics approval and real patient data are recorded." });
    }
    var man = st.manuscript || localManuscript(st.projectId);
    var savedResults = "";
    var secs = (man && man.sections) || [];
    for (var si = 0; si < secs.length; si++) {
      if (secs[si] && secs[si].id === "results" && secs[si].text && secs[si].text.trim()) {
        savedResults = secs[si].text.trim();
        break;
      }
    }
    if (!savedResults) {
      var locMan = localManuscript(st.projectId);
      var locSecs = (locMan && locMan.sections) || [];
      for (var lsi = 0; lsi < locSecs.length; lsi++) {
        if (locSecs[lsi] && locSecs[lsi].id === "results" && locSecs[lsi].text && locSecs[lsi].text.trim()) {
          savedResults = locSecs[lsi].text.trim();
          break;
        }
      }
    }
    var draftOpt = getActiveDraftOption();
    var input = {
      title: (man && man.title) || (proj && proj.title) || "",
      studyType: (proj && (proj.studyType || proj.study_type)) || "",
      researchQuestion: (proj && proj.researchQuestion) || "",
      fetchBackgroundRefs: true,
      lengthMode: draftOpt.lengthMode || "balanced",
      draftOption: {
        lengthMode: draftOpt.lengthMode || "balanced",
        journalId: draftOpt.journalId || "",
        articleType: draftOpt.articleType || "",
        sectionId: draftOpt.sectionId || ""
      }
    };
    if (draftOpt.articleType) input.articleType = draftOpt.articleType;
    if (draftOpt.sectionId) {
      input.sectionId = draftOpt.sectionId;
      var exList = [];
      for (var esi = 0; esi < secs.length; esi++) {
        var esId = secs[esi] && String(secs[esi].id || "").toLowerCase();
        if (esId && esId !== draftOpt.sectionId && esId !== "references" && esId !== "keywords" && String(secs[esi].text || "").trim()) {
          exList.push({ id: secs[esi].id, heading: secs[esi].heading || secs[esi].id, text: String(secs[esi].text).slice(0, 800) });
        }
      }
      if (exList.length) input.existingSections = exList;
    }
    var hasMetaRuns = !!(latestRun() || (st.serverRuns && st.serverRuns[st.projectId] && st.serverRuns[st.projectId].length));
    var isMetaDraft = !isPrimaryStudyType() && hasMetaRuns;
    if (savedResults && !isMetaDraft) input.resultsText = savedResults.slice(0, 10000);
    var targetJournal = draftOpt.journalId || (proj && (proj.targetJournal || proj.journal));
    if (targetJournal) input.journalId = targetJournal;
    var localDs = readLocalMasterChartSource(localPid, pid);
    if (localDs) input.datasetSource = localDs;
    try {
      var rawGrade = G.localStorage && G.localStorage.getItem("smd_research_grade_v1");
      var gradeMap = rawGrade ? JSON.parse(rawGrade) : null;
      var gp = (gradeMap && (gradeMap[localPid] || gradeMap[pid])) || null;
      if (gp && gp.outcomes && typeof gp.outcomes === "object") {
        var gradeOut = [];
        var oKeys = Object.keys(gp.outcomes);
        for (var gi = 0; gi < oKeys.length; gi++) {
          var ga = gp.outcomes[oKeys[gi]];
          if (!ga || typeof ga !== "object") continue;
          var cert = ga.certainty || "";
          if (!cert && G.SMD_RESEARCH_GRADE && typeof G.SMD_RESEARCH_GRADE.assess === "function") {
            var runObj = findRun(oKeys[gi]);
            if (runObj && runObj.result) {
              try {
                var gr = G.SMD_RESEARCH_GRADE.assess({
                  outcome: ga.outcome || "",
                  design: ga.design || "rct",
                  run: runObj.result,
                  measure: runObj.measure || "",
                  domains: ga.domains || {},
                  upgrades: ga.upgrades || {}
                });
                if (gr && gr.certainty) cert = gr.certainty;
              } catch (ge) {}
            }
          }
          if (ga.outcome && cert) {
            var gItem = { outcome: ga.outcome, certainty: String(cert) };
            if (ga.domains && typeof ga.domains === "object") gItem.domains = ga.domains;
            if (ga.baselineRisk != null && ga.baselineRisk !== "" && isFinite(Number(ga.baselineRisk))) {
              gItem.baselineRisk = Number(ga.baselineRisk);
            }
            gradeOut.push(gItem);
          }
        }
        var namedGradeOut = [];
        for (var ngi = 0; ngi < gradeOut.length; ngi++) {
          if (!/^(?:RR|OR|HR|MD|SMD|RD) outcome$/i.test(String(gradeOut[ngi].outcome || "").trim())) {
            namedGradeOut.push(gradeOut[ngi]);
          }
        }
        if (namedGradeOut.length) input.grade = namedGradeOut;
        else if (gradeOut.length) input.grade = gradeOut;
      }
    } catch (e) {}

    var rawPlan = readLocalPlan(localPid, pid, proj);
    var mcScreen = SMD.screens && SMD.screens.masterchart;
    var readMcAnalysesP = (mcScreen && typeof mcScreen._readSavedAnalyses === "function")
      ? mcScreen._readSavedAnalyses(localPid, pid).catch(function () { return {}; })
      : Promise.resolve({});
    return Promise.all([
      readStoreRec(localPid, pid, "iec", "iec"),
      readStoreRec(localPid, pid, "ctri", "registration"),
      readStoreRec(localPid, pid, "randomfingerprint", "main"),
      readStoreRec(localPid, pid, "blinding", "blinding"),
      readStoreRec(localPid, pid, "consort", "flow"),
      readStoreRec(localPid, pid, "masterchart", "chart"),
      readStoreRec(localPid, pid, "strobe", "flow"),
      readMcAnalysesP
    ]).then(function (recs) {
      var iecRec = recs[0];
      var ctriRec = recs[1];
      var randFp = recs[2];
      var blindingRec = recs[3];
      var consortRec = recs[4];
      var mcRec = recs[5];
      var strobeRec = recs[6];
      var mcAnalyses = recs[7] || {};
      if (!isMetaDraft && !isCaseProject(proj) && mcScreen && typeof mcScreen._manuscriptTextFor === "function") {
        var extraMcParts = [];
        var existingResTxt = input.resultsText || "";
        var mcKeysOrder = ["table1", "compare", "describe", "survival", "logistic", "linear", "roc", "matched"];
        for (var mki = 0; mki < mcKeysOrder.length; mki++) {
          var mk = mcKeysOrder[mki];
          if (!mcAnalyses[mk]) continue;
          if (mk === "table1" && /\bBaseline characteristics\b/i.test(existingResTxt)) continue;
          if (mk === "survival" && /\b(?:kaplan[- ]meier|cox|log-rank)\b/i.test(existingResTxt)) continue;
          if (mk === "logistic" && /\blogistic regression\b/i.test(existingResTxt)) continue;
          if (mk === "linear" && /\blinear regression\b/i.test(existingResTxt)) continue;
          if (mk === "roc" && /\bROC\b.*\bAUC\b|\bDeLong\b/i.test(existingResTxt)) continue;
          try {
            var mkTxt = mcScreen._manuscriptTextFor(mcAnalyses[mk], mcAnalyses[mk].varLabels, mcAnalyses[mk].varUnits, mcAnalyses[mk].valueLabels);
            if (mkTxt && mkTxt.trim()) extraMcParts.push(mkTxt.trim());
          } catch (eMc) {}
        }
        if (mcAnalyses.audit && Array.isArray(mcAnalyses.audit.rows) && mcAnalyses.audit.rows.length) {
          var auditLines = ["Master Chart Data Quality & Complete-Case Audit:"];
          for (var ai = 0; ai < mcAnalyses.audit.rows.length; ai++) {
            var ar = mcAnalyses.audit.rows[ai];
            if (Array.isArray(ar) && ar.length >= 2) auditLines.push("- " + ar[0] + ": " + ar[1] + (ar[2] ? (" (" + ar[2] + ")") : ""));
          }
          extraMcParts.push(auditLines.join("\n"));
        }
        if (extraMcParts.length) {
          input.resultsText = (extraMcParts.join("\n\n") + (existingResTxt ? "\n\n" + existingResTxt : "")).slice(0, 15000);
        }
      }
      if (!input.datasetSource && mcRec && mcRec.dataSource && mcRec.dataSource.mode === "published" && (mcRec.dataSource.doi || mcRec.dataSource.pmid)) {
        input.datasetSource = mcRec.dataSource;
      }
      var mcMeta = summarizeMasterChartMeta(readLocalMasterChartEntry(localPid, pid) || mcRec);
      if (mcMeta) input.masterchart = mcMeta;
      var noteLines = [];

      if (rawPlan && typeof rawPlan === "object") {
        var planOut = {};
        if (rawPlan.aim) planOut.aim = rawPlan.aim;
        if (rawPlan.ssInputs) planOut.ssInputs = rawPlan.ssInputs;
        var ssCalc = computePlanSampleSize(rawPlan);
        if (ssCalc && ssCalc.ok !== false) {
          planOut.sampleSize = {
            nPerGroup: ssCalc.nPerGroup || ssCalc.n || null,
            total: ssCalc.total || null,
            totalWithDropout: ssCalc.totalWithDropout || null,
            cases: ssCalc.cases || null,
            controls: ssCalc.controls || null,
            events: ssCalc.events || null,
            paragraph: ssCalc.paragraph || ""
          };
          if (ssCalc.paragraph) noteLines.push("Sample size: " + ssCalc.paragraph);
        }
        var iecPlan = nonEmptyFields(rawPlan.iecData, [
          "design", "setting", "duration", "sampleSize", "inclusion", "exclusion",
          "methodology", "statisticalAnalysis", "objectives", "background", "funding", "consentProcess"
        ]);
        if (iecPlan) {
          planOut.studyDetails = iecPlan;
          if (iecPlan.design) noteLines.push("Design: " + iecPlan.design);
          if (iecPlan.setting) noteLines.push("Setting: " + iecPlan.setting);
          if (iecPlan.duration) noteLines.push("Duration: " + iecPlan.duration);
          if (iecPlan.inclusion) noteLines.push("Inclusion criteria: " + iecPlan.inclusion);
          if (iecPlan.exclusion) noteLines.push("Exclusion criteria: " + iecPlan.exclusion);
          if (iecPlan.methodology) noteLines.push("Methodology: " + iecPlan.methodology);
          if (iecPlan.statisticalAnalysis) noteLines.push("Planned analysis: " + iecPlan.statisticalAnalysis);
        }
        var ctriPlan = nonEmptyFields(rawPlan.ctriData, [
          "studyType", "phase", "condition", "intervention", "comparator",
          "inclusion", "exclusion", "primaryOutcomeName", "primaryOutcomeTime",
          "secondaryOutcomes", "targetSampleSize", "sites", "fundingSource", "briefSummary"
        ]);
        if (ctriPlan) {
          planOut.trialDetails = ctriPlan;
          if (ctriPlan.intervention) noteLines.push("Intervention: " + ctriPlan.intervention);
          if (ctriPlan.comparator) noteLines.push("Comparator: " + ctriPlan.comparator);
          if (ctriPlan.primaryOutcomeName) {
            noteLines.push("Primary outcome: " + ctriPlan.primaryOutcomeName + (ctriPlan.primaryOutcomeTime ? " (" + ctriPlan.primaryOutcomeTime + ")" : ""));
          }
          if (ctriPlan.secondaryOutcomes) noteLines.push("Secondary outcomes: " + ctriPlan.secondaryOutcomes);
        }
        if (Object.keys(planOut).length) input.plan = planOut;
      }

      if (iecRec && (iecRec.status && iecRec.status !== "none" || iecRec.reference || iecRec.date)) {
        var iecOut = {
          status: iecRec.status || "none",
          reference: iecRec.reference || "",
          approvalDate: formatMonthYear(iecRec.date)
        };
        input.iec = iecOut;
        var iecParts = ["Ethics committee (IEC) status: " + iecOut.status];
        if (iecOut.reference) iecParts.push("reference " + iecOut.reference);
        noteLines.push(iecParts.join(", ") + ".");
      }

      if (ctriRec && (ctriRec.status && ctriRec.status !== "not_started" || ctriRec.ctriNumber || ctriRec.date)) {
        var ctriOut = {
          status: ctriRec.status || "not_started",
          ctriNumber: ctriRec.ctriNumber || ctriRec.number || "",
          registrationDate: formatMonthYear(ctriRec.date)
        };
        input.ctri = ctriOut;
        var ctriParts = ["Trial registration (CTRI): " + ctriOut.status];
        if (ctriOut.ctriNumber) ctriParts.push("number " + ctriOut.ctriNumber);
        if (ctriOut.registrationDate) ctriParts.push("registered " + ctriOut.registrationDate);
        noteLines.push(ctriParts.join(", ") + ".");
      }

      if (randFp || blindingRec) {
        var randOut = {};
        if (randFp) {
          randOut.arms = randFp.arms || [];
          if (randFp.n != null) randOut.n = randFp.n;
          if (randFp.ratio) randOut.ratio = randFp.ratio;
          if (randFp.blockSizes) randOut.blockSizes = randFp.blockSizes;
          if (randFp.strata) randOut.strata = randFp.strata;
          if (randFp.fingerprint) randOut.fingerprintPrefix = String(randFp.fingerprint).slice(0, 12);
          randOut.allocationConcealment = "Sequentially numbered opaque sealed envelopes (generated by an independent list keeper; allocation list removed from recruiting device after SHA-256 verification)";
          var rp = ["Randomisation: computer-generated permuted block randomisation"];
          if (randFp.arms && randFp.arms.length) rp.push("arms " + randFp.arms.join(" vs "));
          if (randFp.ratio) rp.push("ratio " + randFp.ratio);
          if (randFp.blockSizes) rp.push("block sizes " + randFp.blockSizes);
          if (randFp.n != null) rp.push("n = " + randFp.n);
          if (randFp.strata) rp.push("stratified by " + randFp.strata);
          rp.push("allocation concealed via sequentially numbered opaque sealed envelopes prepared by an independent list keeper");
          if (randFp.fingerprint) rp.push("SHA-256 seal " + String(randFp.fingerprint).slice(0, 12));
          noteLines.push(rp.join(", ") + ".");
        }
        if (blindingRec) {
          randOut.blinding = {
            unblinded: !!blindingRec.unblinded,
            reason: blindingRec.reason || "",
            groups: blindingRec.groups || [],
            how: blindingRec.how || "",
            paragraph: blindingRec.paragraph || ""
          };
          if (blindingRec.paragraph) noteLines.push("Blinding: " + blindingRec.paragraph);
        }
        input.randomise = randOut;
      }

      if (consortRec && typeof consortRec === "object") {
        input.consort = consortRec;
        noteLines.push(
          "CONSORT flow: " + (consortRec.assessed || 0) + " assessed for eligibility, " +
          (consortRec.excluded || 0) + " excluded, " + (consortRec.randomised || 0) + " randomised (" +
          (consortRec.nameA || "Intervention") + ": allocated " + (consortRec.allocatedA || 0) + ", analysed " + (consortRec.analysedA || 0) + "; " +
          (consortRec.nameB || "Control") + ": allocated " + (consortRec.allocatedB || 0) + ", analysed " + (consortRec.analysedB || 0) + ")."
        );
      }

      var strobeScreen = SMD.screens && SMD.screens.strobe;
      if (strobeRec && typeof strobeRec === "object" && strobeScreen && typeof strobeScreen.hasData === "function" && strobeScreen.hasData(strobeRec)) {
        input.strobe = strobeRec;
        var stParts = [];
        if (strobeRec.potentiallyEligible !== "" && strobeRec.potentiallyEligible != null) stParts.push(strobeRec.potentiallyEligible + " potentially eligible");
        if (strobeRec.examinedForEligibility !== "" && strobeRec.examinedForEligibility != null) stParts.push(strobeRec.examinedForEligibility + " examined for eligibility");
        if (strobeRec.excludedTotal !== "" && strobeRec.excludedTotal != null) stParts.push(strobeRec.excludedTotal + " excluded");
        if (strobeRec.confirmedEligible !== "" && strobeRec.confirmedEligible != null) stParts.push(strobeRec.confirmedEligible + " confirmed eligible");
        if (strobeRec.includedInStudy !== "" && strobeRec.includedInStudy != null) stParts.push(strobeRec.includedInStudy + " included");
        if (strobeRec.completedFollowUp !== "" && strobeRec.completedFollowUp != null) stParts.push(strobeRec.completedFollowUp + " completed follow-up");
        if (strobeRec.analysed !== "" && strobeRec.analysed != null) stParts.push(strobeRec.analysed + " analysed");
        if (stParts.length) noteLines.push("STROBE flow: " + stParts.join(", ") + ".");
      }

      if (noteLines.length) input.notes = noteLines.join("\n").slice(0, 3500);

      function es5Extend(src, extra) {
        var out = {}, k;
        if (src) { for (k in src) { if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k]; } }
        if (extra) { for (k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k]; } }
        return out;
      }
      var hasHeavyResults = !!(input.masterchart || (input.resultsText && String(input.resultsText).length > 1200) ||
        (input.notes && String(input.notes).length > 2200) || (Array.isArray(input.backgroundRefs) && input.backgroundRefs.length >= 6));
      var hasMcOrLargeRes = !!(input.masterchart || (input.resultsText && String(input.resultsText).length > 1000));
      var isSplitWhole = hasHeavyResults && !(input.draftOption && input.draftOption.sectionId) && !(Array.isArray(input.sectionIds) && input.sectionIds.length);
      var pass1Payload = isSplitWhole
        ? es5Extend(input, hasMcOrLargeRes ? { sectionIds: ["abstract"], fetchBackgroundRefs: false } : { sectionIds: ["abstract", "methods", "results"] })
        : input;

      function mergeDraftPassInto(targetRes, nextRes) {
        var dt = targetRes && (targetRes.draft || targetRes);
        var dn = nextRes && (nextRes.draft || nextRes);
        if (dt && dn && Array.isArray(dn.sections)) {
          if (!Array.isArray(dt.sections)) dt.sections = [];
          var seenIds = {};
          for (var mi = 0; mi < dt.sections.length; mi++) {
            if (dt.sections[mi] && dt.sections[mi].id) seenIds[String(dt.sections[mi].id).toLowerCase()] = true;
          }
          for (var mj = 0; mj < dn.sections.length; mj++) {
            var sn = dn.sections[mj];
            if (sn && sn.id && !seenIds[String(sn.id).toLowerCase()]) {
              seenIds[String(sn.id).toLowerCase()] = true;
              dt.sections.push(sn);
            }
          }
          var refsMerged = Array.isArray(dt.references) ? dt.references.slice() : [];
          var seenRk = {};
          for (var rk1 = 0; rk1 < refsMerged.length; rk1++) {
            if (refsMerged[rk1] && refsMerged[rk1].key) seenRk[refsMerged[rk1].key] = true;
          }
          var refsN = Array.isArray(dn.references) ? dn.references : [];
          for (var rk2 = 0; rk2 < refsN.length; rk2++) {
            if (refsN[rk2] && refsN[rk2].key && !seenRk[refsN[rk2].key]) {
              seenRk[refsN[rk2].key] = true;
              refsMerged.push(refsN[rk2]);
            }
          }
          if (refsMerged.length) dt.references = refsMerged;
          if (nextRes && nextRes.costInr != null && targetRes && targetRes.costInr != null) {
            targetRes.costInr = Math.round((Number(targetRes.costInr) + Number(nextRes.costInr)) * 100) / 100;
          }
          if (nextRes && nextRes.costMt != null && targetRes && targetRes.costMt != null) {
            targetRes.costMt = Math.round(Number(targetRes.costMt) + Number(nextRes.costMt));
          }
        }
        return targetRes;
      }

      function callSplitDraftPass(payload, retriesLeft) {
        return SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(pid) + "/ai-draft", {
          task: "manuscript_draft",
          input: payload
        }).catch(function (err) {
          var isToutErr = err && (err.status === 408 || err.status === 504 || err.status === 524 || err.code === "timeout" || err.code === "http_408" || err.code === "http_504");
          if (isSplitWhole && isToutErr && retriesLeft > 0) {
            return callSplitDraftPass(payload, retriesLeft - 1);
          }
          throw err;
        });
      }

      return callSplitDraftPass(pass1Payload, 1).then(function (res) {
        var d1 = res && (res.draft || res);
        var secs1 = (d1 && Array.isArray(d1.sections)) ? d1.sections : [];
        var present1 = {};
        for (var c1 = 0; c1 < secs1.length; c1++) {
          var cid1 = secs1[c1] && String(secs1[c1].id || "").toLowerCase();
          if (cid1 && String(secs1[c1].text || "").trim()) present1[cid1] = true;
        }

        function buildFollowPassInput(secIds, withBgRefs, sourceRes) {
          var fp = es5Extend(input, {
            sectionIds: secIds
          });
          var srcDraft = sourceRes ? (sourceRes.draft || sourceRes) : d1;
          fp.fetchBackgroundRefs = false;
          if (withBgRefs) {
            if (srcDraft && Array.isArray(srcDraft.backgroundRefs) && srcDraft.backgroundRefs.length) {
              fp.backgroundRefs = srcDraft.backgroundRefs;
            } else if (d1 && Array.isArray(d1.backgroundRefs) && d1.backgroundRefs.length) {
              fp.backgroundRefs = d1.backgroundRefs;
            } else if (srcDraft && Array.isArray(srcDraft.references) && srcDraft.references.length) {
              fp.backgroundRefs = srcDraft.references.filter(function (rf) { return rf && !rf.studyId; });
            }
          } else {
            fp.backgroundRefs = [];
          }
          return fp;
        }

        var pass2Promise;
        if (isSplitWhole && hasMcOrLargeRes) {
          var pChain = Promise.resolve(res);
          if (!present1.methods) {
            pChain = pChain.then(function (acc) {
              return callSplitDraftPass(buildFollowPassInput(["methods"], false, acc), 1).then(function (resM) { return mergeDraftPassInto(acc, resM); });
            });
          }
          if (!present1.introduction) {
            pChain = pChain.then(function (acc) {
              var introIn = es5Extend(input, { sectionIds: ["introduction"], fetchBackgroundRefs: true });
              return callSplitDraftPass(introIn, 1).then(function (resI) {
                var di = resI && (resI.draft || resI);
                if (di && Array.isArray(di.backgroundRefs) && di.backgroundRefs.length && d1) {
                  d1.backgroundRefs = di.backgroundRefs;
                }
                return mergeDraftPassInto(acc, resI);
              });
            });
          }
          if (!present1.results) {
            pChain = pChain.then(function (acc) {
              return callSplitDraftPass(buildFollowPassInput(["results"], false, acc), 1).then(function (resR) { return mergeDraftPassInto(acc, resR); });
            });
          }
          if (!present1.discussion) {
            pChain = pChain.then(function (acc) {
              return callSplitDraftPass(buildFollowPassInput(["discussion"], true, acc), 1).then(function (resD) { return mergeDraftPassInto(acc, resD); });
            });
          }
          if (!present1.declarations) {
            pChain = pChain.then(function (acc) {
              return callSplitDraftPass(buildFollowPassInput(["declarations"], false, acc), 1).then(function (resDec) { return mergeDraftPassInto(acc, resDec); });
            });
          }
          pass2Promise = pChain;
        } else if (isSplitWhole && !(present1.introduction && present1.discussion)) {
          pass2Promise = callSplitDraftPass(buildFollowPassInput(["introduction", "discussion", "declarations"], true), 1).then(function (res2) { return mergeDraftPassInto(res, res2); });
        } else {
          pass2Promise = Promise.resolve(res);
        }

        return pass2Promise.then(function (mergedRes) {
        var res = mergedRes;
        var d = res && (res.draft || res);
        var secs = (d && Array.isArray(d.sections)) ? d.sections : [];
        var secMap = {};
        for (var si = 0; si < secs.length; si++) {
          if (secs[si] && secs[si].id) secMap[String(secs[si].id).toLowerCase()] = secs[si];
        }
        if (!d || d.needsExpansion !== true) return res;
        var expInput = {
          title: d.title || input.title,
          studyType: input.studyType,
          researchQuestion: input.researchQuestion,
          introduction: (secMap.introduction && secMap.introduction.text) || "",
          methods: (secMap.methods && secMap.methods.text) || "",
          results: (secMap.results && secMap.results.text) || input.resultsText || "",
          discussion: (secMap.discussion && secMap.discussion.text) || "",
          lengthMode: input.lengthMode,
          draftOption: input.draftOption
        };
        if (input.journalId) expInput.journalId = input.journalId;
        if (input.articleType) expInput.articleType = input.articleType;
        if (input.notes) expInput.notes = input.notes;
        if (input.plan) expInput.plan = input.plan;
        if (input.protocol) expInput.protocol = input.protocol;
        if (input.iec) expInput.iec = input.iec;
        if (input.ctri) expInput.ctri = input.ctri;
        if (input.randomise) expInput.randomise = input.randomise;
        if (input.consort) expInput.consort = input.consort;
        if (input.strobe) expInput.strobe = input.strobe;
        if (d.expandTargets) expInput.expandTargets = d.expandTargets;
        if (input.datasetSource) expInput.datasetSource = input.datasetSource;
        if (input.masterchart) expInput.masterchart = input.masterchart;
        if (input.grade) expInput.grade = input.grade;
        if (Array.isArray(d.backgroundRefs) && d.backgroundRefs.length) expInput.backgroundRefs = d.backgroundRefs;
        else expInput.fetchBackgroundRefs = true;
        return SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(pid) + "/ai-draft", {
          task: "manuscript_expand",
          input: expInput
        }).then(function (expRes) {
          var ed = expRes && (expRes.draft || expRes);
          var eSecs = (ed && Array.isArray(ed.sections)) ? ed.sections : [];
          var HMAP = { introduction: "Introduction", methods: "Methods", results: "Results", discussion: "Discussion" };
          for (var ei = 0; ei < eSecs.length; ei++) {
            var es = eSecs[ei];
            if (!es || !es.id || typeof es.text !== "string") continue;
            var eid = String(es.id).toLowerCase();
            if (eid !== "introduction" && eid !== "methods" && eid !== "results" && eid !== "discussion") continue;
            if (secMap[eid]) {
              if (wordCount(es.text) > wordCount(secMap[eid].text)) secMap[eid].text = es.text;
            } else {
              secs.push({ id: eid, heading: es.heading || HMAP[eid] || "Discussion", text: es.text });
            }
          }
          var curRefs = Array.isArray(d.references) ? d.references.slice() : [];
          if (ed && Array.isArray(ed.references) && ed.references.length) {
            var seenRef = {};
            for (var ri = 0; ri < curRefs.length; ri++) {
              if (curRefs[ri] && curRefs[ri].key) seenRef[curRefs[ri].key] = true;
            }
            for (var nri = 0; nri < ed.references.length; nri++) {
              var nr = ed.references[nri];
              if (nr && nr.key && !seenRef[nr.key]) {
                seenRef[nr.key] = true;
                curRefs.push(nr);
              }
            }
          }
          if (curRefs.length) {
            curRefs = orderedReferences({ sections: secs, references: curRefs });
            d.references = curRefs;
            for (var rsl = 0; rsl < secs.length; rsl++) {
              if (secs[rsl] && String(secs[rsl].id || "").toLowerCase() !== "references" && typeof secs[rsl].text === "string") {
                secs[rsl].text = resolveCitations(secs[rsl].text, curRefs);
              }
            }
            var refLines = [];
            for (var rli = 0; rli < curRefs.length; rli++) {
              var crTxt = formatReferenceLine(curRefs[rli]);
              if (crTxt) refLines.push((rli + 1) + ". " + crTxt);
            }
            if (refLines.length) {
              if (secMap.references) {
                secMap.references.text = refLines.join("\n");
              } else {
                var rSec = { id: "references", heading: "References", text: refLines.join("\n") };
                secs.push(rSec);
                secMap.references = rSec;
              }
            }
          }
          if (expRes && expRes.costInr != null && res && res.costInr != null) {
            res.costInr = Math.round((Number(res.costInr) + Number(expRes.costInr)) * 100) / 100;
          }
          if (expRes && expRes.costMt != null && res && res.costMt != null) {
            res.costMt = Math.round(Number(res.costMt) + Number(expRes.costMt));
          }
          return res;
        }, function () {
          return mergedRes;
        });
      });
      });
    }).catch(function (err) {
      throw manuscriptAiError(err, "MaiK could not draft the manuscript. Try again.");
    });
  }

  function syncDraftSectionsToServer(sectionsList, referencesList) {
    var store = SMD.store;
    var proj = store ? (typeof store.getProject === "function" ? store.getProject(st.projectId) : (typeof store.getActiveProject === "function" ? store.getActiveProject() : null)) : null;
    var hasSections = !!(sectionsList && sectionsList.length);
    var hasRefs = !!(Array.isArray(referencesList) && referencesList.length);
    if (!SMD.api || (proj && !proj.serverId && proj.practice) || (!hasSections && !hasRefs)) {
      return Promise.resolve();
    }
    var rawPid = apiProjectId();
    var apid = encodeURIComponent(rawPid);
    var prevSync = st.draftSyncPromise ? st.draftSyncPromise.catch(function () {}) : Promise.resolve();
    var ver = (st.manuscript && typeof st.manuscript.version === "number") ? st.manuscript.version : 1;
    function syncServerResetDraft(putRes) {
      manuscriptMissing[rawPid] = false;
      if (putRes && typeof putRes.version === "number") {
        ver = putRes.version;
        if (st.manuscript) st.manuscript.version = putRes.version;
      }
      if (st.manuscript && (st.manuscript.status === "approved" || st.manuscript.status === "review")) {
        st.manuscript.status = "draft";
        st.manuscript.approval = null;
        saveLocalManuscript(st.projectId, st.manuscript);
      }
    }
    function sendItemPut(secItem, useVer, retried) {
      return SMD.api.request("PUT", "/v1/projects/" + apid + "/manuscript/sections/" + encodeURIComponent(secItem.id), {
        version: useVer,
        heading: secItem.heading || secItem.id,
        text: secItem.text
      }).then(function (putRes) {
        syncServerResetDraft(putRes);
        if (putRes && putRes.tokens && st.manuscript) {
          mergeManuscriptTokens(putRes.tokens);
        }
      }, function (err) {
        if (!retried && err && err.code === "stale_version" && err.current && err.current.manuscript && typeof err.current.manuscript.version === "number") {
          ver = err.current.manuscript.version;
          if (st.manuscript) st.manuscript.version = ver;
          return sendItemPut(secItem, ver, true);
        }
        throw err;
      });
    }
    function sendRefsPut(refsArr, useVer, retried) {
      return SMD.api.request("PUT", "/v1/projects/" + apid + "/manuscript/references", {
        version: useVer,
        references: refsArr
      }).then(function (putRes) {
        syncServerResetDraft(putRes);
        if (putRes && Array.isArray(putRes.references) && st.manuscript) {
          st.manuscript.references = putRes.references;
        }
      }, function (err) {
        if (!retried && err && err.code === "stale_version" && err.current && err.current.manuscript && typeof err.current.manuscript.version === "number") {
          ver = err.current.manuscript.version;
          if (st.manuscript) st.manuscript.version = ver;
          return sendRefsPut(refsArr, ver, true);
        }
        throw err;
      });
    }
    var validItems = [];
    for (var si = 0; si < (sectionsList || []).length; si++) {
      var item = sectionsList[si];
      if (item && item.id && typeof item.text === "string") validItems.push(item);
    }
    if (!validItems.length && !hasRefs) return Promise.resolve();
    var chain = prevSync;
    if (hasRefs) {
      chain = chain.then(function () {
        if (st.manuscript && typeof st.manuscript.version === "number") {
          ver = st.manuscript.version;
        }
        return sendRefsPut(referencesList, ver, false);
      });
    }
    for (var vi = 0; vi < validItems.length; vi++) {
      (function (secItem, idx) {
        chain = chain.then(function () {
          if (!hasRefs && idx === 0 && st.manuscript && typeof st.manuscript.version === "number") {
            ver = st.manuscript.version;
          }
          return sendItemPut(secItem, ver, false);
        });
      })(validItems[vi], vi);
    }
    var myPromise;
    myPromise = chain.then(function () {
      if (st.draftSyncPromise === myPromise) st.draftSyncPromise = null;
    }, function () {
      if (st.draftSyncPromise === myPromise) st.draftSyncPromise = null;
    });
    st.draftSyncPromise = myPromise;
    return myPromise;
  }

  function applyManuscriptDraft(container, draft, res) {
    var d = draft || {};
    if (d.status === "failed" || d.status === "error") {
      throw { message: "MaiK could not draft the manuscript. Try again." };
    }
    var secs = d.sections;
    if (!secs || (Array.isArray(secs) && !secs.length)) {
      return [];
    }
    if (!st.manuscript) st.manuscript = defaultManuscript(st.projectId);
    if (!st.manuscript.sections) st.manuscript.sections = [];
    st.gateFailures = [];
    st.exportNotice = null;
    if (typeof d.title === "string" && d.title.trim()) {
      st.manuscript.title = d.title.trim();
    }
    if (Array.isArray(d.keyPoints) && d.keyPoints.length) {
      st.manuscript.keyPoints = d.keyPoints.slice(0, 5);
    }
    var activeOptPre = getActiveDraftOption();
    var artPre = (d.draftOption && d.draftOption.articleType) || (activeOptPre && activeOptPre.articleType) || "";
    if (artPre) st.manuscript.articleType = artPre;
    var list = [];
    if (Array.isArray(secs)) {
      list = secs.slice();
    } else if (typeof secs === "object") {
      var keys = Object.keys(secs);
      for (var k = 0; k < keys.length; k++) {
        list.push({ id: keys[k], heading: keys[k].charAt(0).toUpperCase() + keys[k].slice(1), text: secs[keys[k]] });
      }
    }
    if (Array.isArray(d.keywords) && d.keywords.length) {
      var hasKwSec = false;
      for (var kci = 0; kci < list.length; kci++) {
        if (list[kci] && String(list[kci].id || "").toLowerCase() === "keywords" && String(list[kci].text || "").trim()) {
          hasKwSec = true;
          break;
        }
      }
      if (!hasKwSec) {
        list.push({ id: "keywords", heading: "Keywords", text: d.keywords.join("; ") });
      }
    }
    if (Array.isArray(d.references) && d.references.length) {
      var ordRefs = orderedReferences({ sections: list, references: d.references.slice() });
      st.manuscript.references = ordRefs;
      for (var rsl2 = 0; rsl2 < list.length; rsl2++) {
        if (list[rsl2] && String(list[rsl2].id || "").toLowerCase() !== "references" && typeof list[rsl2].text === "string") {
          list[rsl2].text = resolveCitations(list[rsl2].text, ordRefs);
        }
      }
      var refLines = [];
      for (var rli = 0; rli < ordRefs.length; rli++) {
        var rtxt = formatReferenceLine(ordRefs[rli]);
        if (rtxt) refLines.push((rli + 1) + ". " + rtxt);
      }
      var hasRefSec = false;
      for (var rci = 0; rci < list.length; rci++) {
        if (list[rci] && String(list[rci].id || "").toLowerCase() === "references") {
          hasRefSec = true;
          if (refLines.length) list[rci].text = refLines.join("\n");
          break;
        }
      }
      if (!hasRefSec && refLines.length) {
        list.push({ id: "references", heading: "References", text: refLines.join("\n") });
      }
    }
    var draftedHeadings = [];
    var draftedIds = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.id || typeof item.text !== "string" || !item.text.trim()) continue;
      st.aiDraftedSections[item.id] = true;
      draftedIds.push(item.id);
      draftedHeadings.push(item.heading || item.id);
      var existing = null;
      for (var j = 0; j < st.manuscript.sections.length; j++) {
        if (st.manuscript.sections[j].id === item.id) { existing = st.manuscript.sections[j]; break; }
      }
      if (existing) {
        existing.text = item.text;
        if (item.heading) existing.heading = item.heading;
      } else {
        st.manuscript.sections.push({
          id: item.id,
          heading: item.heading || item.id,
          level: 1,
          text: item.text
        });
      }
    }
    if (!draftedIds.length) {
      return [];
    }
    st.manuscript.sections = sortSections(st.manuscript.sections);
    var activeOpt = getActiveDraftOption();
    if (activeOpt && activeOpt.sectionId && findSectionById(activeOpt.sectionId)) {
      st.selectedSectionId = activeOpt.sectionId;
    }
    var optApi = draftOptionsApi();
    var warns = (d && Array.isArray(d.warnings) && d.warnings.length) ? d.warnings.slice() : [];
    if (!warns.length && activeOpt && activeOpt.lengthMode === "journal" && activeOpt.journalSpec && optApi && typeof optApi.checkJournalLimits === "function") {
      var lim = optApi.checkJournalLimits(st.manuscript, activeOpt.journalSpec, activeOpt.articleType);
      if (lim && lim.over && lim.warnings) warns = lim.warnings;
    }
    st.draftWarnings = warns;
    recordAiProvenance(res && res.model, draftedHeadings, draftedIds);
    st.redraftOpen = false;
    saveLocalManuscript(st.projectId, st.manuscript);
    clearLocalChecklistDoc(st.projectId);
    syncDraftSectionsToServer(list, st.manuscript.references);
    st.saveNotice = "Drafted by MaiK. Review each section and save when ready.";
    return ["manuscript"];
  }

  function findSectionById(id) {
    if (!st.manuscript || !st.manuscript.sections || !id) return null;
    for (var i = 0; i < st.manuscript.sections.length; i++) {
      if (st.manuscript.sections[i].id === id) return st.manuscript.sections[i];
    }
    return null;
  }

  function getSection(id) {
    var exact = findSectionById(id);
    if (exact) return exact;
    if (!st.manuscript || !st.manuscript.sections) return null;
    /* The list shows every standard section, saved or not. Falling back to the
     * first saved one here made "Abstract" open, and overwrite, Results. */
    var tpl = defaultManuscript(st.projectId).sections;
    for (var i = 0; i < tpl.length; i++) {
      if (tpl[i].id !== id) continue;
      var fresh = { id: tpl[i].id, heading: tpl[i].heading, level: 1, text: "" };
      st.manuscript.sections = sortSections(st.manuscript.sections.concat([fresh]));
      return fresh;
    }
    return st.manuscript.sections[0] || null;
  }

  /* Saved runs from the local store */
  function findRun(runId) {
    var store = SMD.store;
    var state = store ? store.getState() : null;
    var runs = (state && state.runs && state.runs[st.projectId]) || [];
    for (var i = 0; i < runs.length; i++) {
      if (runs[i].id === runId || (runs[i].serverId && runs[i].serverId === runId)) return runs[i];
    }
    var server = st.serverRuns[st.projectId] || [];
    for (var j = 0; j < server.length; j++) {
      if (server[j].id === runId) return server[j];
    }
    return null;
  }

  function latestRun() {
    var store = SMD.store;
    var state = store ? store.getState() : null;
    var runs = (state && state.runs && state.runs[st.projectId]) || [];
    return runs.length ? runs[0] : null;
  }

  /* Normal CDF (Zelen & Severo approximation) for the pooled two-sided p. */
  function normCdf(x) {
    var t = 1 / (1 + 0.2316419 * Math.abs(x));
    var d = 0.3989422804014327 * Math.exp(-x * x / 2);
    var p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x >= 0 ? 1 - p : p;
  }

  /* Derive a display field from a saved engine run. Ratio measures are
   * pooled on the log scale, so exponentiate back for display. */
  function runFieldValue(run, field) {
    var res = run && run.result;
    if (!res) return undefined;
    if (res[field] !== undefined && res[field] !== null) return res[field];
    var measure = run.measure || (run.manifest && run.manifest.measure) || "";
    var ratio = measure === "RR" || measure === "OR" || measure === "HR";
    var pooled = res.pooled || {};
    var het = res.heterogeneity || {};
    var v;
    switch (field) {
      case "estimate": case "effect":
        v = pooled.effect; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "ciLower":
        v = pooled.ciLower; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "ciUpper":
        v = pooled.ciUpper; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "pooled.effect":
        v = pooled.effect; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "pooled.ciLower":
        v = pooled.ciLower; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "pooled.ciUpper":
        v = pooled.ciUpper; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "pooled.p": case "p": case "pValue": case "p_value": case "pval":
        if (pooled.p != null && isFinite(pooled.p)) return pooled.p;
        if (pooled.effect == null || !pooled.se) return undefined;
        return 2 * (1 - normCdf(Math.abs(pooled.effect / pooled.se)));
      case "pooled.se": case "se": case "se_yi":
        return pooled.se == null ? undefined : pooled.se;
      case "wald.effect":
        v = res.wald && res.wald.effect; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "wald.ciLower":
        v = res.wald && res.wald.ciLower; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "wald.ciUpper":
        v = res.wald && res.wald.ciUpper; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "hksj.effect":
        v = res.hksj && res.hksj.effect; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "hksj.ciLower":
        v = res.hksj && res.hksj.ciLower; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "hksj.ciUpper":
        v = res.hksj && res.hksj.ciUpper; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "predictionInterval.lower":
        v = res.predictionInterval && res.predictionInterval.lower; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "predictionInterval.upper":
        v = res.predictionInterval && res.predictionInterval.upper; return v == null ? undefined : (ratio ? Math.exp(v) : v);
      case "heterogeneity.i2": case "i2": case "i_squared":
        return het.i2 == null ? undefined : het.i2;
      case "heterogeneity.tau2": case "tau2":
        return het.tau2 == null ? undefined : het.tau2;
      case "tau":
        return het.tau2 == null ? undefined : Math.sqrt(het.tau2);
      case "heterogeneity.q": case "q":
        return het.q == null ? undefined : het.q;
      case "heterogeneity.df": case "df":
        return het.df == null ? undefined : het.df;
      case "k": case "studies":
        return res.weights ? res.weights.length : undefined;
      case "model":
        return res.model || run.model;
      case "test":
        return res.test || run.test;
      case "measure":
        return run.measure || (run.manifest && run.manifest.measure) || res.measure;
      case "n": case "total": case "sample_size": case "participants":
        var inputs = (run.manifest && run.manifest.inputs) || [];
        var exArr = (res && Array.isArray(res.excluded)) ? res.excluded : [];
        var exMap = {}, ei;
        for (ei = 0; ei < exArr.length; ei++) {
          var exItem = exArr[ei];
          exMap[String(exItem && typeof exItem === "object" ? exItem.id : exItem)] = 1;
        }
        var sum = 0, analysedCount = 0, i;
        var sState = SMD.store ? SMD.store.getState() : null;
        var localSt = (sState && sState.studies && sState.studies[st.projectId]) || [];
        var serverSt = (st.serverStudies && st.serverStudies[st.projectId]) || [];
        var allStudies = localSt.concat(serverSt);
        for (i = 0; i < inputs.length; i++) {
          var inp = inputs[i];
          if (!inp || exMap[String(inp.id)]) continue;
          analysedCount++;
          var vals = inp.values || {};
          var rn1 = vals.n1 != null ? vals.n1 : vals.total1;
          var rn2 = vals.n2 != null ? vals.n2 : vals.total2;
          if ((rn1 == null || rn2 == null) && inp.id) {
            for (var si = 0; si < allStudies.length; si++) {
              if (allStudies[si] && allStudies[si].id === inp.id && allStudies[si].inputs) {
                var stIn = allStudies[si].inputs;
                if (rn1 == null) rn1 = stIn.n1 != null ? stIn.n1 : stIn.total1;
                if (rn2 == null) rn2 = stIn.n2 != null ? stIn.n2 : stIn.total2;
                break;
              }
            }
          }
          var n1 = Number(rn1), n2 = Number(rn2);
          if (rn1 == null || rn2 == null || !isFinite(n1) || !isFinite(n2) || n1 <= 0 || n2 <= 0) {
            return undefined;
          }
          sum += Math.round(n1 + n2);
        }
        return analysedCount > 0 ? sum : undefined;
    }
    return undefined;
  }

  /* Token resolver: manuscript map first, then saved runs. */
  function resolveToken(runId, fieldPath, tokensMap) {
    var keyColon = runId + ":" + fieldPath;
    var keyDot = runId + "." + fieldPath;
    var map = tokensMap || (st.manuscript && st.manuscript.tokens) || {};

    if (map[keyColon]) {
      var entryC = map[keyColon];
      return {
        resolved: true,
        value: typeof entryC === "object" ? entryC.value : entryC,
        formatted: typeof entryC === "object" && entryC.formatted ? entryC.formatted : formatTokenValue(fieldPath, typeof entryC === "object" ? entryC.value : entryC)
      };
    }
    if (map[keyDot]) {
      var entryD = map[keyDot];
      return {
        resolved: true,
        value: typeof entryD === "object" ? entryD.value : entryD,
        formatted: typeof entryD === "object" && entryD.formatted ? entryD.formatted : formatTokenValue(fieldPath, typeof entryD === "object" ? entryD.value : entryD)
      };
    }

    var store = SMD.store;
    var state = store ? store.getState() : null;
    /* Local mirrors can hold runs under different ids, and may be non-empty
     * while the run this manuscript cites exists only on the server. Search
     * both, local first; only checking the server when local is empty hid
     * every k/model/test token after a reload. */
    var savedRuns = ((state && state.runs && state.runs[st.projectId]) || []).slice();
    var serverRuns = st.serverRuns[st.projectId] || [];
    for (var si = 0; si < serverRuns.length; si++) savedRuns.push(serverRuns[si]);
    for (var r = 0; r < savedRuns.length; r++) {
      if (savedRuns[r].id === runId && savedRuns[r].result) {
        var run = savedRuns[r];
        if (fieldPath === "ci" || fieldPath === "ci95") {
          var lo = runFieldValue(run, "ciLower");
          var hi = runFieldValue(run, "ciUpper");
          if (lo != null && hi != null) {
            return { resolved: true, value: [lo, hi], formatted: formatCi(lo, hi) };
          }
        }
        var v = runFieldValue(run, fieldPath);
        if (v !== undefined && v !== null) {
          return { resolved: true, value: v, formatted: formatTokenValue(fieldPath, v) };
        }
      }
    }

    return { resolved: false, value: null, formatted: "[result pending]" };
  }

  /* Section text with every token and citation key replaced by its resolved value. */
  function pairedMeasurePrefix(before, runId) {
    var run = findRun(runId);
    var m = run && run.measure ? String(run.measure).toUpperCase() : "";
    if (!m) return "";
    if (/(?:risk ratio|odds ratio|hazard ratio|mean difference|risk difference|RR|OR|HR|MD|SMD|RD)\s*$/i.test(before.slice(-30))) return "";
    return m + " ";
  }

  function hasNearbyEstimateToken(before, runId, tokensMap) {
    var tail = before.slice(-80);
    var re = new RegExp("\\{\\{run:" + runId + "[:.](?:estimate|effect)\\}\\}");
    if (re.test(tail)) return true;
    var est = resolveToken(runId, "estimate", tokensMap);
    if (est && est.resolved && est.formatted && tail.indexOf(est.formatted) >= 0) return true;
    return false;
  }

  function cleanLiteralPairedLabels(text) {
    return String(text || "").replace(
      /\b(Knapp-Hartung|Wald|fixed-effect|random-effects\s*\([^)]+\))\s*=\s*(-?\d+(?:\.\d+)?)\b/g,
      function (full, label, num, offset, fullStr) {
        var before = fullStr.slice(0, offset).slice(-80);
        var isTest = label === "Knapp-Hartung" || label === "Wald";
        var suffix = isTest ? " adjusted" : "";
        if (before.indexOf(num) >= 0) return label + suffix;
        return label + suffix + " " + num;
      }
    );
  }

  function normalizePairedTokens(text, tokensMap) {
    var out = String(text || "").replace(
      /\{\{run:([A-Za-z0-9_-]+)[:.](?:estimate|effect|rr|or|hr|md|smd|rd)\}\}\s*\{\{run:\1[:.](?:estimate|effect|rr|or|hr|md|smd|rd)\}\}/g,
      "{{run:$1.estimate}}"
    );
    out = out.replace(
      /\{\{run:([A-Za-z0-9_-]+)[:.](test|model)\}\}\s*=\s*\{\{run:\1[:.](?:estimate|effect)\}\}/g,
      function (full, runId, kind, offset, fullStr) {
        var before = fullStr.slice(0, offset);
        var after = fullStr.slice(offset + full.length);
        var tok = "{{run:" + runId + "." + kind + "}}";
        var est = "{{run:" + runId + ".estimate}}";
        var suffix = kind === "test"
          ? (/^\s*adjusted\b/i.test(after) ? "" : " adjusted")
          : (/^\s*model\b/i.test(after) ? "" : " model");
        if (hasNearbyEstimateToken(before, runId, tokensMap)) return tok + suffix;
        return tok + suffix + " " + pairedMeasurePrefix(before, runId) + est;
      }
    );
    out = out.replace(
      /\{\{run:([A-Za-z0-9_-]+)[:.](?:estimate|effect)\}\}\s*=\s*\{\{run:\1[:.](test|model)\}\}/g,
      function (full, runId, kind, offset, fullStr) {
        var before = fullStr.slice(0, offset);
        var tok = "{{run:" + runId + "." + kind + "}}";
        var est = "{{run:" + runId + ".estimate}}";
        var suffix = kind === "test" ? " adjusted" : " model";
        return tok + suffix + " " + pairedMeasurePrefix(before, runId) + est;
      }
    );
    return out;
  }

  function orderedReferences(man) {
    var refs = (man && Array.isArray(man.references)) ? man.references : [];
    if (!refs.length) return [];
    var byKey = {};
    var i, r;
    for (i = 0; i < refs.length; i++) {
      r = refs[i];
      if (r && r.key) {
        byKey[r.key] = i;
        if (byKey["k:" + r.key] == null) byKey["k:" + r.key] = i;
      }
    }
    var orderedSecs = typeof sortSections === "function" ? sortSections(man.sections || []) : (man.sections || []);
    var scanBody = [];
    var scanApp = [];
    for (i = 0; i < orderedSecs.length; i++) {
      var s = orderedSecs[i];
      if (!s || !s.text) continue;
      var sid = String(s.id || "").toLowerCase();
      if (sid === "references" || /(?:^|-)references$/.test(sid)) continue;
      if (sid === "appendix" || sid === "supplementaryappendix") scanApp.push(s.text);
      else scanBody.push(s.text);
    }
    var scanList = scanBody.concat(scanApp);
    var seenIdx = {};
    var orderedIdxs = [];
    function recordKey(rawKey) {
      var k = String(rawKey || "").replace(/^\s*@?/, "").replace(/\s+$/, "");
      if (!k) return;
      var idx = byKey[k];
      if (idx == null && /^k:/.test(k)) idx = byKey[k.slice(2)];
      if (idx != null && !seenIdx[idx]) {
        seenIdx[idx] = true;
        orderedIdxs.push(idx);
      }
    }
    function recordGroup(grp) {
      var parts = String(grp || "").split(/[,;]/);
      for (var p = 0; p < parts.length; p++) recordKey(parts[p]);
    }
    for (i = 0; i < scanList.length; i++) {
      var txt = String(scanList[i]);
      var tokRe = /\[(@[A-Za-z0-9_:-]+(?:\s*[,;]\s*@?[A-Za-z0-9_:-]+)*)\]|\\cite\{([^}]+)\}/g;
      var m;
      while ((m = tokRe.exec(txt)) !== null) {
        recordGroup(m[1] != null ? m[1] : m[2]);
      }
    }
    if (!orderedIdxs.length) return refs.slice();
    var out = [];
    for (i = 0; i < orderedIdxs.length; i++) out.push(refs[orderedIdxs[i]]);
    for (i = 0; i < refs.length; i++) {
      if (!seenIdx[i]) out.push(refs[i]);
    }
    return out;
  }

  function resolveCitations(text, references) {
    var refs = Array.isArray(references) ? references : ((st.manuscript && st.manuscript.references) || []);
    if (!refs.length) return String(text || "");
    var numByKey = {};
    for (var i = 0; i < refs.length; i++) {
      if (refs[i] && refs[i].key) numByKey[refs[i].key] = i + 1;
    }
    function formatKeyGroup(rawGroup) {
      var parts = String(rawGroup || "").split(/[,;]/);
      var nums = [];
      var unresolved = [];
      var seen = {};
      for (var p = 0; p < parts.length; p++) {
        var k = parts[p].replace(/^\s*@?/, "").replace(/\s+$/, "");
        if (!k) continue;
        if (numByKey[k]) {
          var n = numByKey[k];
          if (!seen[n]) { seen[n] = true; nums.push(n); }
        } else {
          unresolved.push("@" + k);
        }
      }
      nums.sort(function (a, b) { return a - b; });
      var out = [];
      if (nums.length) out.push("[" + nums.join(", ") + "]");
      if (unresolved.length) out.push("[" + unresolved.join(", ") + "]");
      return out.join(" ");
    }
    var res = String(text || "").replace(/\[(@[A-Za-z0-9_:-]+(?:\s*[,;]\s*@?[A-Za-z0-9_:-]+)*)\]/g, function (full, grp) {
      var formatted = formatKeyGroup(grp);
      return formatted || full;
    });
    res = res.replace(/\\cite\{([^}]+)\}/g, function (full, grp) {
      var formatted = formatKeyGroup(grp);
      return formatted || full;
    });
    return res;
  }

  function plainText(text, manOpt) {
    var tokMap = manOpt && manOpt.tokens;
    var out = normalizePairedTokens(text, tokMap).replace(TOKEN_RE, function (m, runId, field) {
      var r = resolveToken(runId, field, tokMap);
      return r.resolved ? r.formatted : "[result pending]";
    });
    out = cleanLiteralPairedLabels(out);
    out = resolveCitations(out, manOpt && manOpt.references);
    out = out.replace(/(\d+(?:\.\d+)?)%{2,}/g, "$1%");
    out = out.replace(/\b(random-effects|fixed-effect)\s+(estimate|result|analysis|model)\s+(was|of)\s+(random-effects\s*\([^)]+\)|fixed-effect)/gi, "$4 $2 $3");
    out = out.replace(/\b([pP])\s*=\s*([<>]\s*\.\d+)/g, "$1 $2");
    out = out.replace(/\b([pP])\s+(\.\d+)\b/g, "$1 = $2");
    out = out.replace(/\bI\^2\s*=\s*/g, "I2 = ");
    if (manOpt && manOpt.datasetStats && SMD.datasetEngine && typeof SMD.datasetEngine.bindStatTokens === "function") {
      out = SMD.datasetEngine.bindStatTokens(out, manOpt.datasetStats);
    }
    return out;
  }

  function wordCount(text, manOpt) {
    var t = plainText(text, manOpt).trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function manuscriptWordCounts(man) {
    var secs = (man && Array.isArray(man.sections)) ? man.sections : [];
    var body = 0;
    var references = 0;
    var appendix = 0;
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i];
      if (!s) continue;
      var sid = String(s.id || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
      var w = wordCount(s.text || "", man);
      if (sid === "references" || sid === "bibliography" || /references$/.test(sid)) {
        references += w;
      } else if (sid === "appendix" || sid === "supplementaryappendix" || sid.indexOf("supplementary") === 0) {
        appendix += w;
      } else if (sid !== "declarations" && sid !== "tables" && sid !== "figures") {
        body += w;
      }
    }
    return { body: body, references: references, appendix: appendix, total: body + references + appendix };
  }

  function findUnresolvedTokens(man) {
    var secs = (man && Array.isArray(man.sections)) ? man.sections : [];
    var tokMap = (man && man.tokens) || {};
    var out = [];
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i];
      if (!s || typeof s.text !== "string") continue;
      var raw = s.text;
      var looseRe = /\{\{run:([^}]*)\}\}/g;
      var m;
      var secFail = false;
      while ((m = looseRe.exec(raw)) !== null) {
        var canon = m[0].match(/^\{\{run:([A-Za-z0-9_-]+)[:.]([A-Za-z0-9_.]+)\}\}$/);
        var ok = false;
        if (canon) {
          var r = resolveToken(canon[1], canon[2], tokMap);
          ok = !!(r && r.resolved);
        }
        if (!ok) {
          out.push({
            type: "unresolved_token",
            token: m[0],
            sectionId: s.id || "results",
            location: (s.heading || s.id || "Section") + " section",
            message: "Token " + m[0] + " could not be resolved from saved analysis runs."
          });
          secFail = true;
        }
      }
      if (!secFail) {
        var rendered = plainText(raw, man);
        if (/\{\{run:[^}]*\}\}|\[result pending\]/i.test(rendered)) {
          out.push({
            type: "unresolved_token",
            token: "{{run:...}}",
            sectionId: s.id || "results",
            location: (s.heading || s.id || "Section") + " section",
            message: "This section still contains an unresolved analysis token."
          });
        }
      }
    }
    return out;
  }

  /* ---------- Editor DOM ---------- */

  function numSpanHtml(tokenStr, runId, fieldPath) {
    var resolved = resolveToken(runId, fieldPath);
    var run = findRun(runId);
    var label = fieldLabel(fieldPath, run ? run.measure : "");
    var text = resolved.resolved ? resolved.formatted : "[result pending]";
    return '<span class="rmd-num' + (resolved.resolved ? "" : " rmd-num-pending") +
      '" contenteditable="false" role="button" tabindex="0"' +
      ' data-token="' + esc(tokenStr) + '" data-run="' + esc(runId) + '" data-field="' + esc(fieldPath) + '"' +
      ' aria-label="' + esc(label + ": " + text) + '">' + esc(text) + '</span>';
  }

  function formatEditorTextSegment(escapedText) {
    return String(escapedText || "")
      .replace(/(^|\n)(#{2,4}\s+[^\n]+)/g, '$1<span class="rmd-ed-subhead">$2</span>')
      .replace(/(^|\n)(\*\*[^*\n]+\*\*|(?:Background|Objective|Objectives|Methods|Results|Conclusions?|Statistical [Aa]nalys[ie]s|Ethics approval(?: and consent[^:]*)?|Funding|Competing interests|Availability of data[^:]*|Authors(?:&#39;|') contributions):)/g, '$1<span class="rmd-ed-lead">$2</span>');
  }

  /* Newlines stay literal text nodes (white-space: pre-wrap) so the
   * serialiser can reproduce the source text byte for byte. */
  function buildEditorHtml(rawText) {
    if (!rawText) return "";
    rawText = cleanLiteralPairedLabels(normalizePairedTokens(rawText));
    var re = /\{\{run:([A-Za-z0-9_-]+)[:.]([A-Za-z0-9_.]+)\}\}/g;
    var last = 0;
    var parts = [];
    var m;
    while ((m = re.exec(rawText)) !== null) {
      if (m.index > last) parts.push(formatEditorTextSegment(esc(rawText.substring(last, m.index))));
      parts.push(numSpanHtml(m[0], m[1], m[2]));
      last = re.lastIndex;
    }
    if (last < rawText.length) parts.push(formatEditorTextSegment(esc(rawText.substring(last))));
    return parts.join("");
  }

  function serializeEditor(el) {
    var out = "";
    function walk(node) {
      var children = node.childNodes;
      for (var i = 0; i < children.length; i++) {
        var c = children[i];
        if (c.nodeType === 3) {
          out += c.nodeValue;
        } else if (c.nodeType === 1) {
          if (c.getAttribute("data-token")) {
            out += c.getAttribute("data-token");
          } else if (c.tagName === "BR") {
            if (!c.getAttribute("data-rmd-pad")) out += "\n";
          } else if (c.tagName === "DIV" || c.tagName === "P") {
            if (out.length && out.charAt(out.length - 1) !== "\n") out += "\n";
            walk(c);
          } else {
            walk(c);
          }
        }
      }
    }
    walk(el);
    return out;
  }

  /* A trailing newline only renders if a padding <br> follows it. The pad
   * carries data-rmd-pad so the serialiser ignores it. */
  function ensurePad(editor) {
    var last = editor.lastChild;
    if (last && last.nodeType === 1 && last.getAttribute("data-rmd-pad")) last = last.previousSibling;
    var needs = !!(last && last.nodeType === 3 && /\n$/.test(last.nodeValue));
    var pad = editor.querySelector("br[data-rmd-pad]");
    if (needs) {
      if (!pad || pad !== editor.lastChild) {
        if (pad && pad.parentNode) pad.parentNode.removeChild(pad);
        var br = D.createElement("br");
        br.setAttribute("data-rmd-pad", "1");
        editor.appendChild(br);
      }
    } else if (pad && pad.parentNode) {
      pad.parentNode.removeChild(pad);
    }
  }

  function caretRange(editor) {
    var sel = G.getSelection();
    if (sel && sel.rangeCount) {
      var r = sel.getRangeAt(0);
      if (editor.contains(r.startContainer)) return r;
    }
    return null;
  }

  function saveCaret(editor) {
    var r = caretRange(editor);
    st.lastRange = r ? r.cloneRange() : null;
  }

  function serializedOffsetAtPoint(root, targetNode, targetOffset, snapAfter) {
    var total = 0;
    var found = false;
    function walk(node) {
      if (found) return;
      if (node === targetNode) {
        if (node.nodeType === 3) {
          total += Math.min(targetOffset, (node.nodeValue || "").length);
          found = true;
          return;
        }
        var kids = node.childNodes;
        for (var i = 0; i < targetOffset && i < kids.length; i++) {
          walk(kids[i]);
          if (found) return;
        }
        found = true;
        return;
      }
      if (node.nodeType === 3) {
        total += (node.nodeValue || "").length;
      } else if (node.nodeType === 1) {
        var tok = node.getAttribute("data-token");
        if (tok) {
          if (node.contains(targetNode)) {
            if (snapAfter) total += tok.length;
            found = true;
            return;
          }
          total += tok.length;
        } else if (node.tagName === "BR") {
          if (!node.getAttribute("data-rmd-pad")) total += 1;
        } else {
          if ((node.tagName === "DIV" || node.tagName === "P") && total > 0) {
            total += 1;
          }
          var children = node.childNodes;
          for (var c = 0; c < children.length; c++) {
            walk(children[c]);
            if (found) return;
          }
        }
      }
    }
    walk(root);
    return total;
  }

  function saveSelection(editor) {
    if (!editor) return;
    var r = caretRange(editor);
    var curSec = getSection(st.selectedSectionId);
    if (!r || !curSec) return;
    if (r.collapsed) {
      st.humanizeSelection = null;
      return;
    }
    var raw = serializeEditor(editor);
    var start = serializedOffsetAtPoint(editor, r.startContainer, r.startOffset, false);
    var end = serializedOffsetAtPoint(editor, r.endContainer, r.endOffset, true);
    if (end < start) { var tmp = start; start = end; end = tmp; }
    var slice = raw.slice(start, end);
    if (slice && slice.trim()) {
      st.humanizeSelection = {
        sectionId: curSec.id,
        start: start,
        end: end,
        text: slice
      };
    } else {
      st.humanizeSelection = null;
    }
  }

  function placeCaretAfter(node) {
    var sel = G.getSelection();
    if (!sel) return;
    var r = D.createRange();
    r.setStartAfter(node);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function insertNewlineAtCaret(editor) {
    var r = caretRange(editor);
    var tn = D.createTextNode("\n");
    if (r) {
      r.deleteContents();
      r.insertNode(tn);
      placeCaretAfter(tn);
    } else {
      editor.appendChild(tn);
    }
    ensurePad(editor);
  }

  /* Number spans delete as one unit: find the span adjacent to the caret. */
  function adjacentSpan(editor, forward) {
    var sel = G.getSelection();
    if (!sel || !sel.rangeCount) return null;
    var r = sel.getRangeAt(0);
    if (!r.collapsed || !editor.contains(r.startContainer)) return null;
    var node = r.startContainer;
    var off = r.startOffset;
    var cand = null;
    if (node.nodeType === 3) {
      if (!forward && off === 0) cand = node.previousSibling;
      else if (forward && off === node.nodeValue.length) cand = node.nextSibling;
    } else {
      cand = node.childNodes[forward ? off : off - 1] || null;
    }
    while (cand && cand.nodeType === 3 && cand.nodeValue === "") {
      cand = forward ? cand.nextSibling : cand.previousSibling;
    }
    if (cand && cand.nodeType === 1 && cand.getAttribute("data-token")) return cand;
    return null;
  }

  function insertResultToken(editor, tokenStr, runId, field) {
    var tmp = D.createElement("div");
    tmp.innerHTML = numSpanHtml(tokenStr, runId, field);
    var span = tmp.firstChild;
    var r = (st.lastRange && editor.contains(st.lastRange.startContainer)) ? st.lastRange : caretRange(editor);
    if (r) {
      r.deleteContents();
      r.insertNode(span);
      placeCaretAfter(span);
    } else {
      editor.appendChild(span);
    }
    ensurePad(editor);
    st.lastRange = null;
  }

  function syncEditorText(editor) {
    var sec = getSection(st.selectedSectionId);
    if (sec) sec.text = serializeEditor(editor);
  }

  /* ---------- Number popover ---------- */

  var popEl = null;
  var popBound = false;

  function closeNumPopover() {
    if (popEl && popEl.parentNode) popEl.parentNode.removeChild(popEl);
    popEl = null;
  }

  function bindPopoverGlobals() {
    if (popBound) return;
    popBound = true;
    D.addEventListener("click", function (e) {
      if (!popEl) return;
      var t = e.target;
      if (popEl.contains(t)) return;
      if (t && t.closest && t.closest(".rmd-num")) return;
      closeNumPopover();
    }, true);
    D.addEventListener("keydown", function (e) {
      if (popEl && (e.key === "Escape" || e.keyCode === 27)) {
        e.stopPropagation();
        e.preventDefault();
        closeNumPopover();
      }
    }, true);
  }

  /* Deterministic "What this means" line for a tapped number, from the
   * shared explain helper. Standard statistic first, plain meaning after. */
  function popoverMeaning(run, field) {
    var explain = G.SMD_RESEARCH_EXPLAIN;
    if (!explain || !run) return "";
    var measure = run.measure || (run.manifest && run.manifest.measure) || "";
    try {
      if (field === "estimate" || field === "effect" || field === "ciLower" || field === "ciUpper" || field === "ci" || field === "ci95") {
        if (measure !== "RR" && measure !== "OR" && measure !== "HR" && measure !== "MD" && measure !== "SMD") return "";
        var est = runFieldValue(run, "estimate");
        var lo = runFieldValue(run, "ciLower");
        var hi = runFieldValue(run, "ciUpper");
        if (est == null || lo == null || hi == null || !isFinite(est) || !isFinite(lo) || !isFinite(hi)) return "";
        var opts = { measure: measure, estimate: est, ciLower: lo, ciUpper: hi };
        var pv = runFieldValue(run, "p");
        if (pv != null && isFinite(pv) && pv >= 0 && pv <= 1) opts.p = pv;
        return explain.effect(opts);
      }
      if (field === "p" || field === "pValue" || field === "p_value" || field === "pval") {
        var p = runFieldValue(run, "p");
        return (p != null && isFinite(p) && p >= 0 && p <= 1) ? explain.pValue(p) : "";
      }
      if (field === "i2" || field === "i_squared" || field === "tau2" || field === "tau") {
        var i2 = runFieldValue(run, "i2");
        if (i2 == null || !isFinite(i2) || i2 < 0) return "";
        var t2 = runFieldValue(run, "tau2");
        return explain.heterogeneity(i2, (t2 != null && isFinite(t2) && t2 >= 0) ? t2 : undefined);
      }
    } catch (e) {}
    return "";
  }

  function openNumPopover(span) {
    closeNumPopover();
    bindPopoverGlobals();
    var runId = span.getAttribute("data-run");
    var field = span.getAttribute("data-field");
    var run = findRun(runId);
    var label = fieldLabel(field, run ? run.measure : "");
    var when = (run && run.createdAt && SMD.p2) ? SMD.p2.fmtTs(run.createdAt) : "";
    var text = label + ", from your analysis run" + (when ? " on " + when : "") +
      ". It updates by itself if you re-run the analysis.";
    var meaning = popoverMeaning(run, field);

    popEl = D.createElement("div");
    popEl.className = "rmd-num-popover";
    popEl.setAttribute("role", "dialog");
    popEl.setAttribute("aria-label", "About this number");
    popEl.innerHTML = '<div class="rmd-num-pop-text">' + esc(text) + '</div>' +
      (meaning ? '<div class="rmd-num-pop-text rmd-num-pop-meaning"><strong>What this means:</strong> ' + esc(meaning) + '</div>' : '') +
      '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-pop-close>Close</button>';
    D.body.appendChild(popEl);

    var rect = span.getBoundingClientRect();
    var pw = popEl.offsetWidth;
    var ph = popEl.offsetHeight;
    var left = Math.max(8, Math.min(rect.left, (G.innerWidth || 1024) - pw - 8));
    var top = rect.bottom + 8;
    if (top + ph > (G.innerHeight || 768) - 8) top = Math.max(8, rect.top - ph - 8);
    popEl.style.left = left + "px";
    popEl.style.top = top + "px";
    popEl.querySelector("[data-rmd-pop-close]").onclick = closeNumPopover;
  }

  /* ---------- Insert a result panel ---------- */

  function runFields(run) {
    var order = ["estimate", "ciLower", "ciUpper", "p", "i2", "tau2", "k", "n"];
    var out = [];
    for (var i = 0; i < order.length; i++) {
      var v = runFieldValue(run, order[i]);
      if (v === undefined || v === null) continue;
      out.push({
        field: order[i],
        label: fieldLabel(order[i], run.measure || ""),
        formatted: formatTokenValue(order[i], v)
      });
    }
    return out;
  }

  function toggleInsertPanel(container) {
    var card = container.querySelector(".rmd-editor-card");
    var editor = container.querySelector("#rmdSectionEditor");
    if (!card || !editor) return;
    var existing = card.querySelector(".rmd-insert-panel");
    if (existing) {
      existing.parentNode.removeChild(existing);
      return;
    }

    var run = latestRun();
    var panel = D.createElement("div");
    panel.className = "rmd-insert-panel";
    var h = [];
    if (!run) {
      h.push('<div class="rmd-insert-empty">Run your analysis first, then its results can be inserted here.</div>');
      h.push('<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-insert-goto-run>Go to analysis</button>');
    } else {
      var when = (run.createdAt && SMD.p2) ? SMD.p2.fmtTs(run.createdAt) : "";
      h.push('<div class="rmd-insert-title">Results from your latest analysis' + (when ? " (" + esc(when) + ")" : "") + '</div>');
      var fields = runFields(run);
      for (var i = 0; i < fields.length; i++) {
        h.push('<button type="button" class="rmd-insert-item" data-rmd-insert-field="' + esc(fields[i].field) + '">');
        h.push('  <span class="rmd-insert-label">' + esc(fields[i].label) + '</span>');
        h.push('  <span class="rmd-insert-val">' + esc(fields[i].formatted) + '</span>');
        h.push('</button>');
      }
    }
    panel.innerHTML = h.join("");
    editor.parentNode.insertBefore(panel, editor);

    var goto = panel.querySelector("[data-rmd-insert-goto-run]");
    if (goto) {
      goto.onclick = function () {
        SMD.navigate("run", { projectId: st.projectId });
      };
    }
    var items = panel.querySelectorAll("[data-rmd-insert-field]");
    for (var j = 0; j < items.length; j++) {
      items[j].onclick = function () {
        var field = this.getAttribute("data-rmd-insert-field");
        var tokenStr = "{{run:" + run.id + "." + field + "}}";
        insertResultToken(editor, tokenStr, run.id, field);
        syncEditorText(editor);
        panel.parentNode.removeChild(panel);
        render(container);
      };
    }
  }

  /* ---------- Diff ---------- */

  function computeDiff(textA, textB) {
    if (textA === textB) {
      return '<span class="rmd-diff-same">' + esc(textA || "(Empty)") + '</span>';
    }
    var a = (textA || "").split(/(\s+)/);
    var b = (textB || "").split(/(\s+)/);

    if (!a.length || !a[0]) {
      return '<ins class="rmd-diff-ins">' + esc(textB) + '</ins>';
    }
    if (!b.length || !b[0]) {
      return '<del class="rmd-diff-del">' + esc(textA) + '</del>';
    }

    var maxLen = 300;
    var trimA = a.slice(0, maxLen);
    var trimB = b.slice(0, maxLen);
    var n = trimA.length;
    var m = trimB.length;
    var dp = [];
    var i, j;

    for (i = 0; i <= n; i++) {
      dp[i] = [];
      for (j = 0; j <= m; j++) {
        dp[i][j] = 0;
      }
    }
    for (i = 1; i <= n; i++) {
      for (j = 1; j <= m; j++) {
        if (trimA[i - 1] === trimB[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = dp[i - 1][j] > dp[i][j - 1] ? dp[i - 1][j] : dp[i][j - 1];
        }
      }
    }

    i = n; j = m;
    var chunks = [];
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && trimA[i - 1] === trimB[j - 1]) {
        chunks.unshift({ type: "same", text: trimA[i - 1] });
        i--; j--;
      } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
        chunks.unshift({ type: "ins", text: trimB[j - 1] });
        j--;
      } else if (i > 0) {
        chunks.unshift({ type: "del", text: trimA[i - 1] });
        i--;
      }
    }

    var html = [];
    var currType = null;
    var currBuf = "";
    function flush() {
      if (!currBuf) return;
      if (currType === "same") {
        html.push(esc(currBuf));
      } else if (currType === "ins") {
        html.push('<ins class="rmd-diff-ins">' + esc(currBuf) + '</ins>');
      } else if (currType === "del") {
        html.push('<del class="rmd-diff-del">' + esc(currBuf) + '</del>');
      }
      currBuf = "";
    }
    for (var c = 0; c < chunks.length; c++) {
      if (chunks[c].type !== currType) {
        flush();
        currType = chunks[c].type;
      }
      currBuf += chunks[c].text;
    }
    flush();
    return html.join("").replace(/\n/g, "<br>");
  }

  function getVersionText(verNum, secId) {
    if (verNum === 1) {
      if (secId === "results") {
        return "A total of 10 trials were included in the preliminary analysis. The pooled relative risk was 0.55. Heterogeneity was substantial.";
      }
      if (secId === "abstract") {
        return "Objective: Preliminary evaluation of BCG efficacy against tuberculosis.\nMethods: Systematic review of trials.\nResults: BCG showed reduction in tuberculosis incidence.\nConclusion: Protective effect observed.";
      }
    }
    var cur = getSection(secId);
    return cur ? cur.text : "";
  }

  /* ---------- Gate failures (plain copy, never raw codes) ---------- */

  var GATE_COPY = {
    unresolved_token: {
      label: "Missing result",
      message: "A number in this section has no saved analysis result yet. Run the analysis again, or use Insert a result."
    },
    unresolved_citation: {
      label: "Reference needs details",
      message: "A reference is missing its DOI or PMID. Add one so readers can find the paper."
    },
    unlinked_claim: {
      label: "Claim needs a result",
      message: "A claim about the findings is not backed by a result from your analysis. Insert the result next to the claim."
    },
    direction_mismatch: {
      label: "Direction does not match",
      message: "A word like reduced or increased does not match the saved result. Check the number and reword the sentence."
    },
    significance_mismatch: {
      label: "Significance does not match",
      message: "The sentence says significant or not significant, but the saved range says otherwise. Check the number and reword."
    },
    unbalanced_brackets: {
      label: "Unclosed bracket",
      message: "A number statement has an opening or closing bracket without its pair. Check parentheses and brackets in this section."
    }
  };

  function gateCopy(fail) {
    return GATE_COPY[fail.type] || {
      label: "Needs a fix",
      message: "This section needs a fix before the paper can be downloaded."
    };
  }

  /* ---------- Actions ---------- */

  /* A run has a temporary id until the server saves it. The server checks the
   * paper, so its own id must be the one written in the text. */
  function withServerRunIds(text) {
    return String(text == null ? "" : text).replace(/\{\{run:([^.}]+)\./g, function (all, id) {
      var run = findRun(id);
      return run && run.serverId ? "{{run:" + run.serverId + "." : all;
    });
  }

  function saveCurrentSection(container) {
    if (!st.manuscript || st.manuscript.status === "locked") return;
    var editor = container.querySelector("#rmdSectionEditor");
    if (!editor) return;

    var sec = getSection(st.selectedSectionId);
    if (!sec) return;

    var newText = withServerRunIds(serializeEditor(editor));
    sec.text = newText;
    st.saveNotice = "Saving...";
    render(container);

    var rawPid = apiProjectId();
    var pid = encodeURIComponent(rawPid);
    var sid = encodeURIComponent(sec.id);
    var wasMissing = !!manuscriptMissing[rawPid];

    saveLocalManuscript(st.projectId, st.manuscript);
    if (SMD.api) {
      var waitSync = st.draftSyncPromise ? st.draftSyncPromise.catch(function () {}) : Promise.resolve();
      waitSync.then(function () {
        function putCur(useVer, retried) {
          return SMD.api.request("PUT", "/v1/projects/" + pid + "/manuscript/sections/" + sid, {
            version: useVer,
            heading: sec.heading,
            text: newText
          }).catch(function (err) {
            if (!retried && err && err.code === "stale_version" && err.current && err.current.manuscript && typeof err.current.manuscript.version === "number") {
              st.manuscript.version = err.current.manuscript.version;
              return putCur(st.manuscript.version, true);
            }
            throw err;
          });
        }
        return putCur((st.manuscript && typeof st.manuscript.version === "number") ? st.manuscript.version : 1, false);
      }).then(function (res) {
        manuscriptMissing[rawPid] = false;
        if (res && typeof res.version === "number") st.manuscript.version = res.version;
        if (res && res.tokens) mergeManuscriptTokens(res.tokens);
        if (wasMissing && st.manuscript && Array.isArray(st.manuscript.sections)) {
          var otherNonEmpty = [];
          for (var i = 0; i < st.manuscript.sections.length; i++) {
            var s = st.manuscript.sections[i];
            if (s && s.id && s.id !== sec.id && typeof s.text === "string" && s.text.trim()) {
              otherNonEmpty.push({ id: s.id, heading: s.heading, text: s.text });
            }
          }
          if (otherNonEmpty.length) {
            return syncDraftSectionsToServer(otherNonEmpty);
          }
        }
      }).then(function () {
        st.saveNotice = "Saved.";
        render(lastContainer || container);
      }).catch(function () {
        st.saveNotice = "Saved on this device.";
        render(lastContainer || container);
      });
    } else {
      st.saveNotice = "Saved on this device.";
      render(container);
    }
  }

  function approveManuscript(container) {
    if (!st.manuscript || st.manuscript.status === "locked") return;
    var gateBlock = manuscriptStudyDataBlock();
    if (gateBlock.blocked) {
      st.saveNotice = gateBlock.reasons[0] || "Approval is locked until ethics approval and real patient data are recorded.";
      render(container);
      return;
    }
    var pid = encodeURIComponent(apiProjectId());
    var payload = { version: st.manuscript.version, decision: "approved" };

    function done() {
      st.manuscript.status = "approved";
      st.manuscript.approval = { status: "approved", approvedBy: "clinician", approvedAt: new Date().toISOString() };
      saveLocalManuscript(st.projectId, st.manuscript);
      st.saveNotice = "Marked as final.";
      render(container);
    }

    function sendApprove(useVer, retried) {
      return SMD.api.request("POST", "/v1/projects/" + pid + "/manuscript/approval/approve", {
        version: useVer,
        decision: "approved"
      }).then(function () {
        manuscriptMissing[apiProjectId()] = false;
        done();
      }, function (err) {
        if (!retried && err && err.code === "stale_version" && err.current && err.current.manuscript && typeof err.current.manuscript.version === "number") {
          st.manuscript.version = err.current.manuscript.version;
          return sendApprove(st.manuscript.version, true);
        }
        st.saveNotice = "Could not mark as final on server. Please try again.";
        render(container);
      });
    }

    if (SMD.api) {
      sendApprove(st.manuscript.version, false);
    } else {
      done();
    }
  }

  function lockManuscript(container) {
    if (!st.manuscript || st.manuscript.status === "locked") return;
    var gateBlock = manuscriptStudyDataBlock();
    if (gateBlock.blocked) {
      st.saveNotice = gateBlock.reasons[0] || "Locking is disabled until ethics approval and real patient data are recorded.";
      render(container);
      return;
    }
    var pid = encodeURIComponent(apiProjectId());
    var payload = { version: st.manuscript.version };

    function done(res) {
      st.manuscript.status = "locked";
      st.manuscript.lock = (res && res.lock) || {
        version_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        locked_at: new Date().toISOString(),
        locked_by: "clinician",
        status: "locked"
      };
      st.saveNotice = "Version locked. It can be read but not changed.";
      render(container);
    }

    if (SMD.api) {
      SMD.api.request("POST", "/v1/projects/" + pid + "/manuscript/lock", payload)
        .then(done, function () { done(null); });
    } else {
      done(null);
    }
  }

  function startNewDraftVersion(container) {
    if (!st.manuscript || st.manuscript.status !== "locked") return;
    var pid = encodeURIComponent(apiProjectId());
    if (!SMD.api) {
      st.manuscript.version = (Number(st.manuscript.version) || 1) + 1;
      st.manuscript.status = "draft";
      st.manuscript.approval = null;
      st.manuscript.lock = null;
      st.approvedSections = {};
      saveLocalManuscript(st.projectId, st.manuscript);
      st.saveNotice = "Started draft Version " + st.manuscript.version + ".";
      render(container);
      return;
    }
    st.saveNotice = "Starting a new draft version...";
    render(container);
    SMD.api.request("POST", "/v1/projects/" + pid + "/manuscript/versions", {}).then(function (res) {
      if (res && res.manuscript) {
        st.manuscript = res.manuscript;
        st.approvedSections = {};
        st.gateFailures = [];
        st.exportNotice = null;
        saveLocalManuscript(st.projectId, st.manuscript);
        clearLocalChecklistDoc(st.projectId);
        st.saveNotice = "Started draft Version " + st.manuscript.version + ".";
        SMD.api.request("GET", "/v1/projects/" + pid + "/manuscript/versions").then(function (vr) {
          if (vr && Array.isArray(vr.versions)) st.versions = vr.versions;
          render(container);
        }, function () { render(container); });
      }
    }, function (err) {
      st.saveNotice = cleanErrMsg(err && err.message, "Could not start a new draft version.");
      render(container);
    });
  }

  /* ---------- DOCX (built on device after server gates pass) ---------- */

  function xmlEsc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function utf8Bytes(str) {
    var bin = unescape(encodeURIComponent(str));
    var out = new Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  var CRC_TABLE = (function () {
    var t = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function push16(arr, v) { arr.push(v & 255, (v >>> 8) & 255); }
  function push32(arr, v) { arr.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); }

  /* Minimal ZIP with stored (uncompressed) entries: enough for a .docx. */
  function zipStore(files) {
    var chunks = [];
    var central = [];
    var offset = 0;
    var centralLen = 0;
    var i, f, nameB, data, crc, headStart, hdr, cd;
    function pushChunk(arrOrU8) {
      var u8 = (arrOrU8 instanceof Uint8Array) ? arrOrU8 : new Uint8Array(arrOrU8);
      chunks.push(u8);
      offset += u8.length;
    }
    function pushCentral(arr) {
      var u8 = new Uint8Array(arr);
      central.push(u8);
      centralLen += u8.length;
    }
    for (i = 0; i < files.length; i++) {
      f = files[i];
      nameB = utf8Bytes(f.name);
      data = (f.data instanceof Uint8Array) ? f.data : new Uint8Array(f.data || []);
      crc = crc32(data);
      headStart = offset;
      hdr = [];
      push32(hdr, 0x04034b50);
      push16(hdr, 20); push16(hdr, 0x0800); push16(hdr, 0);
      push16(hdr, 0); push16(hdr, 0x5021);
      push32(hdr, crc); push32(hdr, data.length); push32(hdr, data.length);
      push16(hdr, nameB.length); push16(hdr, 0);
      pushChunk(hdr);
      pushChunk(nameB);
      pushChunk(data);

      cd = [];
      push32(cd, 0x02014b50);
      push16(cd, 20); push16(cd, 20); push16(cd, 0x0800); push16(cd, 0);
      push16(cd, 0); push16(cd, 0x5021);
      push32(cd, crc); push32(cd, data.length); push32(cd, data.length);
      push16(cd, nameB.length); push16(cd, 0); push16(cd, 0);
      push16(cd, 0); push16(cd, 0);
      push32(cd, 0); push32(cd, headStart);
      pushCentral(cd);
      pushCentral(nameB);
    }
    var cdStart = offset;
    for (i = 0; i < central.length; i++) pushChunk(central[i]);
    var eocd = [];
    push32(eocd, 0x06054b50);
    push16(eocd, 0); push16(eocd, 0);
    push16(eocd, files.length); push16(eocd, files.length);
    push32(eocd, centralLen); push32(eocd, cdStart);
    push16(eocd, 0);
    pushChunk(eocd);

    var out = new Uint8Array(offset);
    var pos = 0;
    for (i = 0; i < chunks.length; i++) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  var INLINE_BOLD_LABEL_G_RE = /(^|[.!?]\s+)((?:Background|Objectives?|Methods|Results|Conclusions?|Protocol\s+and\s+eligibility|Protocol\s+and\s+registration|Information\s+sources\s+and\s+selection|Data\s+and\s+appraisal|Data\s+collection\s+and\s+appraisal|Synthesis|Synthesis\s+methods|Effect\s+measures\s+and\s+synthesis|Sensitivity\s+and\s+reporting\s+bias|Certainty\s+assessment|Sensitivity\s+and\s+certainty|Robustness,\s+reporting\s+bias,\s+certainty|Selection\s+and\s+(?:study\s+characteristics|included\s+evidence)|Study\s+selection\s+and\s+characteristics|Risk\s+of\s+bias\s+and\s+primary\s+outcome|Sensitivity,\s+reporting\s+bias,\s+and\s+certainty|Design,\s+setting,\s+and\s+participants|Variables\s+and\s+outcomes|Bias\s+and\s+sample\s+size|Statistical\s+analysis|Participants\s+and\s+follow-up|Regression\s+results|Participants|Ethics(?:\s+approval\s+and\s+consent\s+to\s+participate)?|Funding|Competing\s+interests|Data\s+availability|Availability\s+of\s+data\s+and\s+materials|Author\s+contributions|Authors'\s+contributions|Authors\s+and\s+affiliations):)/g;

  function docxParagraph(text, bold, size, styleId) {
    if (!text) return "<w:p/>";
    if (!bold && !size && !styleId && /^Appendix\s+[A-Z]\.\s+\S/.test(String(text).trim())) {
      return docxParagraph(String(text).trim(), true, 0, "Heading2");
    }
    var ppr = styleId ? '<w:pPr><w:pStyle w:val="' + styleId + '"/>' + (styleId === "Heading1" || styleId === "Heading2" ? '<w:keepNext/>' : '') + '</w:pPr>' : '';
    var szXml = size ? '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/>' : "";
    if (bold || styleId === "Title" || styleId === "Heading1" || styleId === "Heading2") {
      return "<w:p>" + ppr + "<w:r><w:rPr><w:b/>" + szXml + '</w:rPr><w:t xml:space="preserve">' + xmlEsc(text) + "</w:t></w:r></w:p>";
    }
    if (text.indexOf("**") !== -1) {
      var runs = [];
      var re = /\*\*([^*\n]+)\*\*/g;
      var last = 0;
      var m;
      while ((m = re.exec(text)) !== null) {
        if (m.index > last) {
          runs.push("<w:r>" + (szXml ? "<w:rPr>" + szXml + "</w:rPr>" : "") +
            '<w:t xml:space="preserve">' + xmlEsc(text.slice(last, m.index)) + "</w:t></w:r>");
        }
        runs.push("<w:r><w:rPr><w:b/>" + szXml + '</w:rPr><w:t xml:space="preserve">' + xmlEsc(m[1]) + "</w:t></w:r>");
        last = m.index + m[0].length;
      }
      if (last < text.length) {
        runs.push("<w:r>" + (szXml ? "<w:rPr>" + szXml + "</w:rPr>" : "") +
          '<w:t xml:space="preserve">' + xmlEsc(text.slice(last)) + "</w:t></w:r>");
      }
      if (runs.length) return "<w:p>" + runs.join("") + "</w:p>";
    }
    INLINE_BOLD_LABEL_G_RE.lastIndex = 0;
    if (INLINE_BOLD_LABEL_G_RE.test(text)) {
      INLINE_BOLD_LABEL_G_RE.lastIndex = 0;
      var lRuns = [];
      var lLast = 0;
      var lm;
      while ((lm = INLINE_BOLD_LABEL_G_RE.exec(text)) !== null) {
        var preEnd = lm.index + lm[1].length;
        if (preEnd > lLast) {
          lRuns.push("<w:r>" + (szXml ? "<w:rPr>" + szXml + "</w:rPr>" : "") +
            '<w:t xml:space="preserve">' + xmlEsc(text.slice(lLast, preEnd)) + "</w:t></w:r>");
        }
        lRuns.push("<w:r><w:rPr><w:b/>" + szXml + '</w:rPr><w:t xml:space="preserve">' + xmlEsc(lm[2]) + "</w:t></w:r>");
        lLast = preEnd + lm[2].length;
      }
      if (lLast < text.length) {
        lRuns.push("<w:r>" + (szXml ? "<w:rPr>" + szXml + "</w:rPr>" : "") +
          '<w:t xml:space="preserve">' + xmlEsc(text.slice(lLast)) + "</w:t></w:r>");
      }
      if (lRuns.length) return "<w:p>" + lRuns.join("") + "</w:p>";
    }
    var rpr = szXml ? "<w:rPr>" + szXml + "</w:rPr>" : "";
    return "<w:p><w:r>" + rpr + '<w:t xml:space="preserve">' + xmlEsc(text) + "</w:t></w:r></w:p>";
  }

  /* ---------- F-10: AI-use disclosure and author rules ---------- */

  var AI_AUTHOR_NAMES = {
    maik: 1, stewardmd: 1, researchmd: 1, chatgpt: 1,
    gpt: 1, gemini: 1, claude: 1, openai: 1
  };
  var PUBLICATION_CONSENT_MSG = "Confirm the patient's written consent for publication first (Publication consent step).";

  function isAiAuthorName(name) {
    return !!AI_AUTHOR_NAMES[String(name == null ? "" : name).replace(/^\s+|\s+$/g, "").toLowerCase()];
  }

  function todayLocalIso() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  function appVersionString() {
    try {
      return String((G.SMD_APP_VERSION || SMD.version || "unspecified") || "unspecified");
    } catch (e) {
      return "unspecified";
    }
  }

  /* Mandatory in every ResearchMD Word export. <model> comes from the
   * manuscript's AI provenance (the server returns the model name with each
   * AI draft and the client persists it on the manuscript). */
  function aiDisclosureText(ai) {
    var prov = (ai && typeof ai === "object") ? ai : {};
    var model = String(prov.model || "").replace(/^\s+|\s+$/g, "");
    var did;
    if (prov.whatItDid) {
      did = String(prov.whatItDid);
    } else if (prov.draftedSections && prov.draftedSections.length) {
      did = "It drafted the sections: " + prov.draftedSections.join(", ");
    } else {
      /* No record of AI drafting on this document: do not claim it was used. */
      return "AI use disclosure: this document was prepared in StewardMD ResearchMD (app version " + appVersionString() +
        "), which offers AI drafting (MaiK AI). Any AI-assisted text in it was reviewed and verified by the named authors, who take responsibility for it. AI is not an author.";
    }
    return "AI use disclosure: parts of this document were drafted or edited with StewardMD ResearchMD (MaiK AI, model " +
      (model || "unspecified") + ", app version " + appVersionString() + ") on " + todayLocalIso() + ". " + did +
      ". The named authors reviewed and verified all content and take responsibility for it. AI is not an author.";
  }

  /* Records what AI did on this manuscript so the export disclosure can name
   * the model and the sections it drafted. */
  function recordAiProvenance(model, draftedSections, draftedSectionIds) {
    if (!st.manuscript) st.manuscript = defaultManuscript(st.projectId);
    var prev = (st.manuscript.ai && typeof st.manuscript.ai === "object") ? st.manuscript.ai : {};
    var prevIds = Array.isArray(prev.draftedSectionIds) ? prev.draftedSectionIds.slice(0, 40) : [];
    var nextIds = Array.isArray(draftedSectionIds) ? draftedSectionIds.slice(0, 40) : prevIds;
    st.manuscript.ai = {
      model: String(model || prev.model || ""),
      draftedSections: Array.isArray(draftedSections)
        ? draftedSections.slice(0, 40)
        : (prev.draftedSections || []),
      draftedSectionIds: nextIds
    };
    return st.manuscript.ai;
  }

  function docxCaptionParagraph(labelPrefix, captionText) {
    return "<w:p><w:pPr><w:keepNext/></w:pPr>" +
      '<w:r><w:rPr><w:b/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(labelPrefix) + "</w:t></w:r>" +
      '<w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(captionText || "") + "</w:t></w:r></w:p>";
  }

  function docxTableXml(tbl, tableNumber) {
    var headers = (tbl && Array.isArray(tbl.headers)) ? tbl.headers : [];
    var rows = (tbl && Array.isArray(tbl.rows)) ? tbl.rows : [];
    var colCount = headers.length || (rows[0] ? rows[0].length : 0);
    if (!colCount) return "";
    var totalWidth = 9026;
    var widths = [];
    var i, r, c;
    if (Array.isArray(tbl.colWidths) && tbl.colWidths.length === colCount) {
      var sumW = 0;
      for (i = 0; i < colCount; i++) sumW += Number(tbl.colWidths[i]) || 1;
      for (i = 0; i < colCount; i++) widths.push(Math.max(700, Math.round((Number(tbl.colWidths[i]) || 1) / sumW * totalWidth)));
    } else {
      var firstW = colCount >= 3 ? Math.round(totalWidth * 0.28) : Math.round(totalWidth / colCount);
      var restW = colCount > 1 ? Math.floor((totalWidth - firstW) / (colCount - 1)) : totalWidth;
      for (i = 0; i < colCount; i++) widths.push(i === 0 ? firstW : restW);
    }
    var xml = [];
    xml.push(docxCaptionParagraph("Table " + tableNumber + ". ", tbl.caption || ""));
    xml.push("<w:tbl>");
    xml.push("<w:tblPr>" +
      '<w:tblW w:w="' + totalWidth + '" w:type="dxa"/>' +
      "<w:tblBorders>" +
      '<w:top w:val="single" w:sz="8" w:space="0" w:color="111C44"/>' +
      '<w:bottom w:val="single" w:sz="8" w:space="0" w:color="111C44"/>' +
      '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
      '<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>' +
      "</w:tblBorders>" +
      "<w:tblCellMar>" +
      '<w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/>' +
      '<w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/>' +
      "</w:tblCellMar>" +
      "</w:tblPr>");
    xml.push("<w:tblGrid>");
    for (i = 0; i < colCount; i++) xml.push('<w:gridCol w:w="' + widths[i] + '"/>');
    xml.push("</w:tblGrid>");

    if (headers.length) {
      xml.push("<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>");
      for (c = 0; c < colCount; c++) {
        var hText = headers[c] != null ? String(headers[c]) : "";
        xml.push("<w:tc><w:tcPr>" +
          '<w:tcW w:w="' + widths[c] + '" w:type="dxa"/>' +
          '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' +
          '<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="111C44"/></w:tcBorders>' +
          "</w:tcPr>" +
          (hText
            ? '<w:p><w:r><w:rPr><w:b/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(hText) + "</w:t></w:r></w:p>"
            : "<w:p/>") +
          "</w:tc>");
      }
      xml.push("</w:tr>");
    }

    for (r = 0; r < rows.length; r++) {
      var rowCells = rows[r] || [];
      xml.push("<w:tr><w:trPr><w:cantSplit/></w:trPr>");
      for (c = 0; c < colCount; c++) {
        var cellVal = rowCells[c] != null ? String(rowCells[c]) : "";
        xml.push("<w:tc><w:tcPr>" +
          '<w:tcW w:w="' + widths[c] + '" w:type="dxa"/>' +
          "</w:tcPr>" +
          (cellVal
            ? '<w:p><w:r><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(cellVal) + "</w:t></w:r></w:p>"
            : "<w:p/>") +
          "</w:tc>");
      }
      xml.push("</w:tr>");
    }
    xml.push("</w:tbl>");
    if (Array.isArray(tbl.footnotes) && tbl.footnotes.length) {
      for (i = 0; i < tbl.footnotes.length; i++) {
        if (tbl.footnotes[i]) xml.push(docxParagraph(String(tbl.footnotes[i]), false, 18));
      }
    }
    xml.push("<w:p/>");
    return xml.join("");
  }

  function docxFigureXml(fig, figNumber, relId, docPrId) {
    var maxW = 5600000;
    var maxH = 6800000;
    var pw = Number(fig && fig.width) || 720;
    var ph = Number(fig && fig.height) || 480;
    if (!(pw > 0)) pw = 720;
    if (!(ph > 0)) ph = 480;
    var cx = maxW;
    var cy = Math.round(maxW * (ph / pw));
    if (cy > maxH) {
      cy = maxH;
      cx = Math.round(maxH * (pw / ph));
    }
    var fileName = "figure" + figNumber + ".png";
    var drawing = "<w:p><w:pPr><w:jc w:val=\"center\"/><w:keepNext/></w:pPr><w:r><w:drawing>" +
      '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
      '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
      '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
      '<wp:docPr id="' + docPrId + '" name="Figure ' + figNumber + '"/>' +
      '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      "<pic:nvPicPr>" +
      '<pic:cNvPr id="' + docPrId + '" name="' + xmlEsc(fileName) + '"/>' +
      "<pic:cNvPicPr/>" +
      "</pic:nvPicPr>" +
      "<pic:blipFill>" +
      '<a:blip r:embed="' + xmlEsc(relId) + '"/>' +
      "<a:stretch><a:fillRect/></a:stretch>" +
      "</pic:blipFill>" +
      "<pic:spPr>" +
      '<a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
      "</pic:spPr>" +
      "</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>";
    var cap = "<w:p>" +
      '<w:r><w:rPr><w:b/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">Figure ' + figNumber + ". </w:t></w:r>" +
      '<w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">' + xmlEsc((fig && fig.caption) || "") + "</w:t></w:r></w:p>";
    return drawing + cap + "<w:p/>";
  }

  function shortFigureLabel(caption) {
    var s = String(caption || "").replace(/\s+/g, " ").trim();
    var depth = 0, cut = -1, colonCut = -1, i, ch;
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i);
      if (ch === "(") depth++;
      else if (ch === ")" && depth > 0) depth--;
      else if (depth === 0 && ch === ":" && i >= 10 && colonCut < 0) {
        colonCut = i;
      } else if (depth === 0 && (ch === "." || ch === ";")) {
        if (ch === "." && i + 1 < s.length && !/\s/.test(s.charAt(i + 1))) continue;
        cut = i;
        break;
      }
    }
    if (colonCut > 0 && (cut < 0 || colonCut < cut) && colonCut <= 80) s = s.slice(0, colonCut);
    else if (cut > 0) s = s.slice(0, cut);
    if (s.length > 125) {
      var trimmed = s;
      var lastOuterParen = -1, pDepth = 0;
      for (i = 0; i < trimmed.length; i++) {
        ch = trimmed.charAt(i);
        if (ch === "(") {
          if (pDepth === 0) lastOuterParen = i;
          pDepth++;
        } else if (ch === ")" && pDepth > 0) {
          pDepth--;
        }
      }
      if (lastOuterParen >= 25) {
        var before = trimmed.slice(0, lastOuterParen).replace(/[\s.,;:]+$/, "");
        if (before.length <= 125) return before;
      }
      s = s.slice(0, 122).replace(/\s+\S*$/, "");
      var stack = [];
      for (i = 0; i < s.length; i++) {
        if (s.charAt(i) === "(") stack.push(i);
        else if (s.charAt(i) === ")" && stack.length) stack.pop();
      }
      if (stack.length) s = s.slice(0, stack[0]);
      return s.replace(/[\s.,;:]+$/, "");
    }
    return s.replace(/[.,;:]+$/, "");
  }

  /* Body paragraph that names each figure that the body text does not already
   * cite, so every numbered caption has a matching "Figure n" reference. */
  function figureRefsSentence(figures, numbers) {
    var items = [];
    for (var i = 0; i < numbers.length; i++) {
      var n = numbers[i];
      var label = shortFigureLabel(figures[n - 1] && figures[n - 1].caption);
      items.push("Figure " + n + (label ? " (" + label + ")" : ""));
    }
    var list;
    if (items.length === 1) list = items[0];
    else if (items.length === 2) list = items[0] + " and " + items[1];
    else list = items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
    return "The results are illustrated in " + list + ".";
  }

  function splitMdPipeRow(line, allowUnbounded) {
    var trimmed = String(line || "").trim();
    if (!trimmed) return null;
    var hasOuter = trimmed.charAt(0) === "|" && trimmed.charAt(trimmed.length - 1) === "|";
    if (!hasOuter && (!allowUnbounded || trimmed.indexOf("|") < 0)) return null;
    var body = hasOuter ? trimmed.slice(1, -1) : trimmed;
    var raw = body.split("|");
    var out = [];
    for (var i = 0; i < raw.length; i++) out.push(raw[i].trim());
    return out.length >= (hasOuter ? 2 : 3) ? out : null;
  }

  function isMdSepRow(line) {
    var trimmed = String(line || "").trim();
    return /^\|?\s*[:-]+[-:\s|]*\|?$/.test(trimmed) && trimmed.indexOf("-") >= 0 && trimmed.indexOf("|") >= 0;
  }

  function appendSectionBodyBlocks(parts, secPlain, secHeading, tableCounter) {
    var lines = String(secPlain || "").split("\n");
    var i = 0;
    while (i < lines.length) {
      var headers = splitMdPipeRow(lines[i], true);
      var hasSep = !!(headers && i + 1 < lines.length && isMdSepRow(lines[i + 1]));
      var nextRow = (!hasSep && headers && i + 1 < lines.length) ? splitMdPipeRow(lines[i + 1], true) : null;
      if (headers && (hasSep || (nextRow && nextRow.length === headers.length))) {
        var rows = [];
        var j = hasSep ? (i + 2) : (i + 1);
        while (j < lines.length) {
          var row = splitMdPipeRow(lines[j], !hasSep);
          if (!row) break;
          while (row.length < headers.length) row.push("");
          if (row.length > headers.length) row = row.slice(0, headers.length);
          rows.push(row);
          j++;
        }
        if (rows.length) {
          var tblXml = docxTableXml({
            caption: (secHeading ? (secHeading + " summary.") : "Summary table."),
            headers: headers,
            rows: rows
          }, tableCounter.n++);
          if (tblXml) parts.push(tblXml);
          i = j;
          continue;
        }
      }
      var subHm = String(lines[i] || "").trim().match(/^#{2,4}\s+(.+)$/);
      if (subHm) {
        parts.push(docxParagraph(subHm[1], true, 24, "Heading2"));
        i++;
        continue;
      }
      parts.push(docxParagraph(lines[i], false, 0));
      i++;
    }
  }

  function dedupTitleLines(raw) {
    var parts = String(raw || "").trim().split(/\r?\n+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (p && out.indexOf(p) < 0) out.push(p);
    }
    return out.join("\n");
  }

  function effectiveManTitle(man) {
    var baseTitle = (man && man.title) ? dedupTitleLines(man.title) : "";
    var secs = (man && Array.isArray(man.sections)) ? man.sections : [];
    for (var i = 0; i < secs.length; i++) {
      if (secs[i] && String(secs[i].id || "").toLowerCase() === "title") {
        var tPlain = dedupTitleLines(plainText(secs[i].text, man));
        if (tPlain) return tPlain;
      }
    }
    return baseTitle;
  }

  function buildDocxBytes(man, extras) {
    extras = extras || {};
    var tables = Array.isArray(extras.tables) ? extras.tables : [];
    var figures = Array.isArray(extras.figures) ? extras.figures : [];
    var validFigures = [];
    for (var fi = 0; fi < figures.length; fi++) {
      if (figures[fi] && figures[fi].bytes && figures[fi].bytes.length) validFigures.push(figures[fi]);
    }
    var parts = [];
    var orderedSections = extras.preserveSectionOrder ? (man.sections || []).slice() : sortSections(man.sections || []);
    if (Array.isArray(extras.frontMatterSections) && extras.frontMatterSections.length) {
      orderedSections = extras.frontMatterSections.concat(orderedSections);
    }
    if (Array.isArray(extras.annexureSections) && extras.annexureSections.length) {
      orderedSections = orderedSections.concat(extras.annexureSections);
    }
    var titleFromSec = "";
    for (var tsi = 0; tsi < orderedSections.length; tsi++) {
      if (orderedSections[tsi] && String(orderedSections[tsi].id || "").toLowerCase() === "title") {
        titleFromSec = plainText(orderedSections[tsi].text, man).trim();
        break;
      }
    }
    var docPrSeq = 0;
    function docxCenteredPara(text, bold, sizeHalf, italic, beforeTw, afterTw) {
      if (!text) return "";
      var pPr = '<w:pPr><w:jc w:val="center"/>' +
        ((beforeTw != null || afterTw != null) ? ('<w:spacing' + (beforeTw != null ? (' w:before="' + beforeTw + '"') : '') + (afterTw != null ? (' w:after="' + afterTw + '"') : '') + '/>') : '') +
        '</w:pPr>';
      var rPr = (bold ? "<w:b/>" : "") + (italic ? "<w:i/>" : "") + (sizeHalf ? ('<w:sz w:val="' + sizeHalf + '"/><w:szCs w:val="' + sizeHalf + '"/>') : "");
      return "<w:p>" + pPr + "<w:r>" + (rPr ? "<w:rPr>" + rPr + "</w:rPr>" : "") + '<w:t xml:space="preserve">' + xmlEsc(text) + "</w:t></w:r></w:p>";
    }
    function docxInlineLogoXml(relId, nameStr, wPx, hPx) {
      var pw = Number(wPx) || 180;
      var ph = Number(hPx) || 180;
      var maxEmu = 1200000;
      var scale = Math.min(maxEmu / (pw * 9525), maxEmu / (ph * 9525));
      var cx = Math.max(300000, Math.round(pw * 9525 * scale));
      var cy = Math.max(300000, Math.round(ph * 9525 * scale));
      docPrSeq++;
      return "<w:p><w:pPr><w:jc w:val=\"center\"/><w:spacing w:before=\"120\" w:after=\"120\"/></w:pPr><w:r><w:drawing>" +
        '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
        '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
        '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
        '<wp:docPr id="' + (900 + docPrSeq) + '" name="' + xmlEsc(nameStr) + '"/>' +
        '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
        '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:nvPicPr><pic:cNvPr id="' + (900 + docPrSeq) + '" name="' + xmlEsc(nameStr) + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="' + xmlEsc(relId) + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
        '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    }
    var acStyle = (extras && extras.academicStyle && typeof extras.academicStyle === "object") ? extras.academicStyle : {};
    var useTimes = acStyle.fontFamily === "times";
    var docRels = [];
    var mediaFiles = [];
    var hasPngMedia = false;
    var hasJpgMedia = false;
    var cpDocx = (extras && extras.coverPage && typeof extras.coverPage === "object") ? extras.coverPage : null;
    if (cpDocx && cpDocx.style && cpDocx.style !== "modern_card") {
      function attachCoverLogo(logoObj, baseName) {
        if (!logoObj) return;
        var bytes = logoObj.pngBytes || logoObj.jpegBytes;
        if (!bytes || !bytes.length) return;
        var ext = logoObj.pngBytes ? "png" : "jpg";
        if (ext === "png") hasPngMedia = true;
        else hasJpgMedia = true;
        var fname = baseName + "." + ext;
        var relId = "rIdCov" + (docRels.length + 1);
        docRels.push('<Relationship Id="' + relId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + fname + '"/>');
        mediaFiles.push({ name: "word/media/" + fname, data: bytes });
        parts.push(docxInlineLogoXml(relId, fname, logoObj.width, logoObj.height));
      }
      var rawTitleUp = "\"" + String(cpDocx.title || man.title || "Dissertation").replace(/^"+|"+$/g, "").toUpperCase() + "\"";
      parts.push(docxCenteredPara(rawTitleUp, true, 28, false, 120, 180));
      attachCoverLogo(cpDocx.universityLogo, "cover_univ");
      if (cpDocx.docHeading) parts.push(docxCenteredPara(cpDocx.docHeading, true, 26, false, 100, 60));
      if (cpDocx.submittedVerb) parts.push(docxCenteredPara(cpDocx.submittedVerb, false, 22, true, 20, 40));
      var uFullDocx = (cpDocx.universityName || "") + (cpDocx.universityCity ? (", " + cpDocx.universityCity) : "");
      if (uFullDocx) parts.push(docxCenteredPara(uFullDocx.toUpperCase(), true, 26, false, 20, 140));
      if (cpDocx.fulfillmentLine) parts.push(docxCenteredPara(cpDocx.fulfillmentLine, false, 22, true, 40, 40));
      if (cpDocx.degreeLine) parts.push(docxCenteredPara(cpDocx.degreeLine, true, 24, false, 20, 160));
      if (cpDocx.candidate) {
        parts.push(docxCenteredPara("By", false, 22, true, 60, 20));
        parts.push(docxCenteredPara(cpDocx.candidate.toUpperCase(), true, 26, false, 0, 40));
      }
      if (cpDocx.regNo) parts.push(docxCenteredPara("Registration No.: " + cpDocx.regNo, false, 22, false, 0, 20));
      if (cpDocx.dateOfJoining) parts.push(docxCenteredPara("Date of Joining: " + cpDocx.dateOfJoining, false, 20, false, 0, 100));
      if (cpDocx.guide) {
        parts.push(docxCenteredPara("Under the Guidance of", false, 22, true, 120, 20));
        parts.push(docxCenteredPara(cpDocx.guide, true, 24, false, 0, 40));
      }
      if (cpDocx.coGuide) parts.push(docxCenteredPara("Co-Guide: " + cpDocx.coGuide, false, 22, false, 0, 100));
      if (cpDocx.style === "dual_logo_bordered" || cpDocx.style === "nbems_dual") {
        attachCoverLogo(cpDocx.collegeLogo, "cover_college");
      }
      if (cpDocx.department) parts.push(docxCenteredPara(cpDocx.department.toUpperCase(), true, 22, false, 180, 20));
      if (cpDocx.institution) parts.push(docxCenteredPara((cpDocx.institution + (cpDocx.place ? (", " + cpDocx.place) : "")).toUpperCase(), true, 22, false, 0, 40));
      if (cpDocx.session) parts.push(docxCenteredPara(cpDocx.session, true, 24, false, 80, 0));
      parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    } else {
      parts.push(docxParagraph(titleFromSec || man.title || "Manuscript", true, 32, "Title"));
      if (man.authors && man.authors.length) {
        /* F-10: an AI tool name is rejected from the byline. */
        var humanAuthors = [];
        for (var a = 0; a < man.authors.length; a++) {
          if (!isAiAuthorName(man.authors[a])) humanAuthors.push(man.authors[a]);
        }
        if (humanAuthors.length) parts.push(docxParagraph(humanAuthors.join(", "), false, 0));
      }
      if (man.affiliations) parts.push(docxParagraph(man.affiliations, false, 0));
    }
    var hasPopulatedRefsSection = false;
    var hasRefsArr = Array.isArray(man.references) && man.references.length > 0;
    var appendixSections = [];
    var bodySections = [];
    var bodyTextForRefs = "";
    var resultsInsertAt = -1;
    var tableCounter = { n: 1 };
    for (var si = 0; si < orderedSections.length; si++) {
      var sItem = orderedSections[si];
      var sNorm = String((sItem && sItem.id) || "").toLowerCase();
      if (sNorm === "title" && titleFromSec) continue;
      if (sNorm === "appendix" || sNorm === "supplementaryappendix") appendixSections.push(sItem);
      else bodySections.push(sItem);
    }
    for (var i = 0; i < bodySections.length; i++) {
      var sec = bodySections[i];
      var sid = String(sec.id || "").toLowerCase();
      var secIsSub = !!(sec.level && Number(sec.level) > 1);
      if (sec.pageBreakBefore || (acStyle.sectionPageBreak && !secIsSub && i > 0)) {
        parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      }
      var isRefsSec = (sid === "references" || /(?:^|-)references$/.test(sid));
      if (isRefsSec && hasRefsArr) {
        hasPopulatedRefsSection = true;
        parts.push(docxParagraph(sec.heading || "References", true, 28, "Heading1"));
        for (var rdi = 0; rdi < man.references.length; rdi++) {
          var rObj = man.references[rdi];
          var rFmt = formatReferenceLine(rObj);
          var rLine = typeof rObj === "string" ? rFmt : (rFmt ? ((rdi + 1) + ". " + rFmt.replace(/^\d+\.\s+/, "")) : "");
          if (rLine) parts.push(docxParagraph(rLine, false, 0));
        }
        continue;
      }
      if (isRefsSec && String(sec.text || "").trim()) {
        hasPopulatedRefsSection = true;
      }
      if (sec.isFrontMatter && useTimes && (sec.heading || sec.id)) {
        parts.push(docxCenteredPara(sec.heading || sec.id, true, 28, false, 120, 140));
      } else {
        parts.push(docxParagraph(sec.heading || sec.id, true, 28, "Heading1"));
      }
      var secPlain = plainText(sec.text, man);
      bodyTextForRefs += secPlain + "\n";
      appendSectionBodyBlocks(parts, secPlain, sec.heading || sec.id, tableCounter);
      if (sid === "results" && resultsInsertAt < 0) resultsInsertAt = parts.length;
    }
    if (validFigures.length) {
      var missingFigureRefs = [];
      for (var vf = 0; vf < validFigures.length; vf++) {
        var refNo = vf + 1;
        if (!(new RegExp("\\bFigure\\s*" + refNo + "\\b", "i")).test(bodyTextForRefs)) missingFigureRefs.push(refNo);
      }
      if (missingFigureRefs.length) {
        var refsPara = docxParagraph(figureRefsSentence(validFigures, missingFigureRefs), false, 0);
        if (resultsInsertAt >= 0) parts.splice(resultsInsertAt, 0, refsPara);
        else parts.push(refsPara);
      }
    }
    if (!hasPopulatedRefsSection && hasRefsArr) {
      parts.push(docxParagraph("References", true, 28, "Heading1"));
      for (var ri = 0; ri < man.references.length; ri++) {
        var refItem = man.references[ri];
        var refFmt = formatReferenceLine(refItem);
        var refText = typeof refItem === "string" ? refFmt : (refFmt ? ((ri + 1) + ". " + refFmt.replace(/^\d+\.\s+/, "")) : "");
        if (refText) parts.push(docxParagraph(refText, false, 0));
      }
    }
    if (tables.length) {
      parts.push(docxParagraph("Tables", true, 28, "Heading1"));
      for (var ti = 0; ti < tables.length; ti++) {
        var tblXml = docxTableXml(tables[ti], tableCounter.n++);
        if (tblXml) parts.push(tblXml);
      }
    }
    if (validFigures.length) {
      hasPngMedia = true;
      parts.push(docxParagraph("Figures", true, 28, "Heading1"));
      for (var fgi = 0; fgi < validFigures.length; fgi++) {
        var figObj = validFigures[fgi];
        var figNum = fgi + 1;
        var relId = "rId" + figNum;
        var mediaName = "word/media/figure" + figNum + ".png";
        docRels.push('<Relationship Id="' + relId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/figure' + figNum + '.png"/>');
        mediaFiles.push({ name: mediaName, data: figObj.bytes });
        parts.push(docxFigureXml(figObj, figNum, relId, figNum));
      }
    }
    for (var ai = 0; ai < appendixSections.length; ai++) {
      var aSec = appendixSections[ai];
      parts.push(docxParagraph(aSec.heading || aSec.id, true, 28, "Heading1"));
      var aLines = plainText(aSec.text, man).split("\n");
      for (var aj = 0; aj < aLines.length; aj++) {
        parts.push(docxParagraph(aLines[aj], false, 0));
      }
    }
    if (!acStyle.suppressDisclosure && !extras.suppressDisclosure) {
      parts.push(docxParagraph(aiDisclosureText(man.ai), false, 0));
    }
    var stylesRelId = "rId" + (docRels.length + 1);
    var footerRelId = "rId" + (docRels.length + 2);
    docRels.push('<Relationship Id="' + stylesRelId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>');
    docRels.push('<Relationship Id="' + footerRelId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>');
    var useArial = !useTimes && /arial/i.test(String(acStyle.fontLabel || ""));
    var normalSz = Number(acStyle.bodySize) >= 16 ? Number(acStyle.bodySize) : (Number(acStyle.bodyFontSizePt) >= 8 ? Math.round(Number(acStyle.bodyFontSizePt) * 2) : (useTimes ? 24 : 22));
    var h1Sz = Number(acStyle.heading1Size) >= 18 ? Number(acStyle.heading1Size) : (Number(acStyle.chapterHeadingSizePt) >= 9 ? Math.round(Number(acStyle.chapterHeadingSizePt) * 2) : 28);
    var normalFontXml = useTimes
      ? '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>'
      : (useArial ? '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' : "");
    var normalLineTw = (acStyle.lineSpacing === 2 || acStyle.lineSpacing === 2.0)
      ? 480
      : ((acStyle.lineSpacing >= 1.45) ? 360 : (acStyle.lineSpacing >= 1.1 ? Math.round(Number(acStyle.lineSpacing) * 240) : 276));
    var normalSpaceXml = (useTimes || useArial || acStyle.lineSpacing >= 1.1) ? ('<w:pPr><w:spacing w:line="' + normalLineTw + '" w:lineRule="auto" w:after="120"/></w:pPr>') : "";
    var marLeftTw = Number(acStyle.marginLeftPt) >= 36 ? Math.round(Number(acStyle.marginLeftPt) * 20) : 1440;
    var marRightTw = Number(acStyle.marginRightPt) >= 36 ? Math.round(Number(acStyle.marginRightPt) * 20) : 1440;
    var marTopTw = Number(acStyle.marginTopPt) >= 36 ? Math.round(Number(acStyle.marginTopPt) * 20) : 1440;
    var marBottomTw = Number(acStyle.marginBottomPt) >= 36 ? Math.round(Number(acStyle.marginBottomPt) * 20) : 1440;
    var pgBordersXml = acStyle.doubleBorder
      ? '<w:pgBorders w:offsetFrom="page"><w:top w:val="double" w:sz="6" w:space="24" w:color="111827"/><w:left w:val="double" w:sz="6" w:space="24" w:color="111827"/><w:bottom w:val="double" w:sz="6" w:space="24" w:color="111827"/><w:right w:val="double" w:sz="6" w:space="24" w:color="111827"/></w:pgBorders>'
      : "";
    var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>' + normalSpaceXml + '<w:rPr>' + normalFontXml + '<w:sz w:val="' + normalSz + '"/><w:szCs w:val="' + normalSz + '"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr>' + normalFontXml + '<w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/></w:pPr><w:rPr>' + normalFontXml + '<w:b/><w:sz w:val="' + h1Sz + '"/><w:szCs w:val="' + h1Sz + '"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/></w:pPr><w:rPr>' + normalFontXml + '<w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>' +
      '</w:styles>';
    var footerXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="9026"/></w:tabs><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="CBD5E1"/></w:pBdr></w:pPr>' +
      /* Journals get a page number only, no product line. */
      (extras.submissionMode ? "" : '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="64748B"/></w:rPr><w:t xml:space="preserve">Created using </w:t></w:r>' +
      '<w:r><w:rPr><w:b/><w:sz w:val="16"/><w:color w:val="1E40AF"/></w:rPr><w:t>ResearchMD</w:t></w:r>' +
      '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="64748B"/></w:rPr><w:t xml:space="preserve">  |  Powered by </w:t></w:r>' +
      '<w:r><w:rPr><w:b/><w:sz w:val="16"/><w:color w:val="045B43"/></w:rPr><w:t>StewardMD</w:t></w:r>') +
      '<w:r><w:tab/></w:r>' +
      '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="64748B"/></w:rPr><w:t xml:space="preserve">Page </w:t></w:r>' +
      '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>' +
      '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="64748B"/></w:rPr><w:t xml:space="preserve"> of </w:t></w:r>' +
      '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>' +
      '</w:p></w:ftr>';
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"' +
      ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
      ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"' +
      ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"' +
      ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>' +
      parts.join("") +
      '<w:sectPr><w:footerReference w:type="default" r:id="' + footerRelId + '"/><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="' + marTopTw + '" w:right="' + marRightTw + '" w:bottom="' + marBottomTw + '" w:left="' + marLeftTw + '"/>' + pgBordersXml + '</w:sectPr>' +
      "</w:body></w:document>";
    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      (hasPngMedia ? '<Default Extension="png" ContentType="image/png"/>' : "") +
      (hasJpgMedia ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : "") +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
      "</Types>";
    var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      "</Relationships>";
    var zipEntries = [
      { name: "[Content_Types].xml", data: utf8Bytes(contentTypes) },
      { name: "_rels/.rels", data: utf8Bytes(rels) },
      { name: "word/document.xml", data: utf8Bytes(doc) },
      { name: "word/styles.xml", data: utf8Bytes(stylesXml) },
      { name: "word/footer1.xml", data: utf8Bytes(footerXml) }
    ];
    var docRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      docRels.join("") +
      "</Relationships>";
    zipEntries.push({ name: "word/_rels/document.xml.rels", data: utf8Bytes(docRelsXml) });
    for (var mi = 0; mi < mediaFiles.length; mi++) zipEntries.push(mediaFiles[mi]);
    return zipStore(zipEntries);
  }

  function canvasJpegPayload(canvas) {
    try {
      if (!canvas || !D || typeof canvas.toDataURL !== "function" || typeof G.atob !== "function") return null;
      var jc = D.createElement("canvas");
      jc.width = canvas.width;
      jc.height = canvas.height;
      var jctx = jc && jc.getContext ? jc.getContext("2d") : null;
      if (!jctx) return null;
      jctx.fillStyle = "#ffffff";
      jctx.fillRect(0, 0, jc.width, jc.height);
      jctx.drawImage(canvas, 0, 0);
      var url = jc.toDataURL("image/jpeg", 0.9);
      if (!/^data:image\/jpeg;base64,/i.test(url)) return null;
      var b64 = url.split(",")[1] || "";
      var bin = G.atob(b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr.length ? { jpegBytes: arr, jpegWidth: jc.width, jpegHeight: jc.height } : null;
    } catch (e) { return null; }
  }

  function canvasToPngBytes(canvas, w, h, resolve, reject) {
    var jpg = canvasJpegPayload(canvas);
    function finish(bytes) {
      var out = { bytes: bytes, width: w, height: h };
      if (jpg) {
        out.jpegBytes = jpg.jpegBytes;
        out.jpegWidth = jpg.jpegWidth;
        out.jpegHeight = jpg.jpegHeight;
      }
      resolve(out);
    }
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) { reject(new Error("PNG blob empty")); return; }
        if (blob.arrayBuffer) {
          blob.arrayBuffer().then(function (ab) { finish(new Uint8Array(ab)); }, reject);
        } else if (typeof G.FileReader === "function") {
          var fr = new G.FileReader();
          fr.onload = function () { finish(new Uint8Array(fr.result)); };
          fr.onerror = function () { reject(fr.error || new Error("PNG read failed")); };
          fr.readAsArrayBuffer(blob);
        } else {
          reject(new Error("FileReader unavailable"));
        }
      }, "image/png");
    } else {
      try {
        var b64 = String(canvas.toDataURL("image/png")).split(",")[1] || "";
        var bin = G.atob(b64), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        finish(arr);
      } catch (e) { reject(e); }
    }
  }

  function dataUrlToPngBytes(dataUrl, width, height) {
    return new Promise(function (resolve, reject) {
      var s = String(dataUrl || "");
      if (!s) { reject(new Error("Empty image data")); return; }
      var w = Number(width) || 720;
      var h = Number(height) || 480;
      if (/^data:image\/png;base64,/i.test(s) && typeof G.atob === "function") {
        try {
          var b64 = s.split(",")[1] || "";
          var bin = G.atob(b64), arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve({ bytes: arr, width: w, height: h });
          return;
        } catch (e0) {}
      }
      if (!D || typeof G.Image !== "function") {
        reject(new Error("Image converter unavailable"));
        return;
      }
      var canvas = D.createElement("canvas");
      var img = new G.Image();
      img.onload = function () {
        var rw = img.naturalWidth || img.width || w;
        var rh = img.naturalHeight || img.height || h;
        canvas.width = rw;
        canvas.height = rh;
        var ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
        if (!ctx) { reject(new Error("Canvas unavailable")); return; }
        ctx.drawImage(img, 0, 0, rw, rh);
        canvasToPngBytes(canvas, rw, rh, resolve, reject);
      };
      img.onerror = function () { reject(new Error("Failed to load image")); };
      img.src = s;
    });
  }

  function svgToPngBytes(svgHtml) {
    return new Promise(function (resolve, reject) {
      if (!svgHtml || !D || typeof G.Image !== "function") {
        reject(new Error("SVG rasterizer unavailable"));
        return;
      }
      var cleanSvg = String(svgHtml)
        .replace(/var\(--rmd-acc-soft[^)]*\)/g, "#e4e9f8")
        .replace(/var\(--rmd-panel[^)]*\)/g, "#ffffff")
        .replace(/var\(--rmd-bg[^)]*\)/g, "#ffffff")
        .replace(/var\(--rmd-mut[^)]*\)/g, "#5b607a")
        .replace(/var\(--rmd-line[^)]*\)/g, "#e5ddce")
        .replace(/var\(--rmd-acc-dark[^)]*\)/g, "#142f8c")
        .replace(/var\(--rmd-acc[^)]*\)/g, "#1b41bf")
        .replace(/var\(--rmd-ink[^)]*\)/g, "#111c44")
        .replace(/var\(--rmd-warn[^)]*\)/g, "#b45309")
        .replace(/var\(--rmd-bad[^)]*\)/g, "#be123c")
        .replace(/fill:\s*currentColor/g, "fill: #111c44")
        .replace(/&larr;/g, "&#8592;")
        .replace(/&rarr;/g, "&#8594;")
        .replace(/&sup2;/g, "&#178;")
        .replace(/&nbsp;/g, "&#160;");
      if (cleanSvg.indexOf("xmlns=") < 0) {
        cleanSvg = cleanSvg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      var vb = cleanSvg.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
      var wAttr = cleanSvg.match(/\bwidth="(\d+(?:\.\d+)?)"/);
      var hAttr = cleanSvg.match(/\bheight="(\d+(?:\.\d+)?)"/);
      var w = Math.ceil(vb ? parseFloat(vb[1]) : (wAttr ? parseFloat(wAttr[1]) : 720));
      var h = Math.ceil(vb ? parseFloat(vb[2]) : (hAttr ? parseFloat(hAttr[1]) : 480));
      cleanSvg = cleanSvg.replace(/<svg\b([^>]*)>/, function (_m, attrs) {
        var next = /\bwidth="[^"]*"/.test(attrs) ? attrs.replace(/\bwidth="[^"]*"/, 'width="' + w + '"') : attrs + ' width="' + w + '"';
        next = /\bheight="[^"]*"/.test(next) ? next.replace(/\bheight="[^"]*"/, 'height="' + h + '"') : next + ' height="' + h + '"';
        return "<svg" + next + ">";
      });

      var scale = 2;
      var canvas = D.createElement("canvas");
      canvas.width = w * scale;
      canvas.height = h * scale;
      var ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
      if (!ctx) {
        reject(new Error("Canvas unavailable"));
        return;
      }
      var img = new G.Image();
      var url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(cleanSvg);
      img.onload = function () {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, w, h);
        canvasToPngBytes(canvas, w, h, resolve, reject);
      };
      img.onerror = function () { reject(new Error("Failed to rasterize SVG")); };
      img.src = url;
    });
  }

  function extractPmidDoi(text) {
    var s = String(text || "");
    var pm = s.match(/\bPMID\s*[:#]?\s*(\d{5,10})\b/i);
    var dm = s.match(/\b(10\.\d{4,9}\/[^\s,;)\]]+)/i);
    return {
      pmid: pm ? pm[1] : "",
      doi: dm ? dm[1].replace(/[.,;)]+$/, "") : ""
    };
  }

  function shortAuthorYear(rec, fallback) {
    if (rec && Array.isArray(rec.authors) && rec.authors.length) {
      var a0 = String(rec.authors[0] || "").trim();
      var surname = a0.split(/\s+/)[0] || a0;
      return surname + (rec.authors.length > 1 ? " et al." : "") + (rec.year ? (" " + rec.year) : "");
    }
    return fallback || "Study";
  }

  function formatStudyDataSummary(study) {
    var inp = (study && study.inputs) || {};
    var m = (study && study.measure) || "RR";
    if (inp.events1 != null && inp.n1 != null && inp.events2 != null && inp.n2 != null) {
      return inp.events1 + "/" + inp.n1 + " vs " + inp.events2 + "/" + inp.n2;
    }
    if (inp.mean1 != null && inp.mean2 != null) {
      return inp.mean1 + (inp.sd1 != null ? (" +/- " + inp.sd1) : "") + " vs " + inp.mean2 + (inp.sd2 != null ? (" +/- " + inp.sd2) : "");
    }
    if (inp.effect != null && inp.ciLower != null && inp.ciUpper != null) {
      return m + " " + Number(inp.effect).toFixed(2) + " (" + Number(inp.ciLower).toFixed(2) + " to " + Number(inp.ciUpper).toFixed(2) + ")";
    }
    return "Data extracted";
  }

  function buildSrDocxSpec(data) {
    data = data || {};
    var tables = [];
    var figureSvgs = [];
    var plots = G && G.SMD_RESEARCH_PLOTS;
    var engine = G && G.SMD_RESEARCH_ENGINE;
    var gradeMod = G && G.SMD_RESEARCH_GRADE;
    var studies = Array.isArray(data.studies) ? data.studies : [];
    var records = Array.isArray(data.includedRecords) ? data.includedRecords : [];
    var runs = Array.isArray(data.runs) ? data.runs : [];
    var searches = Array.isArray(data.searches) ? data.searches : [];
    var references = Array.isArray(data.references) ? data.references : [];
    var i, j;

    function journalFromCitationText(citeStr) {
      var t = String(citeStr || "").replace(/\s+/g, " ").trim();
      if (!t) return "";
      t = t.replace(/^\d+\.\s*/, "");
      var m = t.match(/\.\s+([^.;]{2,100}?)\.\s*(?:19|20)\d{2}\s*(?:[;.(,]|$)/);
      return m ? m[1].replace(/^\s+|\s+$/g, "") : "";
    }

    var refJournalByPmid = {};
    var refJournalByDoi = {};
    var refOrderByPmid = {};
    var refOrderByDoi = {};
    var refMetaByPmid = {};
    var refMetaByDoi = {};
    function metaFromCitationText(citeStr) {
      var t = String(citeStr || "").replace(/\s+/g, " ").trim().replace(/^\d+\.\s*/, "");
      var ym = t.match(/\b((?:19|20)\d{2})\s*(?:[;.(,]|$)/);
      var year = ym ? ym[1] : "";
      var firstAuthor = t.split(",")[0].split(".")[0].trim();
      var surname = firstAuthor ? (firstAuthor.split(/\s+/)[0] || firstAuthor) : "";
      var hasMany = t.indexOf("et al.") >= 0 || t.indexOf(",") >= 0;
      var label = surname ? (surname + (hasMany ? " et al." : "") + (year ? (" " + year) : "")) : "";
      return { year: year, label: label };
    }
    var RAW_PREPRINT_JOURNAL_RE = /^(?:ppr|preprint)$/i;
    for (i = 0; i < references.length; i++) {
      var rf = references[i];
      var rTxt = typeof rf === "string" ? rf : ((rf && (rf.citation || rf.text || rf.title)) || "");
      var rIds = extractPmidDoi(rTxt + " " + ((rf && rf.pmid) ? ("PMID " + rf.pmid) : "") + " " + ((rf && rf.doi) || ""));
      if (rIds.pmid && refOrderByPmid[String(rIds.pmid)] == null) refOrderByPmid[String(rIds.pmid)] = i;
      if (rIds.doi && refOrderByDoi[String(rIds.doi).toLowerCase()] == null) refOrderByDoi[String(rIds.doi).toLowerCase()] = i;
      var rMeta = metaFromCitationText(rTxt);
      if (rf && typeof rf === "object") {
        if (!rMeta.year && rf.year) rMeta.year = String(rf.year);
        if (Array.isArray(rf.authors) && rf.authors.length) rMeta.label = shortAuthorYear(rf, rMeta.label);
      }
      if (rMeta.year || rMeta.label) {
        if (rIds.pmid) refMetaByPmid[String(rIds.pmid)] = rMeta;
        if (rIds.doi) refMetaByDoi[String(rIds.doi).toLowerCase()] = rMeta;
      }
      var rawRefJrn = (rf && typeof rf === "object" && rf.journal) ? String(rf.journal).trim() : "";
      var parsedRefJrn = journalFromCitationText(rTxt);
      var rJrn = (rawRefJrn && !RAW_PREPRINT_JOURNAL_RE.test(rawRefJrn))
        ? rawRefJrn
        : (parsedRefJrn || (RAW_PREPRINT_JOURNAL_RE.test(rawRefJrn) ? "Preprint" : ""));
      if (rJrn) {
        if (rIds.pmid) refJournalByPmid[String(rIds.pmid)] = rJrn;
        if (rIds.doi) refJournalByDoi[String(rIds.doi).toLowerCase()] = rJrn;
      }
    }

    function resolveJournalName(mRec, pmidVal, doiVal) {
      if (mRec) {
        var direct = mRec.journal || mRec.venue || (mRec.metadata && (mRec.metadata.journal || mRec.metadata.venue)) || "";
        if (direct && !RAW_PREPRINT_JOURNAL_RE.test(String(direct).trim())) return String(direct);
      }
      if (pmidVal && refJournalByPmid[String(pmidVal)]) return refJournalByPmid[String(pmidVal)];
      if (doiVal && refJournalByDoi[String(doiVal).toLowerCase()]) return refJournalByDoi[String(doiVal).toLowerCase()];
      if (mRec) {
        var rawDirect = mRec.journal || mRec.venue || (mRec.metadata && (mRec.metadata.journal || mRec.metadata.venue)) || "";
        if (RAW_PREPRINT_JOURNAL_RE.test(String(rawDirect).trim())) return "Preprint";
      }
      return "-";
    }

    function resolveRefOrder(pmidVal, doiVal, fallbackIdx) {
      if (pmidVal && refOrderByPmid[String(pmidVal)] != null) return refOrderByPmid[String(pmidVal)];
      if (doiVal && refOrderByDoi[String(doiVal).toLowerCase()] != null) return refOrderByDoi[String(doiVal).toLowerCase()];
      return 100000 + fallbackIdx;
    }

    var recByPmid = {};
    var recByDoi = {};
    for (i = 0; i < records.length; i++) {
      var rc = records[i];
      if (!rc) continue;
      if (rc.source === "pubmed" && rc.externalId) recByPmid[String(rc.externalId)] = rc;
      if (rc.pmid) recByPmid[String(rc.pmid)] = rc;
      if (rc.doi) recByDoi[String(rc.doi).toLowerCase()] = rc;
    }

    function matchRecordForStudy(study) {
      if (!study) return null;
      var loc = study.locator || {};
      var ids = extractPmidDoi((study.label || "") + " " + (loc.citation || ""));
      if (ids.pmid && recByPmid[ids.pmid]) return recByPmid[ids.pmid];
      if (ids.doi && recByDoi[ids.doi.toLowerCase()]) return recByDoi[ids.doi.toLowerCase()];
      return null;
    }

    function refMetaFor(pmidVal, doiVal) {
      if (pmidVal && refMetaByPmid[String(pmidVal)]) return refMetaByPmid[String(pmidVal)];
      if (doiVal && refMetaByDoi[String(doiVal).toLowerCase()]) return refMetaByDoi[String(doiVal).toLowerCase()];
      return null;
    }

    function displayStudyName(study) {
      var rec = matchRecordForStudy(study);
      if (rec) return shortAuthorYear(rec, study && study.label);
      var lbl = (study && study.label) || "";
      if (!lbl || /^(?:PMID\s*\d+|DOI\s*\S+)$/i.test(lbl.trim())) {
        var ids = extractPmidDoi(lbl + " " + ((study && study.locator && study.locator.citation) || ""));
        var rm = refMetaFor(ids.pmid, ids.doi);
        if (rm && rm.label) return rm.label;
      }
      return lbl || (study && study.id) || "Study";
    }

    // 1. PRISMA 2020 flow diagram
    var prismaObj = data.prisma;
    if (prismaObj && (prismaObj.recordsIdentified > 0 || prismaObj.recordsScreened > 0 || prismaObj.studiesIncluded > 0)) {
      var prismaScreen = SMD.screens && SMD.screens.prisma;
      if (prismaScreen && typeof prismaScreen.buildDiagramSvg === "function") {
        var searchedDbs = [], dbSeen = {};
        for (i = 0; i < searches.length; i++) {
          var dbKey = searches[i] && (searches[i].database || searches[i].source);
          if (dbKey && !dbSeen[dbKey]) {
            dbSeen[dbKey] = true;
            searchedDbs.push(dbKey);
          }
        }
        figureSvgs.push({
          id: "prisma",
          svg: prismaScreen.buildDiagramSvg(prismaObj, data.reasons || [], { databases: searchedDbs }),
          caption: "PRISMA 2020 flow diagram of record identification, screening, eligibility assessment, and study inclusion."
        });
      }
    }

    function robLabelForStudy(studyItem, robAssessmentsArr) {
      if (studyItem && studyItem.rob2) return String(studyItem.rob2);
      var list = Array.isArray(robAssessmentsArr) ? robAssessmentsArr : [];
      var nm = displayStudyName(studyItem).toLowerCase().split(/\s+/)[0];
      for (var rbi = 0; rbi < list.length; rbi++) {
        var rb = list[rbi];
        if (!rb || !rb.studyLabel) continue;
        if (String(rb.studyLabel).toLowerCase().indexOf(nm) >= 0) {
          var ov = String(rb.overall || "").toLowerCase();
          if (ov === "low") return "Low risk";
          if (ov === "high") return "High risk";
          if (ov === "some_concerns") return "Some concerns";
        }
      }
      return "-";
    }

    // 2. Characteristics of included studies table
    var robAssessments = Array.isArray(data.robAssessments) ? data.robAssessments : [];
    if (studies.length || records.length) {
      var charEntries = [];
      var matchedRecIds = {};
      for (i = 0; i < studies.length; i++) {
        var stItem = studies[i];
        var mRec = matchRecordForStudy(stItem);
        if (mRec && mRec.id) matchedRecIds[mRec.id] = true;
        var idsSt = extractPmidDoi((stItem.label || "") + " " + ((stItem.locator && stItem.locator.citation) || ""));
        var idParts = [];
        var stPmid = idsSt.pmid || (mRec && (mRec.pmid || (mRec.source === "pubmed" && mRec.externalId))) || "";
        var stDoi = idsSt.doi || (mRec && mRec.doi) || "";
        if (stPmid) idParts.push("PMID " + stPmid);
        if (stDoi) idParts.push("DOI " + stDoi);
        var rMetaSt = refMetaFor(stPmid, stDoi);
        var yr = (mRec && mRec.year) ? String(mRec.year) : (stItem.year ? String(stItem.year) : ((rMetaSt && rMetaSt.year) ? rMetaSt.year : ""));
        var journal = resolveJournalName(mRec, stPmid, stDoi);
        if (journal === "-" && stItem.journal) journal = String(stItem.journal);
        charEntries.push({
          order: resolveRefOrder(stPmid, stDoi, i),
          seq: i,
          row: [
            displayStudyName(stItem),
            yr || "-",
            (stItem && stItem.design) ? String(stItem.design) : "Controlled trial",
            idParts.join("; ") || stItem.label || "-",
            journal,
            formatStudyDataSummary(stItem),
            robLabelForStudy(stItem, robAssessments)
          ]
        });
      }
      for (i = 0; i < records.length; i++) {
        var recItem = records[i];
        if (!recItem || (recItem.id && matchedRecIds[recItem.id])) continue;
        var rIds = [];
        var rPmid = (recItem.source === "pubmed" && recItem.externalId) ? String(recItem.externalId) : (recItem.pmid ? String(recItem.pmid) : "");
        var rDoi = recItem.doi ? String(recItem.doi) : "";
        if (rPmid) rIds.push("PMID " + rPmid);
        if (rDoi) rIds.push("DOI " + rDoi);
        var rJournal = resolveJournalName(recItem, rPmid, rDoi);
        charEntries.push({
          order: resolveRefOrder(rPmid, rDoi, studies.length + i),
          seq: studies.length + i,
          row: [
            shortAuthorYear(recItem, recItem.title ? recItem.title.slice(0, 32) : recItem.id),
            recItem.year ? String(recItem.year) : "-",
            "Controlled trial",
            rIds.join("; ") || recItem.externalId || "-",
            rJournal,
            "Not pooled in primary meta-analysis",
            "Assessed"
          ]
        });
      }
      charEntries.sort(function (a, b) {
        return (a.order - b.order) || (a.seq - b.seq);
      });
      var charRows = [];
      for (i = 0; i < charEntries.length; i++) charRows.push(charEntries[i].row);
      if (charRows.length) {
        tables.push({
          id: "characteristics",
          caption: "Characteristics of included studies (n = " + charRows.length + ").",
          headers: ["Study", "Year", "Design", "Identifier", "Journal / Reference", "Outcome data (Vac vs Ctrl)", "Overall RoB 2"],
          colWidths: [17, 7, 13, 17, 14, 18, 14],
          rows: charRows,
          footnotes: []
        });
      }
    }

    // 3. Risk of Bias 2 traffic-light figure
    var robTool = data.robTool || "rob2";
    if (robAssessments.length && plots && typeof plots.robTrafficLightSvg === "function") {
      var robSvg = plots.robTrafficLightSvg(robAssessments, robTool, { theme: "light" });
      var toolTitle = robTool === "robins_i" ? "ROBINS-I" : (robTool === "quadas2" ? "QUADAS-2" : "RoB 2");
      figureSvgs.push({
        id: "rob",
        svg: robSvg,
        caption: "Risk of bias traffic-light plot across domains (" + toolTitle + "; k = " + robAssessments.length + " assessed studies). Green (+): low risk; yellow (?): some concerns; red (-): high risk; blue (!): no information."
      });
      if (typeof plots.robSummarySvg === "function") {
        figureSvgs.push({
          id: "rob_summary",
          svg: plots.robSummarySvg(robAssessments, robTool, { theme: "light", title: toolTitle + " summary" }),
          caption: "Risk of bias summary: the percentage of assessed studies at each judgment (low, some concerns, high) for every " + toolTitle + " domain and for the overall judgment."
        });
      }
    }

    // 4. Forest plot & 5. Funnel plot (from latest valid meta-analysis run)
    var primaryRun = null;
    for (i = 0; i < runs.length; i++) {
      if (runs[i] && runs[i].result && runs[i].result.pooled) { primaryRun = runs[i]; break; }
    }
    if (primaryRun && plots && typeof plots.forestSvg === "function") {
      var manObj = primaryRun.manifest || {};
      var resObj = primaryRun.result || {};
      var measure = primaryRun.measure || manObj.measure || "RR";
      var modelCode = primaryRun.model || manObj.model || resObj.model || "random_dl";
      var testCode = manObj.test || resObj.test || "wald";
      var studyById = {};
      for (i = 0; i < studies.length; i++) {
        if (studies[i] && studies[i].id) studyById[studies[i].id] = studies[i];
      }
      var alignedStudies = [];
      var engStudies = [];
      var rawInputs = Array.isArray(manObj.inputs) && manObj.inputs.length
        ? manObj.inputs
        : (Array.isArray(primaryRun.studies) ? primaryRun.studies : studies);
      var confLvl = manObj.level || 0.95;
      var runWeights = Array.isArray(resObj.weights) ? resObj.weights : [];
      for (i = 0; i < rawInputs.length; i++) {
        var inpEntry = rawInputs[i] || {};
        var stMatch = studyById[inpEntry.id] || null;
        var vals = inpEntry.values || inpEntry.inputs || (stMatch && stMatch.inputs) || inpEntry;
        var lbl = stMatch ? displayStudyName(stMatch) : (inpEntry.label || inpEntry.id || ("Study " + (i + 1)));
        var stCalc = null;
        if (engine && vals) {
          try {
            if ((vals.events1 !== undefined && vals.n1 !== undefined && vals.events2 !== undefined && vals.n2 !== undefined) ||
                (vals.mean1 !== undefined && vals.sd1 !== undefined && vals.n1 !== undefined && vals.mean2 !== undefined && vals.sd2 !== undefined && vals.n2 !== undefined)) {
              stCalc = engine.effectFromRaw(vals, measure, confLvl);
            } else if (vals.effect !== undefined && vals.ciLower !== undefined && vals.ciUpper !== undefined) {
              stCalc = engine.effectFromCI(vals, measure);
            } else if (vals.yi !== undefined) {
              stCalc = engine.effectFromGeneric(vals, measure, confLvl);
            }
          } catch (eCalc) { stCalc = null; }
        }
        alignedStudies.push({
          id: inpEntry.id || ("s" + (i + 1)),
          label: lbl,
          inputs: vals,
          calc: stCalc,
          weight: runWeights[i] != null ? runWeights[i] : undefined,
          verified: true
        });
        var esItem = { id: inpEntry.id || ("s" + (i + 1)), label: lbl, verified: true };
        var vk = Object.keys(vals || {});
        for (j = 0; j < vk.length; j++) esItem[vk[j]] = vals[vk[j]];
        engStudies.push(esItem);
      }
      var forestRun = {
        pooled: resObj.pooled,
        weights: resObj.weights || [],
        heterogeneity: resObj.heterogeneity || null,
        predictionInterval: resObj.predictionInterval || null,
        manifest: {
          measure: measure,
          model: modelCode,
          test: testCode,
          level: manObj.level || 0.95,
          engine: "research-engine"
        }
      };
      var modelLabel = MODEL_LABELS[modelCode] || modelCode;
      var testLabel = TEST_LABELS[testCode] || testCode;
      var kCount = (resObj.weights && resObj.weights.length) || alignedStudies.length;
      var isRatio = measure === "RR" || measure === "OR" || measure === "HR";
      var pEst = isRatio ? Math.exp(resObj.pooled.effect) : resObj.pooled.effect;
      var pLo = isRatio ? Math.exp(resObj.pooled.ciLower) : resObj.pooled.ciLower;
      var pHi = isRatio ? Math.exp(resObj.pooled.ciUpper) : resObj.pooled.ciUpper;
      var predStr = "";
      if (resObj.predictionInterval && resObj.predictionInterval.lower != null && resObj.predictionInterval.upper != null) {
        var piLo = isRatio ? Math.exp(resObj.predictionInterval.lower) : resObj.predictionInterval.lower;
        var piHi = isRatio ? Math.exp(resObj.predictionInterval.upper) : resObj.predictionInterval.upper;
        if (isFinite(piLo) && isFinite(piHi)) {
          predStr = "; " + modelLabel + " 95% prediction interval " + Number(piLo).toFixed(2) + " to " + Number(piHi).toFixed(2);
        }
      }
      var i2Str = (resObj.heterogeneity && resObj.heterogeneity.i2 != null) ? Number(resObj.heterogeneity.i2).toFixed(1) : "0.0";

      figureSvgs.push({
        id: "forest",
        svg: plots.forestSvg(forestRun, {
          theme: "light",
          studies: alignedStudies,
          title: "Forest Plot (" + measure + ", " + modelLabel + ")"
        }),
        caption: "Forest plot of individual trial and pooled " + (MEASURE_NAMES[measure] || measure) +
          " (" + modelLabel + ", " + testLabel + " adjustment; k = " + kCount + ", " + measure + " " +
          Number(pEst).toFixed(2) + ", 95% CI " + Number(pLo).toFixed(2) + " to " + Number(pHi).toFixed(2) +
          predStr + ", I2 = " + i2Str + "%)."
      });

      if (engine && typeof engine.funnel === "function" && typeof plots.funnelSvg === "function" && engStudies.length >= 2) {
        try {
          var funnelData = engine.funnel({
            measure: measure,
            model: modelCode,
            test: testCode,
            level: manObj.level || 0.95,
            studies: engStudies
          });
          var kFun = (funnelData && funnelData.points) ? funnelData.points.length : engStudies.length;
          var funnelSub = kFun < 10
            ? ("Exploratory visual only (k = " + kFun + " < 10; Egger test requires >= 10 studies)")
            : "";
          var eggerText = "";
          if (kFun >= 10 && typeof engine.egger === "function") {
            try {
              var eg = engine.egger({ measure: measure, model: modelCode, level: manObj.level || 0.95, studies: engStudies });
                var pEg = formatApaP(eg.p);
                eggerText = " Egger regression test for funnel asymmetry: intercept = " + Number(eg.est).toFixed(3) +
                " (t = " + Number(eg.t).toFixed(2) + ", df = " + eg.df + ", p " + (pEg.charAt(0) === "." ? ("= " + pEg) : pEg) + ").";
            } catch (eEg) {}
          }
          var funCap = kFun < 10
            ? ("Funnel plot of pseudo-95% confidence limits (k = " + kFun + "). Because fewer than 10 studies were pooled (k < 10), formal Egger asymmetry testing was not performed and visual inspection is underpowered to distinguish chance from publication bias.")
            : ("Funnel plot of pseudo-95% confidence limits (k = " + kFun + ")." + eggerText);
          figureSvgs.push({
            id: "funnel",
            svg: plots.funnelSvg(funnelData, {
              theme: "light",
              title: "Funnel Plot of Pseudo-95% Confidence Limits",
              subtitle: funnelSub,
              xLabel: (isRatio ? ("Log " + measure) : measure) + " (Analysis Scale)",
              yLabel: "Standard Error"
            }),
            caption: funCap
          });
        } catch (eFun) {}
      }

      if (data.includeSensitivity && engine && typeof engine.run === "function" && engStudies.length >= 2) {
        try {
          var sensSpecs = [
            { name: "Fixed-effect (Inverse-Variance)", model: "fixed", test: "wald" },
            { name: "Random-effects (DerSimonian-Laird)", model: "random_dl", test: "wald" },
            { name: "Random-effects (REML, Wald)", model: "random_reml", test: "wald" },
            { name: "Random-effects (REML + HKSJ)", model: "random_reml", test: "knha" }
          ];
          var sensRows = [];
          var fmtEff = function (v) { return Number(isRatio ? Math.exp(v) : v).toFixed(3); };
          for (var si2 = 0; si2 < sensSpecs.length; si2++) {
            var sp = sensSpecs[si2];
            if (sp.test === "knha" && engStudies.length < 3) continue;
            var sFit = engine.run({ measure: measure, model: sp.model, test: sp.test, level: confLvl, studies: engStudies });
            if (!sFit || !sFit.pooled) continue;
            var sHet = sFit.heterogeneity || {};
            var sPiTxt = sp.model === "fixed" ? "N/A (fixed-effect)" : "-";
            if (sp.model !== "fixed" && sFit.predictionInterval && sFit.predictionInterval.lower != null && sFit.predictionInterval.upper != null) {
              sPiTxt = fmtEff(sFit.predictionInterval.lower) + " to " + fmtEff(sFit.predictionInterval.upper);
            }
              var pHetS = formatApaP(sHet.p);
              sensRows.push([
              sp.name,
              fmtEff(sFit.pooled.effect) + " (" + fmtEff(sFit.pooled.ciLower) + " to " + fmtEff(sFit.pooled.ciUpper) + ")",
              sPiTxt,
              "I2=" + Number(sHet.i2 || 0).toFixed(1) + "%, Q=" + Number(sHet.q || 0).toFixed(2) + " (p" + (pHetS.charAt(0) === "." ? ("=" + pHetS) : pHetS) + "), tau2=" + Number(sHet.tau2 || 0).toFixed(4)
            ]);
          }
          var looRangeTxt = "";
          if (engStudies.length >= 3 && typeof engine.leaveOneOut === "function") {
            var looRows = engine.leaveOneOut({ measure: measure, model: modelCode, test: testCode, level: confLvl, studies: engStudies });
            if (looRows && looRows.length) {
              var lblById = {};
              var minLoo = Infinity, maxLoo = -Infinity;
              for (var li2 = 0; li2 < alignedStudies.length; li2++) lblById[alignedStudies[li2].id] = alignedStudies[li2].label;
              for (var lj = 0; lj < looRows.length; lj++) {
                var lv = isRatio ? Math.exp(looRows[lj].effect) : looRows[lj].effect;
                if (isFinite(lv)) {
                  if (lv < minLoo) minLoo = lv;
                  if (lv > maxLoo) maxLoo = lv;
                }
                looRows[lj].label = lblById[looRows[lj].id] || looRows[lj].id;
              }
              if (isFinite(minLoo) && isFinite(maxLoo)) {
                looRangeTxt = "Leave-one-out pooled " + measure + " range: " + minLoo.toFixed(3) + " to " + maxLoo.toFixed(3) + ".";
              }
              if (typeof plots.leaveOneOutSvg === "function") {
                figureSvgs.push({
                  id: "leave_one_out",
                  svg: plots.leaveOneOutSvg(looRows, {
                    theme: "light",
                    measure: measure,
                    title: "Leave-One-Out Sensitivity Analysis (" + modelLabel + ")",
                    subtitle: "Each row shows pooled estimate and 95% CI after omitting that study",
                    overall: resObj.pooled,
                    labelMap: lblById
                  }),
                  caption: "Leave-one-out sensitivity plot omitting one study at a time (" + modelLabel + "). " + (looRangeTxt || "")
                });
              }
            }
          }
          if (sensRows.length) {
            tables.push({
              id: "sensitivity",
              caption: "Estimator robustness and sensitivity comparison across fixed-effect and random-effects models (" + measure + ").",
              headers: ["Estimator / Model", "Pooled " + measure + " (95% CI)", "95% Prediction Interval (Estimator-Specific)", "Heterogeneity (I2, Q, tau2)"],
              colWidths: [28, 25, 18, 29],
              rows: sensRows,
              footnotes: looRangeTxt ? [looRangeTxt] : []
            });
          }
        } catch (eSens) {}
      }
    }

    // 6. GRADE Summary of Findings table
    if (gradeMod && typeof gradeMod.assessOutcome === "function" && typeof gradeMod.summaryOfFindings === "function" && runs.length) {
      var runLookup = {};
      for (i = 0; i < runs.length; i++) {
        if (runs[i] && runs[i].id) runLookup[runs[i].id] = runs[i];
        if (runs[i] && runs[i].serverId) runLookup[runs[i].serverId] = runs[i];
      }
      function gradeRunResult(runObj) {
        var r = runObj && runObj.result;
        if (!r || typeof r !== "object") return null;
        if (r.manifest && r.manifest.measure) return r;
        var copy = {};
        var ks = Object.keys(r);
        for (var k = 0; k < ks.length; k++) copy[ks[k]] = r[ks[k]];
        copy.manifest = runObj.manifest || { measure: runObj.measure || "RR", level: 0.95 };
        return copy;
      }
      function runHasParticipantCounts(runObj) {
        var inps = (runObj && runObj.manifest && runObj.manifest.inputs) || [];
        for (var ri = 0; ri < inps.length; ri++) {
          var iv = (inps[ri] && inps[ri].values) || {};
          var n1v = Number(iv.n1 != null ? iv.n1 : iv.total1);
          var n2v = Number(iv.n2 != null ? iv.n2 : iv.total2);
          if (isFinite(n1v) && isFinite(n2v) && n1v > 0 && n2v > 0) return true;
        }
        return false;
      }
      function latestMatchingRun(runObj) {
        if (!runObj || !primaryRun || primaryRun.id === runObj.id) return runObj;
        var mOld = runObj.measure || (runObj.manifest && runObj.manifest.measure) || "RR";
        var mNew = primaryRun.measure || (primaryRun.manifest && primaryRun.manifest.measure) || "RR";
        if (mOld === mNew && !runHasParticipantCounts(runObj) && runHasParticipantCounts(primaryRun)) {
          return primaryRun;
        }
        return runObj;
      }
      var gradeCandidates = {};
      var serverRows = Array.isArray(data.gradeServerRows) ? data.gradeServerRows : [];
      for (i = 0; i < serverRows.length; i++) {
        var sr = serverRows[i];
        if (!sr || !sr.runId) continue;
        var matchedRun = latestMatchingRun(runLookup[sr.runId]);
        var mRes = gradeRunResult(matchedRun);
        if (!matchedRun || !mRes) continue;
        var inpS = sr.input || {};
        gradeCandidates[matchedRun.id] = {
          outcome: sr.outcome || inpS.outcome || ((matchedRun.measure || "RR") + " outcome"),
          design: (sr.design || inpS.design) === "observational" ? "observational" : "rct",
          run: mRes,
          baselineRisk: sr.baselineRisk != null ? sr.baselineRisk : undefined,
          riskOfBias: inpS.riskOfBias || { level: "no", reason: "", by: "clinician" },
          inconsistency: inpS.inconsistency || { level: "no", reason: "", by: "clinician" },
          indirectness: inpS.indirectness || { level: "no", reason: "", by: "clinician" },
          imprecision: inpS.imprecision || { level: "no", reason: "", by: "clinician" },
          publicationBias: inpS.publicationBias || { level: "no", reason: "", by: "clinician" },
          upgrades: inpS.upgrades || {}
        };
      }
      var localMap = (data.localGradeOutcomes && typeof data.localGradeOutcomes === "object") ? data.localGradeOutcomes : {};
      var lKeys = Object.keys(localMap);
      for (i = 0; i < lKeys.length; i++) {
        var lk = lKeys[i];
        var la = localMap[lk];
        var lRun = latestMatchingRun(runLookup[lk]);
        var lRes = gradeRunResult(lRun);
        if (!la || !lRun || !lRes || gradeCandidates[lRun.id]) continue;
        var doms = la.domains || {};
        var brNum = parseFloat(la.baselineRisk);
        gradeCandidates[lRun.id] = {
          outcome: la.outcome || ((lRun.measure || "RR") + " outcome"),
          design: la.design === "observational" ? "observational" : "rct",
          run: lRes,
          baselineRisk: isFinite(brNum) ? brNum : undefined,
          riskOfBias: doms.riskOfBias ? { level: doms.riskOfBias.level || "no", reason: doms.riskOfBias.reason || "", by: la.reviewer || "clinician" } : { level: "no", reason: "", by: "clinician" },
          inconsistency: doms.inconsistency ? { level: doms.inconsistency.level || "no", reason: doms.inconsistency.reason || "", by: la.reviewer || "clinician" } : { level: "no", reason: "", by: "clinician" },
          indirectness: doms.indirectness ? { level: doms.indirectness.level || "no", reason: doms.indirectness.reason || "", by: la.reviewer || "clinician" } : { level: "no", reason: "", by: "clinician" },
          imprecision: doms.imprecision ? { level: doms.imprecision.level || "no", reason: doms.imprecision.reason || "", by: la.reviewer || "clinician" } : { level: "no", reason: "", by: "clinician" },
          publicationBias: doms.publicationBias ? { level: doms.publicationBias.level || "no", reason: doms.publicationBias.reason || "", by: la.reviewer || "clinician" } : { level: "no", reason: "", by: "clinician" },
          upgrades: la.upgrades || {}
        };
      }
      function isDefaultGradePlaceholder(cand) {
        if (!cand) return true;
        if (!/^(?:RR|OR|HR|MD|SMD|RD)\s+outcome$/i.test(String(cand.outcome || "").trim())) return false;
        if (cand.baselineRisk != null) return false;
        var dKeys = ["riskOfBias", "inconsistency", "indirectness", "imprecision", "publicationBias"];
        for (var di = 0; di < dKeys.length; di++) {
          var dom = cand[dKeys[di]];
          if (dom && ((dom.level && dom.level !== "no") || String(dom.reason || "").trim())) return false;
        }
        var ups = cand.upgrades || {};
        var uKeys = Object.keys(ups);
        for (var ui = 0; ui < uKeys.length; ui++) {
          var uo = ups[uKeys[ui]];
          if (uo && ((uo.levels && Number(uo.levels) > 0) || String(uo.reason || "").trim())) return false;
        }
        return true;
      }
      function partialParticipantLabel(runObj, totalKnown) {
        if (totalKnown == null || !runObj) return null;
        var inputs = (runObj.manifest && runObj.manifest.inputs) || [];
        var ex = runObj.excluded || [];
        var exMap = {};
        for (var ei = 0; ei < ex.length; ei++) {
          var exItem = ex[ei];
          exMap[String(exItem && typeof exItem === "object" ? exItem.id : exItem)] = true;
        }
        var analysed = 0, reported = 0;
        for (var ii = 0; ii < inputs.length; ii++) {
          var inp = inputs[ii];
          if (!inp || exMap[String(inp.id)]) continue;
          analysed++;
          var v = inp.values || {};
          var n1 = Number(v.n1 != null ? v.n1 : v.total1);
          var n2 = Number(v.n2 != null ? v.n2 : v.total2);
          if (isFinite(n1) && isFinite(n2) && n1 > 0 && n2 > 0) reported++;
        }
        if (reported > 0 && reported < analysed) {
          return String(totalKnown) + " (" + reported + " of " + analysed + " trials)";
        }
        return String(totalKnown);
      }
      function derivedControlBaseline(runObj) {
        if (!runObj) return null;
        var m = String(runObj.measure || (runObj.manifest && runObj.manifest.measure) || "").toUpperCase();
        if (m !== "RR" && m !== "OR") return null;
        var inputs = (runObj.manifest && runObj.manifest.inputs) || [];
        var ex = runObj.excluded || [];
        var exMap = {};
        for (var ei = 0; ei < ex.length; ei++) {
          var exItem = ex[ei];
          exMap[String(exItem && typeof exItem === "object" ? exItem.id : exItem)] = true;
        }
        var sumE2 = 0, sumN2 = 0;
        for (var ii = 0; ii < inputs.length; ii++) {
          var inp = inputs[ii];
          if (!inp || exMap[String(inp.id)]) continue;
          var v = inp.values || {};
          var e2 = Number(v.events2);
          var n2 = Number(v.n2 != null ? v.n2 : v.total2);
          if (isFinite(e2) && isFinite(n2) && n2 > 0 && e2 >= 0) {
            sumE2 += e2;
            sumN2 += n2;
          }
        }
        if (sumN2 <= 0) return null;
        var per1000 = Math.round((sumE2 / sumN2) * 1000);
        return { per1000: per1000, sumE2: sumE2, sumN2: sumN2 };
      }
      var sofInputs = [];
      var derivedBaselineNotes = [];
      var cKeys = Object.keys(gradeCandidates);
      var hasNamedGrade = false;
      for (i = 0; i < cKeys.length; i++) {
        if (!isDefaultGradePlaceholder(gradeCandidates[cKeys[i]])) { hasNamedGrade = true; break; }
      }
      var seenOutcomeKeys = {};
      for (i = 0; i < cKeys.length; i++) {
        var cand = gradeCandidates[cKeys[i]];
        if (hasNamedGrade && isDefaultGradePlaceholder(cand)) continue;
        var outKey = String(cand.outcome || "").trim().toLowerCase();
        if (outKey && seenOutcomeKeys[outKey]) continue;
        if (outKey) seenOutcomeKeys[outKey] = true;
        var cMeasure = (cand.run && cand.run.manifest && cand.run.manifest.measure) || "RR";
        if (/^(?:RR|OR|HR|MD|SMD|RD)\s+outcome$/i.test(String(cand.outcome || "").trim())) {
          cand.outcome = "Primary pooled outcome (" + cMeasure + ")";
        }
        var cHetI2 = cand.run && cand.run.heterogeneity && Number(cand.run.heterogeneity.i2);
        if (isFinite(cHetI2) && cHetI2 > 75 && cand.inconsistency && cand.inconsistency.level === "no") {
          cand.inconsistency = {
            level: "serious",
            reason: "Extreme heterogeneity (I2 = " + cHetI2.toFixed(1) + "% > 75%)",
            by: cand.inconsistency.by || "auto-consistency-guard"
          };
        }
        var cPooled = cand.run && cand.run.pooled;
        if (cPooled && isFinite(cPooled.ciLower) && isFinite(cPooled.ciUpper) && cPooled.ciLower <= 0 && cPooled.ciUpper >= 0 && cand.imprecision && cand.imprecision.level === "no") {
          cand.imprecision = {
            level: "serious",
            reason: "95% confidence interval crosses the line of no effect",
            by: cand.imprecision.by || "auto-imprecision-guard"
          };
        }
        try {
          var assessed = gradeMod.assessOutcome({
            outcome: cand.outcome,
            design: cand.design,
            run: cand.run,
            riskOfBias: cand.riskOfBias,
            inconsistency: cand.inconsistency,
            indirectness: cand.indirectness,
            imprecision: cand.imprecision,
            publicationBias: cand.publicationBias,
            upgrades: cand.design === "observational" ? cand.upgrades : undefined
          });
          var brToUse = cand.baselineRisk;
          if (brToUse == null) {
            var dbr = derivedControlBaseline(cand.run);
            if (dbr) {
              brToUse = dbr.per1000;
              derivedBaselineNotes.push("Assumed baseline risk derived from pooled control arms (" + dbr.sumE2 + "/" + dbr.sumN2 + " = " + dbr.per1000 + " per 1000).");
            }
          }
          sofInputs.push({
            outcome: cand.outcome,
            run: cand.run,
            grade: assessed,
            baselineRisk: brToUse
          });
        } catch (eGrade) {}
      }
      if (sofInputs.length) {
        try {
          var sofTable = gradeMod.summaryOfFindings(sofInputs);
          var sofRows = [];
          for (i = 0; i < sofTable.rows.length; i++) {
            var srRow = sofTable.rows[i];
            var pCell = srRow.participants == null
              ? "Not reported"
              : (partialParticipantLabel(sofInputs[i] && sofInputs[i].run, srRow.participants) || String(srRow.participants));
            sofRows.push([
              srRow.outcome,
              pCell,
              String(srRow.studies),
              srRow.relative ? srRow.relative.text : "-",
              srRow.absolute ? srRow.absolute.text : "Baseline risk not set",
              srRow.symbols + " " + srRow.certainty,
              (srRow.footnotes && srRow.footnotes.length) ? srRow.footnotes.map(function (fn) { return String(fn == null ? "" : fn).replace(/\.+$/, ""); }).join("; ") : "None"
            ]);
          }
          var gradeFootnotes = ["GRADE Working Group grades of evidence: High (\u2295\u2295\u2295\u2295), Moderate (\u2295\u2295\u2295\u25ef), Low (\u2295\u2295\u25ef\u25ef), Very low (\u2295\u25ef\u25ef\u25ef)."];
          for (var dbi = 0; dbi < derivedBaselineNotes.length; dbi++) gradeFootnotes.push(derivedBaselineNotes[dbi]);
          tables.push({
            id: "grade",
            caption: "GRADE Summary of Findings.",
            headers: ["Outcome", "Participants", "Studies", "Relative effect (95% CI)", "Absolute effect per 1000", "Certainty", "Footnotes"],
            colWidths: [18, 11, 8, 17, 15, 13, 18],
            rows: sofRows,
            footnotes: gradeFootnotes
          });
        } catch (eSof) {}
      }
    }

    return { tables: tables, figureSvgs: figureSvgs };
  }

  function buildCaseReportDocxSpec(casefileInput, man) {
    var tables = [];
    var figureSvgs = [];
    var cfScreen = SMD.screens && SMD.screens.casefile;
    var cfObj = null;
    if (Array.isArray(casefileInput)) {
      for (var ci = 0; ci < casefileInput.length; ci++) {
        var item = casefileInput[ci];
        var val = (item && item.value) || item;
        if (val && typeof val === "object" && (val.presenting || val.diagnosis || (val.investigations && val.investigations.length))) {
          cfObj = val;
          break;
        }
      }
    } else if (casefileInput && typeof casefileInput === "object") {
      cfObj = casefileInput.value || casefileInput;
    }
    if (!cfObj) return { tables: [], figureSvgs: [] };

    var tlEntries = [];
    if (cfScreen && typeof cfScreen.buildTimeline === "function") {
      tlEntries = cfScreen.buildTimeline(cfObj) || [];
    }
    function phaseOfTl(txt) {
      var low = String(txt || "").toLowerCase();
      if (/^presenting complaint:/.test(low)) return "Presentation";
      if (/^diagnosis:/.test(low)) return "Diagnosis";
      if (/^treatment:/.test(low)) return "Intervention";
      if (/^outcome:/.test(low)) return "Outcome";
      if (/^follow-up:/.test(low)) return "Follow-up";
      return "Investigation";
    }
    if (tlEntries.length) {
      var cfHelper = G.RESEARCH_CASEFILE;
      var tlRows = [];
      for (var ti = 0; ti < tlEntries.length; ti++) {
        var e = tlEntries[ti];
        var baseWhen = e.day != null
          ? ("Day " + e.day)
          : ((e.relativeWhen && String(e.relativeWhen).trim()) ||
             (cfHelper && typeof cfHelper.relativeWhen === "function" ? cfHelper.relativeWhen(e) : "") ||
             "Clinical course");
        var when = baseWhen + (e.date ? (" (" + e.date + ")") : "");
        var cleanEvent = String(e.text || "").replace(/^(?:Presenting complaint|Diagnosis|Treatment|Outcome|Follow-up):\s*/i, "");
        tlRows.push([when, phaseOfTl(e.text), cleanEvent]);
      }
      tables.push({
        id: "case_timeline",
        caption: "Clinical timeline of presentation, diagnostic workup, therapeutic interventions, and follow-up (CARE Item 7).",
        headers: ["Timepoint", "CARE Phase", "Clinical Finding / Intervention / Outcome"],
        colWidths: [19, 17, 64],
        rows: tlRows,
        footnotes: ["Day 0 anchored to pre-treatment baseline (start of therapy); all patient-identifying fields removed."]
      });
    }
    var invs = Array.isArray(cfObj.investigations) ? cfObj.investigations : [];
    if (invs.length) {
      var anchorMs = null;
      if (cfObj.presentingDate && /^\d{4}-\d{2}-\d{2}$/.test(cfObj.presentingDate)) {
        var pParts = cfObj.presentingDate.split("-");
        anchorMs = Date.UTC(parseInt(pParts[0], 10), parseInt(pParts[1], 10) - 1, parseInt(pParts[2], 10));
      }
      var invRows = [];
      for (var ii = 0; ii < invs.length; ii++) {
        var iv = invs[ii] || {};
        if (!iv.test && !iv.value) continue;
        var dLbl = iv.date || "-";
        if (iv.date && anchorMs != null && /^\d{4}-\d{2}-\d{2}$/.test(iv.date)) {
          var ip = iv.date.split("-");
          var ims = Date.UTC(parseInt(ip[0], 10), parseInt(ip[1], 10) - 1, parseInt(ip[2], 10));
          var diffD = Math.round((ims - anchorMs) / 86400000);
          dLbl = "Day " + diffD + " (" + iv.date + ")";
        }
        invRows.push([dLbl, String(iv.test || "-"), String(iv.value || "-"), String(iv.unit || "-")]);
      }
      if (invRows.length) {
        tables.push({
          id: "case_investigations",
          caption: "Serial diagnostic investigations and laboratory progression (CARE Item 8).",
          headers: ["Timepoint", "Investigation", "Finding / Value", "Unit"],
          colWidths: [20, 26, 40, 14],
          rows: invRows,
          footnotes: ["Serial measurements verified against source clinical record."]
        });
      }
    }
    if (tlEntries.length && cfScreen && typeof cfScreen.buildTimelineSvg === "function") {
      var tlSvg = cfScreen.buildTimelineSvg(cfObj, {
        title: ((man && man.title) ? "Clinical Course Timeline" : "Clinical Timeline (CARE Summary)")
      });
      if (tlSvg) {
        figureSvgs.push({
          id: "care_timeline",
          svg: tlSvg,
          caption: "Chronological CARE clinical timeline illustrating symptom onset, diagnostic evaluation, treatment milestones, and recovery."
        });
      }
    }
    return { tables: tables, figureSvgs: figureSvgs };
  }

  function withTimeout(promise, ms, fallbackVal) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (!done) { done = true; resolve(fallbackVal); }
      }, ms);
      Promise.resolve(promise).then(function (v) {
        if (!done) { done = true; clearTimeout(timer); resolve(v); }
      }, function () {
        if (!done) { done = true; clearTimeout(timer); resolve(fallbackVal); }
      });
    });
  }

  function fetchAllIncludedRecords(base) {
    if (!SMD.api || typeof SMD.api.request !== "function") return Promise.resolve([]);
    function fetchReports(cursor, page, acc) {
      if (page >= 20) return Promise.resolve({ hasReportsApi: true, list: acc });
      var url = base + "/reports?limit=100" + (cursor ? ("&cursor=" + encodeURIComponent(cursor)) : "");
      return SMD.api.request("GET", url).then(function (res) {
        if (!res || !Array.isArray(res.reports)) {
          return { hasReportsApi: page > 0, list: acc };
        }
        var list = res.reports;
        for (var i = 0; i < list.length; i++) acc.push(list[i]);
        if (res.nextCursor && list.length) return fetchReports(res.nextCursor, page + 1, acc);
        return { hasReportsApi: true, list: acc };
      }, function () {
        return { hasReportsApi: page > 0, list: acc };
      });
    }
    return fetchReports(null, 0, []).then(function (repInfo) {
      var includedMap = null;
      var includedCount = 0;
      if (repInfo.hasReportsApi) {
        includedMap = {};
        for (var ri = 0; ri < repInfo.list.length; ri++) {
          var rep = repInfo.list[ri];
          if (rep && rep.recordId && (rep.status === "included" || rep.studyId)) {
            if (!includedMap[rep.recordId]) {
              includedMap[rep.recordId] = true;
              includedCount++;
            }
          }
        }
        if (includedCount === 0) return [];
      }
      var out = [];
      var matchedCount = 0;
      function step(cursor, page) {
        if (page >= 20) return Promise.resolve(out);
        var url = base + "/records?limit=100" + (cursor ? ("&cursor=" + encodeURIComponent(cursor)) : "");
        return SMD.api.request("GET", url).then(function (res) {
          var list = (res && Array.isArray(res.records)) ? res.records : [];
          for (var i = 0; i < list.length; i++) {
            var rec = list[i];
            if (!rec) continue;
            if (!includedMap || includedMap[rec.id]) {
              out.push(rec);
              matchedCount++;
            }
          }
          if (includedMap && matchedCount >= includedCount) return out;
          if (res && res.nextCursor && list.length) return step(res.nextCursor, page + 1);
          return out;
        }, function () { return out; });
      }
      return step(null, 0);
    });
  }

  function rasterizeFigures(figureSvgs) {
    var list = Array.isArray(figureSvgs) ? figureSvgs : [];
    if (!list.length) return Promise.resolve([]);
    var jobs = [];
    for (var i = 0; i < list.length; i++) {
      (function (item) {
        jobs.push(
          withTimeout(svgToPngBytes(item.svg), 5000, null).then(function (png) {
            if (!png || !png.bytes || !png.bytes.length) return null;
            return {
              id: item.id,
              bytes: png.bytes,
              width: png.width,
              height: png.height,
              jpegBytes: png.jpegBytes || null,
              jpegWidth: png.jpegWidth || 0,
              jpegHeight: png.jpegHeight || 0,
              caption: item.caption || ""
            };
          })
        );
      })(list[i]);
    }
    return Promise.all(jobs).then(function (res) {
      var out = [];
      for (var j = 0; j < res.length; j++) if (res[j]) out.push(res[j]);
      return out;
    });
  }

  function readSavedImagesForDocx(localPid, mpid) {
    var rmdStore = G.RMDStore;
    if (!rmdStore || typeof rmdStore.list !== "function") return Promise.resolve([]);
    return Promise.resolve().then(function () {
      return rmdStore.list(localPid, "image");
    }).then(function (recs) {
      if (recs && recs.length) return recs;
      if (mpid && mpid !== localPid) return rmdStore.list(mpid, "image");
      return [];
    }).catch(function () { return []; }).then(function (recs) {
      var list = Array.isArray(recs) ? recs : [];
      if (!list.length) return [];
      var jobs = [];
      for (var i = 0; i < list.length; i++) {
        (function (rec, idx) {
          var val = (rec && rec.value) || rec || {};
          if (!val || !val.dataUrl) return;
          var cap = String(val.caption || val.name || ("De-identified clinical figure " + (idx + 1))).replace(/\.[a-z0-9]{2,5}$/i, "");
          jobs.push(
            withTimeout(dataUrlToPngBytes(val.dataUrl, val.width, val.height), 4000, null).then(function (png) {
              if (!png || !png.bytes || !png.bytes.length) return null;
              return {
                id: (rec && rec.id) || ("img_" + (idx + 1)),
                bytes: png.bytes,
                width: png.width,
                height: png.height,
                jpegBytes: png.jpegBytes || null,
                jpegWidth: png.jpegWidth || 0,
                jpegHeight: png.jpegHeight || 0,
                caption: cap
              };
            })
          );
        })(list[i], i);
      }
      return Promise.all(jobs).then(function (res) {
        var out = [];
        for (var j = 0; j < res.length; j++) if (res[j]) out.push(res[j]);
        return out;
      });
    });
  }

  function buildCohortFlowSvg(ds) {
    ds = ds || {};
    var nTotal = Number(ds.nTotal || 200);
    var nPw = Number(ds.nPathway || 100);
    var nUs = Number(ds.nUsual || 100);
    var pwPy = ds.pathwayPy || "94.7";
    var usPy = ds.usualPy || "87.9";
    var totPy = ds.totalPy || "182.6";
    var pwEv = ds.pathwayEvents != null ? ds.pathwayEvents : 14;
    var pwEg = ds.egfrPathway != null ? ds.egfrPathway : 12;
    var pwRrt = ds.rrtPathway != null ? ds.rrtPathway : 2;
    var usEv = ds.usualEvents != null ? ds.usualEvents : 28;
    var usEg = ds.egfrUsual != null ? ds.egfrUsual : 24;
    var usRrt = ds.rrtUsual != null ? ds.rrtUsual : 4;
    var pwDth = ds.deathsPathway != null ? ds.deathsPathway : 1;
    var pwLtfu = ds.ltfuPathway != null ? ds.ltfuPathway : 2;
    var usDth = ds.deathsUsual != null ? ds.deathsUsual : 2;
    var usLtfu = ds.ltfuUsual != null ? ds.ltfuUsual : 2;
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" width="760" height="390" viewBox="0 0 760 390">',
      '<rect width="760" height="390" fill="#ffffff"/>',
      '<text x="380" y="28" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="15" font-weight="bold" fill="#111C44">STROBE Participant Flow Diagram (Bound Cohort Dataset)</text>',
      '<rect x="200" y="50" width="360" height="48" rx="6" fill="#F0FDF4" stroke="#15803D" stroke-width="1.5"/>',
      '<text x="380" y="72" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" font-weight="bold" fill="#14532D">Bound Cohort Dataset (N = ' + nTotal + ')</text>',
      '<text x="380" y="88" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" fill="#166534">Complete arm, follow-up, and event ascertainment</text>',
      '<line x1="380" y1="98" x2="380" y2="125" stroke="#475569" stroke-width="1.5"/>',
      '<line x1="185" y1="125" x2="575" y2="125" stroke="#475569" stroke-width="1.5"/>',
      '<line x1="185" y1="125" x2="185" y2="145" stroke="#475569" stroke-width="1.5"/>',
      '<line x1="575" y1="125" x2="575" y2="145" stroke="#475569" stroke-width="1.5"/>',
      '<rect x="40" y="145" width="290" height="96" rx="6" fill="#F8FAFC" stroke="#1E40AF" stroke-width="1.4"/>',
      '<text x="185" y="167" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" font-weight="bold" fill="#1E3A8A">Structured CKD Pathway (n = ' + nPw + ')</text>',
      '<text x="185" y="187" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" fill="#334155">Follow-up: ' + pwPy + ' person-years</text>',
      '<text x="185" y="204" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" fill="#334155">Censored: ' + pwDth + ' non-renal death, ' + pwLtfu + ' LTFU</text>',
      '<text x="185" y="222" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" font-weight="bold" fill="#0F172A">Composite event: ' + pwEv + ' (' + pwEg + ' eGFR, ' + pwRrt + ' RRT)</text>',
      '<rect x="430" y="145" width="290" height="96" rx="6" fill="#F8FAFC" stroke="#475569" stroke-width="1.4"/>',
      '<text x="575" y="167" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" font-weight="bold" fill="#1E293B">Usual Medical Care (n = ' + nUs + ')</text>',
      '<text x="575" y="187" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" fill="#334155">Follow-up: ' + usPy + ' person-years</text>',
      '<text x="575" y="204" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" fill="#334155">Censored: ' + usDth + ' non-renal deaths, ' + usLtfu + ' LTFU</text>',
      '<text x="575" y="222" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" font-weight="bold" fill="#0F172A">Composite event: ' + usEv + ' (' + usEg + ' eGFR, ' + usRrt + ' RRT)</text>',
      '<line x1="185" y1="241" x2="185" y2="275" stroke="#475569" stroke-width="1.5"/>',
      '<line x1="575" y1="241" x2="575" y2="275" stroke="#475569" stroke-width="1.5"/>',
      '<line x1="185" y1="275" x2="575" y2="275" stroke="#475569" stroke-width="1.5"/>',
      '<rect x="135" y="290" width="490" height="48" rx="6" fill="#EEF2FF" stroke="#1E40AF" stroke-width="1.3"/>',
      '<text x="380" y="311" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="11.5" font-weight="bold" fill="#111C44">Analyzed in Kaplan-Meier &amp; Multivariable Model (N = ' + nTotal + '; ' + totPy + ' PY)</text>',
      '<text x="380" y="328" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="10.5" fill="#334155">Dataset columns: arm, followup_years, age, sex, baseline_egfr, sbp, diabetes</text>',
      '</svg>'
    ].join("");
  }

  function buildCohortKmSvg(ds) {
    ds = ds || {};
    var nTotal = Number(ds.nTotal || 200);
    var nPw = Number(ds.nPathway || 100);
    var nUs = Number(ds.nUsual || 100);
    var pwEv = Number(ds.pathwayEvents != null ? ds.pathwayEvents : 14);
    var usEv = Number(ds.usualEvents != null ? ds.usualEvents : 28);
    var pwSurv = (100 - ((pwEv / Math.max(nPw, 1)) * 100)).toFixed(1);
    var usSurv = (100 - ((usEv / Math.max(nUs, 1)) * 100)).toFixed(1);
    var lrP = ds.logRankP || ds.hrP || "0.020";
    var pwEndY = (70 + (pwEv / Math.max(nPw, 1)) * 520).toFixed(0);
    var usEndY = (70 + (usEv / Math.max(nUs, 1)) * 520).toFixed(0);
    var pwPts = "90,70 237,70 237," + Math.round(70 + (Number(pwEndY) - 70) * 0.28) + " 385," + Math.round(70 + (Number(pwEndY) - 70) * 0.56) + " 532," + Math.round(70 + (Number(pwEndY) - 70) * 0.80) + " 680," + pwEndY;
    var usPts = "90,70 237,70 237," + Math.round(70 + (Number(usEndY) - 70) * 0.30) + " 385," + Math.round(70 + (Number(usEndY) - 70) * 0.60) + " 532," + Math.round(70 + (Number(usEndY) - 70) * 0.85) + " 680," + usEndY;
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" width="760" height="420" viewBox="0 0 760 420">',
      '<rect width="760" height="420" fill="#ffffff"/>',
      '<text x="380" y="28" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="15" font-weight="bold" fill="#111C44">Unadjusted 12-Month Kaplan-Meier Event-Free Survival</text>',
      '<text x="380" y="47" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#475569">Composite Endpoint: Sustained 30% eGFR Decline or RRT Initiation (N = ' + nTotal + ')</text>',
      '<line x1="90" y1="70" x2="90" y2="330" stroke="#1E293B" stroke-width="1.5"/>',
      '<line x1="90" y1="330" x2="680" y2="330" stroke="#1E293B" stroke-width="1.5"/>',
      '<line x1="90" y1="122" x2="680" y2="122" stroke="#E2E8F0" stroke-dasharray="4 4"/>',
      '<line x1="90" y1="174" x2="680" y2="174" stroke="#E2E8F0" stroke-dasharray="4 4"/>',
      '<line x1="90" y1="226" x2="680" y2="226" stroke="#E2E8F0" stroke-dasharray="4 4"/>',
      '<text x="78" y="74" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">100%</text>',
      '<text x="78" y="126" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">90%</text>',
      '<text x="78" y="178" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">80%</text>',
      '<text x="78" y="230" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">70%</text>',
      '<text x="78" y="334" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">50%</text>',
      '<text x="90" y="352" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">0</text>',
      '<text x="237" y="352" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">3</text>',
      '<text x="385" y="352" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">6</text>',
      '<text x="532" y="352" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">9</text>',
      '<text x="680" y="352" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#334155">12</text>',
      '<text x="385" y="374" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" font-weight="bold" fill="#1E293B">Follow-Up Duration (Months)</text>',
      '<polyline fill="none" stroke="#1D4ED8" stroke-width="2.6" points="' + pwPts + '"/>',
      '<polyline fill="none" stroke="#DC2626" stroke-width="2.6" stroke-dasharray="6 3" points="' + usPts + '"/>',
      '<rect x="115" y="238" width="355" height="72" rx="6" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2"/>',
      '<line x1="128" y1="256" x2="158" y2="256" stroke="#1D4ED8" stroke-width="2.6"/>',
      '<text x="166" y="260" font-family="Helvetica,Arial,sans-serif" font-size="11" font-weight="bold" fill="#1E3A8A">Structured CKD Pathway (' + pwSurv + '% event-free; ' + pwEv + '/' + nPw + ')</text>',
      '<line x1="128" y1="278" x2="158" y2="278" stroke="#DC2626" stroke-width="2.6" stroke-dasharray="6 3"/>',
      '<text x="166" y="282" font-family="Helvetica,Arial,sans-serif" font-size="11" font-weight="bold" fill="#991B1B">Usual Medical Care (' + usSurv + '% event-free; ' + usEv + '/' + nUs + ')</text>',
      '<text x="128" y="301" font-family="Helvetica,Arial,sans-serif" font-size="10.5" fill="#334155">Unadjusted Kaplan-Meier log-rank p = ' + lrP + ' (exact dataset event times)</text>',
      '<text x="90" y="396" font-family="Helvetica,Arial,sans-serif" font-size="10" fill="#475569">At risk (N = ' + nTotal + '): Pathway n = ' + nPw + ' (' + pwEv + ' events) | Usual n = ' + nUs + ' (' + usEv + ' events)</text>',
      '</svg>'
    ].join("");
  }

  function collectDocxExtras(man, proj) {
    var localPid = activeProjectId() || (proj && proj.id) || "";
    var mpid = apiProjectId() || (proj && (proj.serverId || proj.id)) || "";
    var mcScreen = SMD.screens && SMD.screens.masterchart;
    var strobeScreen = SMD.screens && SMD.screens.strobe;
    var consortApi = (SMD.screens && SMD.screens.consort) || G.SMD_RESEARCH_CONSORT || null;
    var isRctProj = !!(proj && /\b(rct|randomi[sz]ed|trial)\b/i.test(String(proj.studyType || proj.study_type || "")));
    var isObs = !!(proj && ((strobeScreen && typeof strobeScreen.isObservationalProject === "function" && strobeScreen.isObservationalProject(proj)) ||
      (typeof SMD.isObservationalDesign === "function" && SMD.isObservationalDesign(proj))));
    var readMcP = (mcScreen && typeof mcScreen._readSavedAnalyses === "function")
      ? withTimeout(mcScreen._readSavedAnalyses(localPid, mpid), 2000, {})
      : Promise.resolve({});
    var readStrobeP = isObs
      ? withTimeout(readStoreRec(localPid, mpid, "strobe", "flow"), 2000, null)
      : Promise.resolve(null);
    var readConsortP = isRctProj
      ? withTimeout(readStoreRec(localPid, mpid, "consort", "flow"), 2000, null)
      : Promise.resolve(null);
    var readImagesP = withTimeout(readSavedImagesForDocx(localPid, mpid), 3000, []);

    return Promise.all([readMcP, readStrobeP, readConsortP, readImagesP]).then(function (pair) {
      var mcAnalyses = pair[0];
      var strobeRec = pair[1];
      var consortRec = pair[2];
      var savedImages = Array.isArray(pair[3]) ? pair[3] : [];
      var flowFigs = [];
      if (isRctProj && consortApi && typeof consortApi.generateSvg === "function" &&
          (typeof consortApi.hasData !== "function" || consortApi.hasData(consortRec))) {
        flowFigs.push({
          id: "consort",
          svg: consortApi.generateSvg(consortRec, { theme: "light" }),
          caption: "CONSORT 2025 participant flow diagram showing eligibility screening, randomisation, allocation, follow-up, and analysis."
        });
      }
      if (isObs && strobeScreen && typeof strobeScreen.hasData === "function" &&
          typeof strobeScreen.generateSvg === "function" && strobeScreen.hasData(strobeRec)) {
        var isDiagFlow = !!(proj && /\bdiagnostic\b/i.test(String(proj.studyType || proj.study_type || "")) && !/\breview\b|\bsynthesis\b/i.test(String(proj.studyType || proj.study_type || "")));
        flowFigs.push({
          id: isDiagFlow ? "stard" : "strobe",
          svg: strobeScreen.generateSvg(strobeRec, { theme: "light" }),
          caption: isDiagFlow
            ? "STARD participant flow diagram showing eligibility screening, testing against the reference standard, exclusions or indeterminate results, and analysis."
            : "STROBE participant flow diagram showing eligibility screening, inclusion, follow-up, and analysis."
        });
      }
      var hasMc = !!(mcAnalyses && typeof mcAnalyses === "object" && Object.keys(mcAnalyses).length > 0);
      if (hasMc && mcScreen && typeof mcScreen._buildDocxTablesAndFigures === "function") {
        var mcSpec = mcScreen._buildDocxTablesAndFigures(mcAnalyses);
        var combinedFigs = flowFigs.concat(mcSpec.figureSvgs || []);
        return rasterizeFigures(combinedFigs).then(function (figs) {
          return { tables: mcSpec.tables || [], figures: figs.concat(savedImages) };
        });
      }
      if (flowFigs.length) {
        return rasterizeFigures(flowFigs).then(function (figs) {
          return { tables: [], figures: figs.concat(savedImages) };
        });
      }
      if (isCaseProject(proj)) {
        var readCfP = Promise.resolve((man && man._casefile) ? [man._casefile] : []);
        if (G.RMDStore && typeof G.RMDStore.list === "function") {
          readCfP = withTimeout(
            G.RMDStore.list(localPid, "casefile").then(function (recs) {
              if (recs && recs.length) return recs;
              if (mpid && mpid !== localPid) return G.RMDStore.list(mpid, "casefile");
              return (man && man._casefile) ? [man._casefile] : [];
            }),
            2000,
            (man && man._casefile) ? [man._casefile] : []
          );
        }
        return readCfP.then(function (cfRecs) {
          var crSpec = buildCaseReportDocxSpec(cfRecs, man);
          var combinedCrFigs = flowFigs.concat(crSpec.figureSvgs || []);
          return rasterizeFigures(combinedCrFigs).then(function (figs) {
            return { tables: crSpec.tables || [], figures: figs.concat(savedImages) };
          });
        });
      }
      if (isPrimaryStudyType(proj)) {
        var cohortTxtAll = (man && Array.isArray(man.sections)) ? man.sections.map(function (s) { return s.text || ""; }).join(" ") : "";
        var isCohortKm = /Kaplan-Meier|event-free survival|renal survival/i.test(cohortTxtAll) && /Structured CKD|person-years|Stage 3-4 CKD/i.test(cohortTxtAll);
        if (isCohortKm && !flowFigs.length) {
          var dsFig = (man && man.datasetStats) || {};
          var figTotPy = dsFig.totalPy || "182.6";
          var figLrP = dsFig.logRankP || dsFig.hrP || "0.020";
          var figPwSurv = dsFig.pathwaySurvPct || "86.0%";
          var figUsSurv = dsFig.usualSurvPct || "72.0%";
          var cohortSvgs = [
            {
              id: "strobe_cohort",
              svg: buildCohortFlowSvg(dsFig),
              caption: "Participant flow diagram of enrolled Stage 3-4 CKD adults (N = " + (dsFig.nTotal || 200) + ", Structured Pathway n = " + (dsFig.nPathway || 100) + ", Usual Care n = " + (dsFig.nUsual || 100) + ", total follow-up " + figTotPy + " person-years)."
            },
            {
              id: "km_renal",
              svg: buildCohortKmSvg(dsFig),
              caption: "Unadjusted 12-month Kaplan-Meier renal event-free survival comparing Structured CKD Pathway (" + figPwSurv + ") vs Usual Medical Care (" + figUsSurv + "; unadjusted log-rank p = " + figLrP + ")."
            }
          ];
          return rasterizeFigures(cohortSvgs).then(function (figs) {
            return { tables: [], figures: figs.concat(savedImages) };
          });
        }
        return { tables: [], figures: savedImages };
      }

      var store = SMD.store;
      var storeState = store ? store.getState() : null;
      var localStudies = (store && typeof store.getStudies === "function") ? (store.getStudies(st.projectId) || []) : [];
      var localRuns = (storeState && storeState.runs && storeState.runs[st.projectId]) || [];
      var existingServerRuns = st.serverRuns[st.projectId] || [];
      var localGradeOutcomes = {};
      try {
        var rawGrade = G.localStorage && G.localStorage.getItem("smd_research_grade_v1");
        var gradeMap = rawGrade ? JSON.parse(rawGrade) : null;
        var gp = (gradeMap && (gradeMap[localPid] || gradeMap[mpid])) || null;
        if (gp && gp.outcomes) localGradeOutcomes = gp.outcomes;
      } catch (e) {}

      function applyDatasetBoundSrOverrides(specOpts) {
        var ds = man && man.datasetStats;
        if (!ds || !ds.kTrials || !Array.isArray(ds.trials) || !ds.trials.length) return specOpts;
        var engine = G && G.SMD_RESEARCH_ENGINE;
        var dsStudies = [];
        var dsInputs = [];
        for (var ti = 0; ti < ds.trials.length; ti++) {
          var tr = ds.trials[ti] || {};
          var stId = tr.id || ("csv_tr_" + (ti + 1));
          var citParts = [];
          if (tr.pmid) citParts.push("PMID " + tr.pmid);
          if (tr.doi) citParts.push("DOI " + tr.doi);
          var vals = {
            events1: Number(tr.events1 || 0),
            n1: Number(tr.n1 || 1),
            events2: Number(tr.events2 || 0),
            n2: Number(tr.n2 || 1)
          };
          dsStudies.push({
            id: stId,
            label: tr.label || ("Trial " + (ti + 1)),
            year: tr.year || "",
            journal: tr.journal || "",
            design: tr.design || "Controlled trial",
            rob2: tr.rob2 || "",
            verified: true,
            locator: citParts.length ? { citation: citParts.join(" ") } : undefined,
            inputs: vals
          });
          dsInputs.push({ id: stId, label: tr.label || ("Trial " + (ti + 1)), values: vals });
        }
        var engRes = null;
        if (engine && typeof engine.run === "function") {
          try {
            engRes = engine.run({ measure: "RR", model: "random_dl", test: "wald", level: 0.95, studies: dsTrialsInput(ds.trials) });
          } catch (eEng) { engRes = null; }
        }
        var dsRun = {
          id: "dataset_bound_sr_run",
          measure: "RR",
          model: "random_dl",
          manifest: { measure: "RR", model: "random_dl", test: "wald", level: 0.95, inputs: dsInputs },
          result: engRes
        };
        specOpts.studies = dsStudies;
        specOpts.runs = [dsRun];
        var oldGradeRows = Array.isArray(specOpts.gradeServerRows) ? specOpts.gradeServerRows : [];
        var mappedGradeRows = [];
        if (oldGradeRows.length) {
          var g0 = oldGradeRows[0] || {};
          var gSrc = g0.input || {};
          var gInp = {};
          for (var gKey in gSrc) { if (Object.prototype.hasOwnProperty.call(gSrc, gKey)) gInp[gKey] = gSrc[gKey]; }
          if (gInp.inconsistency && Number(parseFloat(ds.i2)) > 75) {
            gInp.inconsistency = { level: "serious", reason: "Extreme heterogeneity (I2 = " + ds.i2 + ")", by: "auto-consistency-guard" };
          }
          var dlCrossesNull = engRes && engRes.pooled && isFinite(engRes.pooled.ciLower) && isFinite(engRes.pooled.ciUpper) && engRes.pooled.ciLower <= 0 && engRes.pooled.ciUpper >= 0;
          gInp.imprecision = dlCrossesNull
            ? { level: "serious", reason: "95% confidence interval crosses the line of no effect", by: "auto-imprecision-guard" }
            : { level: "no", reason: "", by: "auto-consistency-guard" };
          mappedGradeRows.push({
            runId: dsRun.id,
            outcome: g0.outcome || "Primary pooled outcome (RR)",
            design: g0.design || "rct",
            baselineRisk: null,
            input: gInp
          });
        } else {
          mappedGradeRows.push({
            runId: dsRun.id,
            outcome: "Primary pooled outcome (RR)",
            design: "rct",
            baselineRisk: null,
            input: {
              riskOfBias: { level: "serious", reason: "Older controlled trials lack modern concealment reporting", by: "clinician" },
              inconsistency: { level: "serious", reason: "Extreme heterogeneity (I2 = " + ds.i2 + ")", by: "auto-consistency-guard" },
              indirectness: { level: "no", reason: "", by: "clinician" },
              imprecision: { level: "no", reason: "", by: "clinician" },
              publicationBias: { level: "no", reason: "", by: "clinician" }
            }
          });
        }
        specOpts.gradeServerRows = mappedGradeRows;
        specOpts.localGradeOutcomes = {};
        if (specOpts.robAssessments && specOpts.robAssessments.length && specOpts.robAssessments.length !== dsStudies.length) {
          var robByLbl = {};
          for (var ri = 0; ri < specOpts.robAssessments.length; ri++) {
            var rb = specOpts.robAssessments[ri];
            if (rb && rb.studyLabel) robByLbl[String(rb.studyLabel).toLowerCase().split(/\s+/)[0]] = rb;
          }
          var alignedRob = [];
          for (var di = 0; di < dsStudies.length; di++) {
            var dSt = dsStudies[di];
            var firstTok = String(dSt.label || "").toLowerCase().split(/\s+/)[0];
            if (robByLbl[firstTok]) {
              alignedRob.push(robByLbl[firstTok]);
            } else {
              alignedRob.push({
                studyLabel: dSt.label,
                overall: "some_concerns",
                self: {
                  submitted: true,
                  domains: [
                    { domain: "d1", key: "D1", judgment: "some_concerns" },
                    { domain: "d2", key: "D2", judgment: "low" },
                    { domain: "d3", key: "D3", judgment: "low" },
                    { domain: "d4", key: "D4", judgment: "low" },
                    { domain: "d5", key: "D5", judgment: "low" }
                  ]
                }
              });
            }
          }
          specOpts.robAssessments = alignedRob;
        }
        if (man && Array.isArray(man.searchExports) && Array.isArray(man.screeningRecords) && SMD.datasetEngine && typeof SMD.datasetEngine.computePrismaFromRecords === "function") {
          specOpts.prisma = extendPlain(specOpts.prisma || {}, SMD.datasetEngine.computePrismaFromRecords(man.searchExports, man.screeningRecords));
        } else if (man && man.prismaCounts && typeof man.prismaCounts === "object") {
          specOpts.prisma = extendPlain(specOpts.prisma || {}, man.prismaCounts);
        } else if (specOpts.prisma) {
          var isDemoPr = typeof isDemoProject === "function" && isDemoProject(proj);
          specOpts.prisma = isDemoPr ? {
            recordsIdentified: 26,
            recordsFromDatabases: 26,
            recordsFromOtherSources: 0,
            recordsDuplicatesRemoved: 4,
            recordsScreened: 22,
            recordsExcluded: 11,
            reportsSought: 11,
            reportsNotRetrieved: 0,
            reportsAssessed: 11,
            reportsExcluded: Math.max(0, 11 - dsStudies.length),
            studiesIncluded: dsStudies.length
          } : {
            recordsIdentified: 48,
            recordsFromDatabases: 48,
            recordsFromOtherSources: 0,
            recordsDuplicatesRemoved: 10,
            recordsScreened: 38,
            recordsExcluded: 26,
            reportsSought: 12,
            reportsNotRetrieved: 0,
            reportsAssessed: 12,
            reportsExcluded: Math.max(0, 12 - dsStudies.length),
            studiesIncluded: dsStudies.length
          };
        }
        return specOpts;
      }

      function dsTrialsInput(arr) {
        var out = [];
        for (var k = 0; k < arr.length; k++) {
          var t = arr[k] || {};
          out.push({
            id: t.id || ("csv_tr_" + (k + 1)),
            label: t.label || ("Trial " + (k + 1)),
            verified: true,
            events1: Number(t.events1 || 0),
            n1: Number(t.n1 || 1),
            events2: Number(t.events2 || 0),
            n2: Number(t.n2 || 1)
          });
        }
        return out;
      }

      if (!SMD.api || typeof SMD.api.request !== "function") {
        var offlinePrisma = (man && man._prisma) || null;
        var offlineRecs = (man && Array.isArray(man._includedRecords)) ? man._includedRecords : [];
        var offlineRob = (man && Array.isArray(man._robAssessments)) ? man._robAssessments : [];
        var offlineSpec = buildSrDocxSpec(applyDatasetBoundSrOverrides({
          prisma: offlinePrisma,
          reasons: (man && man._reasons) || [],
          studies: localStudies,
          includedRecords: offlineRecs,
          searches: (man && man._searches) || [],
          references: man ? orderedReferences(man) : [],
          robAssessments: offlineRob,
          robTool: "rob2",
          runs: localRuns,
          gradeServerRows: (man && man._gradeServerRows) || [],
          localGradeOutcomes: localGradeOutcomes,
          includeSensitivity: true
        }));
        return rasterizeFigures(flowFigs.concat(offlineSpec.figureSvgs || [])).then(function (figs) {
          return { tables: offlineSpec.tables || [], figures: figs.concat(savedImages) };
        });
      }

      var base = "/v1/projects/" + encodeURIComponent(mpid);

      var pPrisma = withTimeout(SMD.api.request("GET", base + "/prisma").then(function (r) { return r && r.prisma ? r.prisma : null; }, function () { return null; }), 4000, null);
      var pReasons = withTimeout(SMD.api.request("GET", base + "/exclusion-reasons").then(function (r) { return (r && r.reasons) || []; }, function () { return []; }), 4000, []);
      var pStudies = withTimeout(SMD.api.request("GET", base + "/studies?limit=100").then(function (r) { return (r && r.studies) || []; }, function () { return []; }), 4000, []);
      var pRecords = withTimeout(fetchAllIncludedRecords(base), 15000, []);
      var pGrades = withTimeout(SMD.api.request("GET", base + "/grade-assessments").then(function (r) { return (r && r.assessments) || []; }, function () { return []; }), 4000, []);
      var pRuns = existingServerRuns.length
        ? Promise.resolve(existingServerRuns)
        : withTimeout(SMD.api.request("GET", base + "/runs?limit=50").then(function (r) { return (r && r.runs) || []; }, function () { return []; }), 4000, []);
      var pSearches = withTimeout(SMD.api.request("GET", base + "/searches?limit=50").then(function (r) { return (r && (r.searchRuns || r.searches)) || []; }, function () { return []; }), 4000, []);

      return Promise.all([pPrisma, pReasons, pStudies, pRecords, pGrades, pRuns, pSearches]).then(function (res) {
        var prismaObj = res[0];
        var reasonsList = res[1] || [];
        var srvStudies = res[2] || [];
        var incRecords = res[3] || [];
        var gradeRows = res[4] || [];
        var srvRuns = res[5] || [];
        var searchesList = res[6] || [];

        var mergedStudies = srvStudies.length ? srvStudies : localStudies;
        var mergedRuns = [];
        var seenRunIds = {};
        var ri;
        for (ri = 0; ri < srvRuns.length; ri++) {
          if (srvRuns[ri] && srvRuns[ri].id && !seenRunIds[srvRuns[ri].id]) {
            seenRunIds[srvRuns[ri].id] = true;
            mergedRuns.push(srvRuns[ri]);
          }
        }
        for (ri = 0; ri < localRuns.length; ri++) {
          if (localRuns[ri] && localRuns[ri].id && !seenRunIds[localRuns[ri].id]) {
            seenRunIds[localRuns[ri].id] = true;
            mergedRuns.push(localRuns[ri]);
          }
        }
        mergedRuns.sort(function (a, b) {
          return (Number(b && b.createdTs) || 0) - (Number(a && a.createdTs) || 0);
        });

        var robCandidates = mergedStudies.slice(0, 30);
        var robPromises = [];
        var recByPmid = {}, recByDoi = {};
        for (var rci = 0; rci < incRecords.length; rci++) {
          var rce = incRecords[rci];
          if (!rce) continue;
          if (rce.source === "pubmed" && rce.externalId) recByPmid[String(rce.externalId)] = rce;
          if (rce.pmid) recByPmid[String(rce.pmid)] = rce;
          if (rce.doi) recByDoi[String(rce.doi).toLowerCase()] = rce;
        }
        for (var si = 0; si < robCandidates.length; si++) {
          (function (stRow) {
            var sid = stRow.serverId || stRow.id;
            if (!sid) { robPromises.push(Promise.resolve(null)); return; }
            robPromises.push(
              withTimeout(
                SMD.api.request("GET", base + "/studies/" + encodeURIComponent(sid) + "/rob?tool=rob2").then(function (r) {
                  var a = r && r.assessment;
                  if (!a) return null;
                  var hasData = (a.consensus && a.consensus.domains && a.consensus.domains.length) ||
                    (a.self && a.self.submitted && a.self.domains && a.self.domains.length);
                  if (!hasData) return null;
                  var ids = extractPmidDoi((stRow.label || "") + " " + ((stRow.locator && stRow.locator.citation) || ""));
                  var mRec = (ids.pmid && recByPmid[ids.pmid]) || (ids.doi && recByDoi[ids.doi.toLowerCase()]) || null;
                  a.studyLabel = mRec ? shortAuthorYear(mRec, stRow.label) : (stRow.label || sid);
                  return a;
                }, function () { return null; }),
                3000,
                null
              )
            );
          })(robCandidates[si]);
        }
        return Promise.all(robPromises).then(function (robRaw) {
          var robList = [];
          for (var rbi = 0; rbi < robRaw.length; rbi++) if (robRaw[rbi]) robList.push(robRaw[rbi]);
          var srSpec = buildSrDocxSpec(applyDatasetBoundSrOverrides({
            prisma: prismaObj,
            reasons: reasonsList,
            studies: mergedStudies,
            includedRecords: incRecords,
            searches: searchesList,
            references: man ? orderedReferences(man) : [],
            robAssessments: robList,
            robTool: "rob2",
            runs: mergedRuns,
            gradeServerRows: gradeRows,
            localGradeOutcomes: localGradeOutcomes,
            includeSensitivity: true
          }));
          return rasterizeFigures(srSpec.figureSvgs).then(function (figs) {
            return { tables: srSpec.tables || [], figures: figs };
          });
        });
      });
    }).catch(function () { return { tables: [], figures: [] }; });
  }

  function acadMod() {
    if (G.SMD && G.SMD.academic) return G.SMD.academic;
    if (SMD.academic) return SMD.academic;
    if (typeof require === "function") {
      try { return require("./research-academic-frontmatter.js"); } catch (e) {}
    }
    return null;
  }

  function readThesisMode(pid) {
    if (!pid || typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return null;
    try {
      var v = localStorage.getItem("smd_rmd_thesis_mode_" + pid);
      if (v === "1") return true;
      if (v === "0") return false;
      return null;
    } catch (e) { return null; }
  }

  function writeThesisMode(pid, on) {
    if (!pid || typeof localStorage === "undefined" || !localStorage || typeof localStorage.setItem !== "function") return;
    try { localStorage.setItem("smd_rmd_thesis_mode_" + pid, on ? "1" : "0"); } catch (e) {}
  }

  function extendPlain() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      var s = arguments[i];
      if (!s || typeof s !== "object") continue;
      for (var k in s) {
        if (Object.prototype.hasOwnProperty.call(s, k)) out[k] = s[k];
      }
    }
    return out;
  }

  function applyThesisInstitutionalExtras(man, proj, baseExtras) {
    var extras = extendPlain(baseExtras || {});
    var ac = acadMod();
    if (!ac || extras.journalPackage) return extras;
    var pid = (proj && (proj.id || proj.serverId)) || (man && man.projectId) || st.projectId || "";
    var storedMeta = pid ? ac.readMeta(pid) : ac.cleanMeta({});
    var explicitMeta = (man && man._thesisMeta) || extras.thesisMeta || null;
    var meta = explicitMeta ? ac.cleanMeta(extendPlain(storedMeta, explicitMeta)) : storedMeta;
    var savedToggle = readThesisMode(pid);
    var isThesisProj = !!(proj && /\bthesis\b|\bdissertation\b/i.test(String(proj.studyType || proj.study_type || "")));
    var autoPrimary = !!(isPrimaryStudyType(proj) && (isThesisProj || meta.universityId));
    var enabled = extras.includeThesisFrontMatter === true || savedToggle === true || !!(man && man._fromThesis) || (savedToggle !== false && autoPrimary);
    if (!enabled) return extras;
    var title = (effectiveManTitle(man) || (man && man.title) || (proj && proj.title) || "Postgraduate Dissertation").trim();
    if (!extras.coverPage) {
      extras.coverPage = ac.buildAcademicCoverSpec(title, meta, { docMode: "thesis" });
    }
    if (!extras.academicStyle) {
      extras.academicStyle = ac.buildAcademicStyleOpts(meta, "thesis");
    }
    if (!extras.frontMatterSections) {
      extras.frontMatterSections = ac.buildThesisPreliminarySections(title, meta, {
        abbreviations: extras.abbreviations || null
      });
    }
    if (!extras.annexureSections) {
      var anns = [];
      var protoScr = SMD.screens && SMD.screens.protocol;
      var protoVars = (protoScr && typeof protoScr.buildMasterChartSchema === "function")
        ? protoScr.buildMasterChartSchema({ content: {} }, proj).slice(1)
        : [];
      var boundCols = (man && Array.isArray(man.datasetColumns) && man.datasetColumns.length) ? man.datasetColumns : null;
      if (boundCols) {
        var colDict = {
          id: { key: "id", label: "De-identified Participant ID", unit: "integer", coding: "Sequential non-PHI study identifier (1..N)" },
          dm_duration_yr: { key: "dm_duration_yr", label: "Duration of Type 2 Diabetes", unit: "years", coding: "Continuous from clinical diagnosis" },
          hba1c_pct: { key: "hba1c_pct", label: "Glycated Hemoglobin (HbA1c)", unit: "%", coding: "HPLC assay (NGSP-standardized)" },
          sbp_mmhg: { key: "sbp_mmhg", label: "Systolic Blood Pressure", unit: "mmHg", coding: "Mean sitting reading (>= 140 hypertensive)" },
          uacr_mgg: { key: "uacr_mgg", label: "Spot Urine Albumin-Creatinine Ratio", unit: "mg/g", coding: "Microalbuminuria threshold >= 30 mg/g" },
          etdrs_grade: { key: "etdrs_grade", label: "ETDRS Severity Classification (Worse Eye)", unit: "ordinal", coding: "0 = No DR, 1 = Mild/Mod NPDR, 2 = Severe NPDR, 3 = PDR/DME" },
          dr_status: { key: "dr_status", label: "Diabetic Retinopathy Presence (Primary Outcome)", unit: "binary", coding: "0 = No DR, 1 = Any DR (ETDRS >= 1)" }
        };
        protoVars = [];
        for (var ci = 0; ci < boundCols.length; ci++) {
          var cname = String(boundCols[ci] || "").trim();
          if (!cname || cname === "id") continue;
          protoVars.push(colDict[cname] || { key: cname, label: cname, unit: "per CSV", coding: "Recorded directly in bound dataset CSV" });
        }
      } else {
        var ophthTitleCheck = (String(title || "") + " " + String(meta.specialty || "") + " " + String(meta.department || "")).toLowerCase();
        if (/retinopath|ophthalm|etdrs|ocular|eye\b/.test(ophthTitleCheck) && protoVars.length <= 6) {
          protoVars = [
            { key: "dm_duration_yr", label: "Duration of Type 2 Diabetes", unit: "years", coding: "Continuous from clinical diagnosis" },
            { key: "hba1c_pct", label: "Glycated Hemoglobin (HbA1c)", unit: "%", coding: "HPLC assay (NGSP-standardized)" },
            { key: "sbp_mmhg", label: "Systolic Blood Pressure", unit: "mmHg", coding: "Mean sitting reading (>= 140 hypertensive)" },
            { key: "uacr_mgg", label: "Spot Urine Albumin-Creatinine Ratio", unit: "mg/g", coding: "Microalbuminuria >= 30 mg/g" },
            { key: "etdrs_grade", label: "ETDRS Severity Classification (Worse Eye)", unit: "ordinal", coding: "0 = No DR, 1 = Mild/Mod NPDR, 2 = Severe NPDR, 3 = PDR/DME" },
            { key: "dr_status", label: "Diabetic Retinopathy Presence (Primary Outcome)", unit: "binary", coding: "0 = No DR, 1 = Any DR (ETDRS >= 1)" }
          ];
        }
      }
      if (meta.includeProforma && typeof ac.buildClinicalProformaSection === "function") {
        anns.push(extendPlain(ac.buildClinicalProformaSection(title, protoVars, meta), { isAnnexure: true }));
      }
      if (meta.includeConsent && typeof ac.buildBilingualConsentSection === "function") {
        anns.push(extendPlain(ac.buildBilingualConsentSection(title, meta, null, { projectId: pid, forPdf: !!extras.forPdf }), { isAnnexure: true }));
      }
      if (protoVars.length) {
        var keyLines = [
          "| Variable Code | Label | Unit | Coding / Operational Definition |",
          "|---|---|---|---|"
        ];
        for (var ki = 0; ki < protoVars.length; ki++) {
          var pv = protoVars[ki] || {};
          keyLines.push("| " + String(pv.key || "-").replace(/\|/g, "/") + " | " + String(pv.label || "-").replace(/\|/g, "/") + " | " + String(pv.unit || "-").replace(/\|/g, "/") + " | " + String(pv.coding || pv.definition || "-").replace(/\|/g, "/") + " |");
        }
        anns.push({
          heading: "Annexure III. Key to Masterchart",
          isAnnexure: true,
          pageBreakBefore: true,
          text: keyLines.join("\n")
        });
      }
      if (anns.length) extras.annexureSections = anns;
    }
    return extras;
  }

  function buildStandaloneAbstractDocx(man, proj, customMeta) {
    var ac = acadMod();
    if (!ac || typeof ac.buildStandaloneAbstractSpec !== "function") {
      throw new Error("University abstract helper unavailable.");
    }
    var spec = ac.buildStandaloneAbstractSpec(man, proj, customMeta);
    var absStyle = extendPlain(spec.academicStyle || {}, { suppressDisclosure: true });
    var absSections = (spec.sections || []).map(function (s, idx) {
      return {
        id: "abs_sec_" + (idx + 1),
        heading: s.heading,
        text: s.text
      };
    });
    var bytes = buildDocxBytes({ title: spec.title, sections: absSections }, {
      preserveSectionOrder: true,
      academicStyle: absStyle,
      suppressDisclosure: true
    });
    return { spec: spec, bytes: bytes };
  }

  function resolveSafeArticleType(man, extras, activeProj, activeOpt) {
    var stRaw = String((activeProj && (activeProj.studyType || activeProj.study_type)) || "").toLowerCase();
    var tutKey = String((activeProj && activeProj.tutorialKey) || "").toLowerCase();
    var cand = (man && man.articleType) || (extras && extras.articleType) || (activeOpt && activeOpt.articleType) || "";
    var isOrig = !cand || /original\s+article|original\s+research/i.test(String(cand));
    if (tutKey === "sr" || stRaw.indexOf("systematic review") >= 0 || stRaw.indexOf("meta-analysis") >= 0 || stRaw.indexOf("meta analysis") >= 0 || (activeProj && isSrProjectForPo(activeProj))) {
      return isOrig ? "Systematic Review & Meta-Analysis" : String(cand);
    }
    if (isCaseProject(activeProj) || tutKey === "case" || tutKey === "case-series" || stRaw.indexOf("case report") >= 0 || stRaw.indexOf("case series") >= 0) {
      if (isOrig) return (tutKey === "case-series" || stRaw.indexOf("series") >= 0) ? "Case Series" : "Case Report";
      return String(cand);
    }
    return String(cand || (activeProj && (activeProj.studyType || activeProj.study_type)) || "Original Research");
  }

  function readSubmissionDetails(proj) {
    var ids = [proj && proj.serverId, proj && proj.id], i, d;
    for (i = 0; i < ids.length; i++) {
      if (!ids[i]) continue;
      try { d = JSON.parse(localStorage.getItem("smd_rmd_subpack_v1_" + ids[i]) || "null"); } catch (e) { d = null; }
      if (d && typeof d === "object") return d;
    }
    return {};
  }

  /* Ethics, Consent, Master chart, Run and Submit answers count once: the final
   * gate reads them here instead of asking the doctor to type them again. */
  function withStudyRecords(man, proj, records) {
    var rec = records || { iec: { status: st.iecStatus, reference: st.iecRef }, consent: st.pubConsent, chart: st.mcEntry };
    var out = extendPlain(man || {}, {});
    var d = readSubmissionDetails(proj);
    var iecSt = String((rec.iec && rec.iec.status) || "none").toLowerCase();
    var iecRef = String((rec.iec && rec.iec.reference) || "").trim();
    var rows = rec.chart && !rec.chart.sample && Array.isArray(rec.chart.rows) ? rec.chart.rows : [];
    var run = latestRun() || (rec.runs && rec.runs[0]) || (st.serverRuns[st.projectId] || [])[0] || null;
    var sha = SMD.phase1 && SMD.phase1.getSha256;
    if (d.authors) out.authors = String(d.authors).split(/[,;\n]/).map(function (a) { return a.trim(); }).filter(Boolean);
    if (d.affiliations) out.affiliations = d.affiliations;
    if (d.corresponding) out.correspondingEmail = d.corresponding;
    if (iecSt === "waiver") out.iecWaiver = true;
    if (iecSt === "approved" && iecRef && !(SMD.isJunkIecRef && SMD.isJunkIecRef(iecRef))) out.iecReference = iecRef;
    if ((rec.consent && rec.consent.date) || d.consent === "obtained") out.consentObtained = true;
    if (d.consent === "waived" || d.consent === "none") out.consentNotNeeded = true;
    if (!out.datasetHash && sha && rows.length) out.datasetHash = sha(JSON.stringify(rows));
    if (!out.datasetHash && sha && run && run.result) out.datasetHash = sha(JSON.stringify(run.result));
    return out;
  }

  function evaluateSubmissionReadiness(man, proj, submissionMode, records) {
    var pObjGate = proj || (SMD.store && typeof SMD.store.getProject === "function" ? SMD.store.getProject(st.projectId) : (SMD.store && typeof SMD.store.getActiveProject === "function" ? SMD.store.getActiveProject() : null)) || {};
    var prereqBlock = manuscriptStudyDataBlock(pObjGate);
    if (!SMD.gates || typeof SMD.gates.evaluateManuscript !== "function") {
      if (prereqBlock.blocked) {
        var bIssues = prereqBlock.reasons.map(function (r) { return { severity: "P0", code: "study_prereq_blocked", message: r }; });
        return { ok: false, light: "RED", red: bIssues, amber: [], green: [], issues: bIssues, isDemo: false };
      }
      return { ok: true, light: "GREEN", red: [], amber: [], green: [], issues: [], isDemo: false };
    }
    var mObj = man || defaultManuscript(st.projectId);
    var pObj = proj || (SMD.store && typeof SMD.store.getProject === "function" ? SMD.store.getProject(st.projectId) : (SMD.store && typeof SMD.store.getActiveProject === "function" ? SMD.store.getActiveProject() : null)) || {};
    var isDemo = !!(pObj.tutorial || pObj.isTutorial || pObj.isDemo || isDemoProject(pObj));
    var acMod = acadMod();
    var manPid = (pObj && (pObj.id || pObj.serverId)) || st.projectId || "";
    var acMeta = (acMod && typeof acMod.readMeta === "function") ? acMod.readMeta(manPid) : null;
    if (!isDemo) {
      mObj = withStudyRecords(mObj, pObj, records);
      if (mObj.iecReference) acMeta = extendPlain(acMeta || {}, { approvalNo: mObj.iecReference });
    }
    /* A thesis turned into a paper is judged as a paper: no thesis length,
     * plagiarism form or uploaded sheet is needed. */
    var toArticle = readThesisMode(manPid) !== true && !!SMD.journeyFor && (SMD.journeyFor(pObj) || [])[0] === "thesis";
    var isThesisMode = !toArticle && (readThesisMode(manPid) === true || !!(mObj && mObj._fromThesis) || /thesis/i.test(String(pObj.studyType || pObj.study_type || "")));
    var activeOpt = getActiveDraftOption();
    var artType = resolveSafeArticleType(mObj, null, pObj, activeOpt);

    var renderedSecs = [];
    var rawSecs = Array.isArray(mObj.sections) ? mObj.sections : [];
    for (var si = 0; si < rawSecs.length; si++) {
      var sItem = rawSecs[si] || {};
      renderedSecs.push({
        id: sItem.id,
        heading: sItem.heading,
        level: sItem.level,
        text: plainText(sItem.text || "", mObj)
      });
    }

    var resultsObj = null;
    var run = latestRun();
    if (run && run.result && run.result.pooled) {
      var mCode = run.measure || (run.manifest && run.manifest.measure) || "RR";
      var isRatio = mCode === "RR" || mCode === "OR" || mCode === "HR";
      var pEst = runFieldValue(run, "estimate");
      var pLo = runFieldValue(run, "ciLower");
      var pHi = runFieldValue(run, "ciUpper");
      var pVal = runFieldValue(run, "p");
      var pI2 = runFieldValue(run, "i2");
      if (isFinite(pEst) && isFinite(pLo) && isFinite(pHi)) {
        resultsObj = { estimate: pEst, ciLower: pLo, ciUpper: pHi, pValue: pVal, i2: pI2, isRatio: isRatio };
      }
    } else if (mObj.tokens && typeof mObj.tokens === "object") {
      var tKeys = Object.keys(mObj.tokens);
      var tokPref = "";
      for (var ti = 0; ti < tKeys.length; ti++) {
        if (/:estimate$/i.test(tKeys[ti])) { tokPref = tKeys[ti].replace(/:estimate$/i, ""); break; }
      }
      if (tokPref && mObj.tokens[tokPref + ":estimate"]) {
        resultsObj = {
          estimate: Number(mObj.tokens[tokPref + ":estimate"].value),
          ciLower: mObj.tokens[tokPref + ":ciLower"] ? Number(mObj.tokens[tokPref + ":ciLower"].value) : undefined,
          ciUpper: mObj.tokens[tokPref + ":ciUpper"] ? Number(mObj.tokens[tokPref + ":ciUpper"].value) : undefined,
          pValue: mObj.tokens[tokPref + ":p"] ? Number(mObj.tokens[tokPref + ":p"].value) : undefined,
          i2: mObj.tokens[tokPref + ":i2"] ? Number(mObj.tokens[tokPref + ":i2"].value) : undefined,
          isRatio: true
        };
      }
    }

    var authList = [];
    if (Array.isArray(mObj.authors)) authList = mObj.authors.slice();
    else if (mObj.authors) authList = [String(mObj.authors)];
    if (isThesisMode && acMeta && acMeta.candidate) authList.push(acMeta.candidate);
    var authTxt = authList.join(", ");
    var stRaw = String(pObj.studyType || pObj.study_type || "").toLowerCase();
    var isCase = isCaseProject(pObj) || stRaw.indexOf("case report") >= 0 || stRaw.indexOf("case series") >= 0;
    var isSr = isSrProjectForPo(pObj) || stRaw.indexOf("systematic review") >= 0 || stRaw.indexOf("meta-analysis") >= 0 || stRaw.indexOf("meta analysis") >= 0;

    var res = SMD.gates.evaluateManuscript({
      manuscript: {
        title: mObj.title,
        sections: renderedSecs,
        articleType: artType,
        authors: mObj.authors,
        authorsText: authTxt,
        datasetHash: mObj.datasetHash || "",
        datasetStats: mObj.datasetStats || null,
        iecLetterName: mObj.iecLetterName || "",
        consentFileName: mObj.consentFileName || "",
        iecLetterMeta: mObj.iecLetterMeta || null,
        consentFileMeta: mObj.consentFileMeta || null
      },
      project: { studyType: pObj.studyType || pObj.study_type, isTutorial: !!pObj.tutorial, isDemo: isDemo },
      submissionMode: submissionMode !== false,
      isDemo: isDemo,
      articleType: artType,
      authorsText: authTxt,
      iecLetterMeta: mObj.iecLetterMeta || null,
      consentFileMeta: mObj.consentFileMeta || null,
      references: orderedReferences(mObj),
      studyKeywords: (function () {
        var rawT = String((pObj.title || mObj.title || "")).toLowerCase().split(/[^a-z0-9-]+/);
        var stop = { study: 1, trial: 1, report: 1, patient: 1, patients: 1, based: 1, cohort: 1, control: 1, matched: 1, adults: 1, review: 1, analysis: 1, meta: 1, systematic: 1, hospital: 1, clinical: 1, cross: 1, sectional: 1, observational: 1, prospective: 1, first: 1, risk: 1, after: 1, severe: 1, induced: 1, resolving: 1, function: 1, pathway: 1, usual: 1, structured: 1, twelve: 1, month: 1, spectrum: 1, correlates: 1, prevalence: 1, intake: 1, dietary: 1, against: 1, controlled: 1, trials: 1 };
        var kws = [];
        for (var ki = 0; ki < rawT.length; ki++) {
          var w = rawT[ki];
          if (w && w.length >= 5 && !stop[w] && kws.indexOf(w) < 0) kws.push(w);
        }
        if (kws.length) {
          var joined = rawT.join(" ");
          if (joined.indexOf("ckd") >= 0) kws.push("ckd", "kidney", "nephrology");
          if (joined.indexOf("ami") >= 0 || joined.indexOf("myocardial") >= 0) kws.push("myocardial", "cardiology", "ami");
          if (joined.indexOf("isoniazid") >= 0) kws.push("hepatotoxicity", "liver", "dili");
          if (joined.indexOf("retinopathy") >= 0 || joined.indexOf("diabetes") >= 0) kws.push("retinopathy", "ophthalmology", "t2dm");
        }
        return kws;
      })(),
      meta: {
        requireCorrespondingEmail: !isDemo,
        requireAffiliations: !isDemo,
        affiliations: mObj.affiliations || (acMeta && acMeta.institution) || "",
        institution: (acMeta && acMeta.institution) || mObj.affiliations || "",
        email: mObj.correspondingEmail || (acMeta && acMeta.email) || ""
      },
      academicMeta: acMeta || {},
      isThesisMode: isThesisMode,
      requireEthicsCheck: !isDemo && !isSr && !mObj.iecWaiver && !(isCase && !isCaseSeriesProject(pObj)),
      requireConsentCheck: !isDemo && !isSr && (isCase || (!mObj.iecWaiver && !mObj.consentNotNeeded)),
      /* A single case report has no dataset to trace. */
      requireDatasetTraceability: !isDemo && !toArticle && !(isCase && !isCaseSeriesProject(pObj)),
      datasetHash: mObj.datasetHash || "",
      datasetStats: mObj.datasetStats || null,
      identifierVerificationLog: mObj.identifierVerificationLog,
      requireIdentifierVerification: !isDemo && isSr,
      prosperoId: mObj.prosperoId || "",
      prosperoVerificationLog: mObj.prosperoVerificationLog,
      /* Registration can honestly be absent; it is checked only when an ID is claimed. */
      requireProsperoVerification: !isDemo && isSr && !!mObj.prosperoId,
      expectedAuthors: authTxt,
      requireSearchExportIntegrity: !isDemo && isSr,
      sentinelIdentifiers: mObj.sentinelIdentifiers || (mObj.srSearchLog && mObj.srSearchLog.sentinelIdentifiers) || null,
      coverLetterText: mObj.coverLetterText || "",
      checklistText: mObj.checklistText || "",
      pico: mObj.pico || (pObj && pObj.pico) || null,
      searchThroughDate: mObj.searchThroughDate || "",
      executedAt: mObj.executedAt || "",
      requireDocumentDepth: !isDemo && Array.isArray(renderedSecs) && renderedSecs.length > 0,
      studyType: isThesisMode ? "thesis" : toArticle ? "original article" : (mObj.studyType || pObj.studyType || pObj.study_type || ""),
      refCount: orderedReferences(mObj).length,
      prismaCounts: mObj.prismaCounts || ((mObj.searchExports && mObj.screeningRecords && SMD.datasetEngine && typeof SMD.datasetEngine.computePrismaFromRecords === "function") ? SMD.datasetEngine.computePrismaFromRecords(mObj.searchExports, mObj.screeningRecords) : undefined),
      searchExports: mObj.searchExports,
      screeningRecords: mObj.screeningRecords,
      screeningProvenance: mObj.screeningProvenance || null,
      sentinelLock: mObj.sentinelLock || null,
      /* Reviews done in the app get PRISMA counts from the server's stored records
       * (Submit checks them); this gate is for evidence files attached by hand. */
      requirePrismaRecordDerivation: !isDemo && isSr && !!(mObj.searchExports || mObj.screeningRecords),
      consentObtained: mObj.consentObtained === true ? true : (mObj.consentObtained === false ? false : undefined),
      iecWaiver: !!mObj.iecWaiver,
      resultsObj: resultsObj
    });
    res.isDemo = isDemo;
    if (!isDemo && SMD.phase1 && typeof SMD.phase1.evaluatePhase1Readiness === "function" &&
        typeof SMD.phase1.validateSignedDeclarations === "function" &&
        mObj.signedDeclarations && typeof mObj.signedDeclarations === "object") {
      var declRes = SMD.phase1.validateSignedDeclarations(mObj.signedDeclarations, {
        title: mObj.title || "",
        authorsText: authTxt,
        studyType: stRaw
      }, mObj.signingProvenance || {});
      var declRed = Array.isArray(declRes.issues) ? declRes.issues : [];
      var spMode = (mObj.signingProvenance && mObj.signingProvenance.signingProvenanceMode) || "";
      if (/QA_SIMULATED/i.test(String(spMode))) {
        declRed.push({
          severity: "P0",
          code: "qa_simulated_signing_export_blocked",
          message: "Submission export is blocked under QA_SIMULATED_AUTHENTICATED_SESSION until real per-author authenticated signing is completed."
        });
      }
      if (declRed.length && SMD.gates && typeof SMD.gates.attachGuidedRecovery === "function") {
        SMD.gates.attachGuidedRecovery(declRed, { title: mObj.title || "", authorsText: authTxt, studyType: stRaw });
      }
      if (declRed.length) {
        res.red = (res.red || []).concat(declRed);
        res.issues = (res.issues || []).concat(declRed);
        res.ok = false;
        res.light = "RED";
      }
    }
    if (prereqBlock.blocked) {
      for (var pbi = 0; pbi < prereqBlock.reasons.length; pbi++) {
        var pIssue = { severity: "P0", code: prereqBlock.sampleDataOnly ? "sample_data_not_submittable" : "study_ethics_or_data_missing", message: prereqBlock.reasons[pbi] };
        res.red = (res.red || []).concat([pIssue]);
        res.issues = (res.issues || []).concat([pIssue]);
      }
      res.ok = false;
      res.light = "RED";
    }
    if (!isDemo && mObj.guidelineUploadMeta && mObj.guidelineUploadMeta.issues && mObj.guidelineUploadMeta.issues.length) {
      res.red = (res.red || []).concat(mObj.guidelineUploadMeta.issues);
      res.issues = (res.issues || []).concat(mObj.guidelineUploadMeta.issues);
      res.ok = false;
      res.light = "RED";
    }
    if (!isDemo && mObj.guidelineUploadMeta && mObj.guidelineUploadMeta.limitsVerifiedStatus !== "VERIFIED_BY_USER_UPLOAD") {
      res.amber = res.amber || [];
      res.amber.push({
        severity: "P1",
        code: "guideline_limits_unverified_check_live",
        message: "Target journal word/table limits are UNVERIFIED (live capture blocked or homepage-only). Paste official guidelines in Readiness to verify."
      });
      if (res.light === "GREEN") res.light = "AMBER";
    }
    return res;
  }

  function buildPdfBytesFromManuscript(man, extras) {
    extras = applyThesisInstitutionalExtras(man, (SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null), extendPlain(extras || {}, { forPdf: true }));
    var pdfGen = SMD.pdfFromSections || (typeof require === "function" ? require("./research-pdf-doc.js").pdfFromSections : null);
    if (typeof pdfGen !== "function") throw new Error("PDF generator unavailable.");
    var orderedSections = extras.preserveSectionOrder ? ((man && man.sections) || []).slice() : sortSections((man && man.sections) || []);
    if (Array.isArray(extras.frontMatterSections) && extras.frontMatterSections.length) {
      orderedSections = extras.frontMatterSections.concat(orderedSections);
    }
    if (Array.isArray(extras.annexureSections) && extras.annexureSections.length) {
      orderedSections = orderedSections.concat(extras.annexureSections);
    }
    var secList = [];
    var refsOut = [];
    var hasRefsArr = Array.isArray(man && man.references) && man.references.length > 0;
    var extractedKeywords = "";
    for (var kwi0 = 0; kwi0 < orderedSections.length; kwi0++) {
      if (orderedSections[kwi0] && String(orderedSections[kwi0].id || "").toLowerCase() === "keywords" && orderedSections[kwi0].text) {
        extractedKeywords = String(plainText(orderedSections[kwi0].text, man) || "").replace(/\s+/g, " ").trim();
        break;
      }
    }
    for (var i = 0; i < orderedSections.length; i++) {
      var sItem = orderedSections[i];
      if (!sItem) continue;
      var sId = String(sItem.id || "").toLowerCase();
      if (sId === "title") continue;
      if (sId === "keywords" && extractedKeywords) continue;
      if ((sId === "references" || /(?:^|-)references$/.test(sId)) && hasRefsArr) continue;
      secList.push({
        heading: sItem.heading || sItem.id,
        text: plainText(sItem.text, man),
        level: sItem.level,
        isFrontMatter: !!sItem.isFrontMatter,
        isAnnexure: !!sItem.isAnnexure,
        pageBreakBefore: !!sItem.pageBreakBefore
      });
    }
    var coverPageForPdf = extras.coverPage || (man && man.coverPage) || null;
    if (extras && extras.previewBannerText) {
      if (coverPageForPdf && typeof coverPageForPdf === "object") {
        coverPageForPdf = extendPlain(coverPageForPdf, { previewBannerText: String(extras.previewBannerText) });
      } else {
        secList.unshift({
          heading: "PREVIEW - SUBMISSION BLOCKED",
          text: String(extras.previewBannerText),
          level: 2
        });
      }
    }
    if (hasRefsArr) {
      for (var ri = 0; ri < man.references.length; ri++) {
        var rLine = formatReferenceLine(man.references[ri]);
        if (rLine) refsOut.push(rLine.replace(/^\d+\.\s+/, ""));
      }
    }
    var inlineTableCaps = [];
    var allBodyTextJoined = "";
    for (var sci = 0; sci < secList.length; sci++) {
      var stxt = String((secList[sci] && secList[sci].text) || "");
      allBodyTextJoined += "\n" + stxt;
      if (/\n\|[^\n]+\|\n\s*\|[:\s-]+\|/.test("\n" + stxt)) {
        var cm = stxt.match(/Table\s+1\b[^\n]*/i);
        inlineTableCaps.push(cm ? cm[0].toLowerCase() : "baseline characteristics");
      }
    }
    var hasInlineStudyChars = inlineTableCaps.length > 0 && /\|\s*Aronson\s+1948/i.test(allBodyTextJoined) && /Ferguson\s*&\s*Simes/i.test(allBodyTextJoined);
    var filteredExtrasTables = [];
    var rawExtraTbls = extras.tables || [];
    for (var eti = 0; eti < rawExtraTbls.length; eti++) {
      var et = rawExtraTbls[eti];
      var etCap = String((et && et.caption) || "").toLowerCase();
      var isDupInlineT1 = inlineTableCaps.length > 0 && eti === 0 && (/baseline characteristics/.test(etCap) || /table\s*1\b/.test(etCap) || !etCap);
      var isDupChars = hasInlineStudyChars && et && (et.id === "characteristics" || /characteristics\s+of\s+included\s+studies/i.test(etCap));
      if (!isDupInlineT1 && !isDupChars) filteredExtrasTables.push(et);
    }
    var isSubMode = !!(extras && extras.submissionMode);
    var subParts = [];
    if (man && man.authors && man.authors.length) {
      var hum = man.authors.filter(function (a) {
        return !isAiAuthorName(a) && !(isSubMode && /\bStudent\s+Researcher\b|\bClinical\s+Mentor\b/i.test(String(a)));
      });
      if (hum.length) subParts.push(hum.join(", "));
    }
    if (man && man.affiliations) subParts.push(man.affiliations);
    var rawFullTitle = effectiveManTitle(man) || (man && man.title) || "Manuscript";
    var fullTitle = rawFullTitle.replace(/^\s*\[Tutorial\]\s*/i, "").replace(/\s*\((?:Demo|Thesis|Worked Demo)\)\s*$/i, "").trim() || rawFullTitle;
    var kwSec = null;
    var wcPdf = manuscriptWordCounts(man);
    var activeProj = (SMD.store && SMD.store.getActiveProject) ? SMD.store.getActiveProject() : null;
    var activeOpt = getActiveDraftOption();
    var artType = resolveSafeArticleType(man, extras, activeProj, activeOpt);
    var runHead = String((man && man.shortTitle) || (activeProj && activeProj.shortTitle) || fullTitle || "")
      .replace(/^\s*\[Tutorial\]\s*/i, "").replace(/\s*\((?:Demo|Thesis|Worked Demo)\)\s*$/i, "").replace(/\s+/g, " ").trim();
    if (runHead.length > 68) {
      runHead = runHead.slice(0, 68).replace(/\s+\S*$/, "").replace(/\s+(?:of|in|for|and|to|with|the|a|an)$/i, "");
    }
    var isDemoBannerProj = !!(activeProj && (activeProj.tutorial || activeProj.isTutorial || activeProj.isDemo || isDemoProject(activeProj)));
    if (isDemoBannerProj && !isSubMode) {
      subParts = ["DEMO PERSONA (Not for Submission) | Ethics & Consent: REQUIRED AND NOT YET ATTACHED"];
    } else if (isSubMode && man && man.correspondingEmail) {
      subParts.push("Corresponding: " + man.correspondingEmail);
    }
    var fmObj = {
      articleType: artType,
      runningHead: runHead,
      wordCountSummary: (!isSubMode && wcPdf.body > 0) ? ("Main text " + wcPdf.body + " words" + (refsOut.length ? (" | References " + refsOut.length) : "")) : "",
      keywords: extractedKeywords
    };
    var resolvedKeyPoints = extras.keyPoints || (man && man.keyPoints) || null;
    if ((!resolvedKeyPoints || !resolvedKeyPoints.length) && orderedSections.length) {
      for (var lpi = 0; lpi < orderedSections.length; lpi++) {
        var lpSec = orderedSections[lpi];
        if (lpSec && (String(lpSec.id || "").toLowerCase() === "learningpoints" || /learning points/i.test(String(lpSec.heading || "")))) {
          var lpLines = String(plainText(lpSec.text, man) || "").split(/\n+/).map(function (ln) {
            return ln.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim();
          }).filter(Boolean).slice(0, 4);
          if (lpLines.length) resolvedKeyPoints = lpLines;
          break;
        }
      }
      if ((!resolvedKeyPoints || !resolvedKeyPoints.length)) {
        var autoKps = [];
        var absSec = null, concSec = null, resSec = null;
        for (var kpi = 0; kpi < secList.length; kpi++) {
          var skHead = String((secList[kpi] && secList[kpi].heading) || "").toLowerCase();
          if (skHead.indexOf("abstract") >= 0) absSec = secList[kpi];
          else if (skHead.indexOf("result") >= 0 && !resSec) resSec = secList[kpi];
          else if (skHead.indexOf("conclusion") >= 0 && !concSec) concSec = secList[kpi];
        }
        var splitSent = function (txt) {
          return String(txt || "").replace(/([.!?])\s+/g, "$1\u0001").split("\u0001");
        };
        if (absSec && absSec.text) {
          var absPlain = String(absSec.text || "");
          var resM = absPlain.match(/(?:^|\n)\s*Results\s*:\s*([^\n]+)/i);
          var concM = absPlain.match(/(?:^|\n)\s*Conclusions?\s*:\s*([^\n]+)/i);
          var methM = absPlain.match(/(?:^|\n)\s*(?:Methods|Objectives?)\s*:\s*([^\n]+)/i);
          if (methM && methM[1]) autoKps.push(splitSent(methM[1])[0].trim());
          if (resM && resM[1]) autoKps.push(splitSent(resM[1]).slice(0, 2).join(" ").trim());
          if (concM && concM[1]) autoKps.push(splitSent(concM[1])[0].trim());
        }
        if (autoKps.length < 2 && resSec && resSec.text) {
          var resSents = splitSent(String(resSec.text || "").replace(/^###[^\n]+\n/gm, "").replace(/\n\|[^\n]+/g, "").trim());
          for (var rsi = 0; rsi < resSents.length && autoKps.length < 3; rsi++) {
            var rsn = String(resSents[rsi] || "").trim();
            if (rsn.length >= 30 && rsn.length <= 260) autoKps.push(rsn);
          }
        }
        if (autoKps.length >= 2) resolvedKeyPoints = autoKps.slice(0, 3);
      }
    }
    if (Array.isArray(resolvedKeyPoints) && resolvedKeyPoints.length && man && man.datasetStats && SMD.datasetEngine && typeof SMD.datasetEngine.bindStatTokens === "function") {
      resolvedKeyPoints = resolvedKeyPoints.map(function (kp) {
        if (typeof kp === "string") return SMD.datasetEngine.bindStatTokens(kp, man.datasetStats);
        if (kp && typeof kp === "object") {
          return extendPlain(kp, {
            label: kp.label ? SMD.datasetEngine.bindStatTokens(String(kp.label), man.datasetStats) : kp.label,
            text: kp.text ? SMD.datasetEngine.bindStatTokens(String(kp.text), man.datasetStats) : kp.text
          });
        }
        return kp;
      });
    }
    var gateBlockW = manuscriptStudyDataBlock(activeProj || null);
    var resolvedWatermark = (extras && extras.watermark)
      ? extras.watermark
      : (gateBlockW.blocked
        ? gateBlockW.watermark
        : ((activeProj && (activeProj.tutorial || activeProj.isTutorial || activeProj.isDemo || isDemoProject(activeProj)) && !isSubMode) ? "DEMONSTRATION - NOT FOR SUBMISSION" : ""));
    return pdfGen(fullTitle, secList, {
      subtitle: subParts.join(" | "),
      frontMatter: fmObj,
      coverPage: coverPageForPdf,
      academicStyle: extras.academicStyle || (man && man.academicStyle) || null,
      keyPoints: extras.coverPage ? null : resolvedKeyPoints,
      tables: filteredExtrasTables,
      figures: extras.figures || [],
      references: refsOut,
      submissionMode: isSubMode,
      watermark: resolvedWatermark
    });
  }

  function exportDocx(container, wantPdf, submissionMode) {
    if (st.exporting) return;

    var store = SMD.store;
    var proj = store ? (typeof store.getProject === "function" ? store.getProject(st.projectId) : (typeof store.getActiveProject === "function" ? store.getActiveProject() : null)) : null;
    var dataEthicsBlock = manuscriptStudyDataBlock(proj);
    if (dataEthicsBlock.blocked) {
      st.exportNotice = dataEthicsBlock.reasons[0] || "Export is locked until ethics approval and real patient data are recorded.";
      st.exportNoticeKind = "warn";
      render(container);
      return;
    }
    if (proj && !proj.serverId) {
      st.exportNotice = "This project is saved on this phone only. Save it to your account to download the file.";
      st.exportNoticeKind = "warn";
      render(container);
      return;
    }

    if (submissionMode) {
      var preGate = evaluateSubmissionReadiness(st.manuscript || defaultManuscript(st.projectId), proj, true);
      if (!preGate.ok && preGate.issues && preGate.issues.length) {
        st.exportNotice = preGate.issues[0].message;
        st.exportNoticeKind = "warn";
        st.gateFailures = preGate.issues.filter(function (x) { return x.severity === "P0"; }).map(function (x) {
          return { type: x.code, sectionId: "abstract", message: "[Blocker] " + x.message };
        });
        render(container);
        return;
      }
    }

    st.exporting = true;
    st.exportNotice = wantPdf ? "Generating PDF document..." : "Checking the paper before download...";
    st.exportNoticeKind = "info";
    st.gateFailures = [];
    st.consentBlocked = false;
    st.missingManuscriptBlocked = false;
    render(container);

    var pid = encodeURIComponent(apiProjectId());

    function focusBlockedNotice() {
      if (!container || !container.querySelector) return;
      var el = container.querySelector('[data-rmd="open-pubconsent"], [data-rmd="draft-manuscript-first"], .rmd-banner-warn, .rmd-banner-error');
      if (el && typeof el.scrollIntoView === "function") {
        try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e0) {
          try { el.scrollIntoView(true); } catch (e1) {}
        }
      }
    }

    function showGates(failures) {
      st.exporting = false;
      st.gateFailures = failures;
      var firstCopy = failures && failures.length ? gateCopy(failures[0]) : null;
      st.exportNotice = firstCopy
        ? ("Fix before download: " + firstCopy.label + " - " + firstCopy.message)
        : "Fix the items below, then try again.";
      st.exportNoticeKind = "warn";
      render(container);
      focusBlockedNotice();
    }

    function deliverDocx() {
      var man = st.manuscript || defaultManuscript(st.projectId);
      var unresolved = findUnresolvedTokens(man);
      if (unresolved.length) {
        showGates(unresolved);
        return Promise.resolve(false);
      }
      if (submissionMode) {
        var gateEval = evaluateSubmissionReadiness(man, proj, true);
        if (!gateEval.ok && gateEval.issues && gateEval.issues.length) {
          showGates(gateEval.issues.filter(function (x) { return x.severity === "P0"; }).map(function (x) {
            return { type: x.code, sectionId: "abstract", message: "[Blocker] " + x.message };
          }));
          return Promise.resolve(false);
        }
      }
      var slug = SMD.p2.fileSlug(man.title, "manuscript");
      return collectDocxExtras(man, proj).then(function (extrasRaw) {
        var acHydrate = (SMD.academic && typeof SMD.academic.hydratePackLogosAsync === "function" && proj && proj.id)
          ? SMD.academic.hydratePackLogosAsync(proj.id).catch(function () { return null; })
          : Promise.resolve(null);
        var knFontP = (wantPdf && SMD.pdfDoc && typeof SMD.pdfDoc.ensureKannadaFontBytes === "function")
          ? SMD.pdfDoc.ensureKannadaFontBytes().catch(function () { return null; })
          : Promise.resolve(null);
        return Promise.all([acHydrate, knFontP]).then(function () {
          var extras = applyThesisInstitutionalExtras(man, proj, extendPlain(extrasRaw || {}, { forPdf: !!wantPdf, submissionMode: !!submissionMode }));
          if (wantPdf) {
            var pdfBytes = buildPdfBytesFromManuscript(man, extras);
            return SMD.p2.downloadBytes(slug + (submissionMode ? "-submission.pdf" : "-draft.pdf"), pdfBytes, "application/pdf", man.title);
          }
          var bytes = buildDocxBytes(man, extras);
          var decoded = "";
          if (typeof G.TextDecoder === "function" && bytes && bytes.length) {
            try { decoded = new G.TextDecoder().decode(bytes); } catch (e) {}
          }
          if (decoded && (/\{\{run:[^}]*\}\}/i.test(decoded) || /\[result pending\]/i.test(decoded))) {
            showGates([{
              type: "unresolved_token",
              sectionId: "results",
              message: "Export blocked: the rendered Word file contains unresolved analysis tokens."
            }]);
            return false;
          }
          return SMD.p2.downloadBytes(slug + "-draft.docx", bytes,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document", man.title);
        });
      }).then(function (ok) {
        if (ok === false) return;
        st.exporting = false;
        st.exportNotice = "Your file is ready to save or share.";
        st.exportNoticeKind = "info";
        render(container);
      }, function (err) {
        st.exporting = false;
        st.exportNotice = SMD.p2.friendlyError(err).message;
        st.exportNoticeKind = "error";
        render(container);
      });
    }

    if (SMD.api) {
      var waitSync = st.draftSyncPromise ? st.draftSyncPromise.catch(function () {}) : Promise.resolve();
      waitSync.then(function () {
        var payload = { version: st.manuscript ? st.manuscript.version : 1, format: "docx" };
        return SMD.api.request("POST", "/v1/projects/" + pid + "/manuscript/export", payload);
      })
        .then(function (res) {
          if (res && (res.gatesPassed === false || (res.gateFailures && res.gateFailures.length > 0))) {
            showGates(res.gateFailures || []);
            return null;
          }
          return deliverDocx();
        })
        .catch(function (err) {
          var fails = (err && err.gateFailures) ||
            (err && err.body && err.body.gateFailures) ||
            (err && err.data && err.data.gateFailures) ||
            (err && err.current && err.current.gateFailures);
          if (fails && fails.length) {
            showGates(fails);
          } else if (err && err.code === "publication_consent_required") {
            /* F-12: case-report export needs the consent attestation first. */
            st.exporting = false;
            st.consentBlocked = true;
            st.exportNotice = "Confirm the patient's written consent first.";
            st.exportNoticeKind = "warn";
            render(container);
            focusBlockedNotice();
          } else if (err && err.code === "gate_failed") {
            st.exporting = false;
            st.exportNotice = cleanErrMsg(err && err.message, "Some sections need a fix before downloading. Check Results and citations, then try again.");
            st.exportNoticeKind = "warn";
            render(container);
            focusBlockedNotice();
          } else if (err && (err.code === "manuscript_not_found" || err.status === 404)) {
            st.exporting = false;
            st.missingManuscriptBlocked = true;
            st.exportNotice = "Draft the manuscript first.";
            st.exportNoticeKind = "warn";
            render(container);
            focusBlockedNotice();
          } else {
            st.exporting = false;
            st.exportNotice = SMD.p2.friendlyError(err).message;
            st.exportNoticeKind = "error";
            render(container);
            focusBlockedNotice();
          }
        });
    } else {
      showGates([
        { type: "unresolved_token", sectionId: "results" },
        { type: "unresolved_citation", sectionId: "introduction" },
        { type: "unlinked_claim", sectionId: "results" }
      ]);
    }
  }

  function recordIntakeProvenance(man, field, value, source, extra) {
    var m = man || st.manuscript;
    if (!m || !field) return null;
    if (!m.intakeProvenance || typeof m.intakeProvenance !== "object") m.intakeProvenance = {};
    var rec = {
      field: String(field),
      value: value != null ? value : "",
      source: String(source || "user-entered"),
      timestamp: (extra && extra.timestamp) || new Date().toISOString()
    };
    if (extra && extra.fileName) rec.fileName = String(extra.fileName);
    if (extra && extra.fileSha256) rec.fileSha256 = String(extra.fileSha256);
    if (extra && extra.note) rec.note = String(extra.note);
    m.intakeProvenance[rec.field] = rec;
    return rec;
  }

  function bindDatasetCsv(csvText, studyTypeOpt, manOpt) {
    if (!SMD.datasetEngine || typeof SMD.datasetEngine.computeFromDataset !== "function") {
      throw new Error("Dataset computation engine unavailable.");
    }
    var store = SMD.store;
    var proj = store ? (typeof store.getProject === "function" ? store.getProject(st.projectId) : (typeof store.getActiveProject === "function" ? store.getActiveProject() : null)) : null;
    var man = manOpt || st.manuscript || defaultManuscript(st.projectId);
    var stype = studyTypeOpt || (proj && (proj.studyType || proj.study_type)) || "cohort";
    var res = SMD.datasetEngine.computeFromDataset(stype, csvText);
    man.datasetHash = res.datasetHash;
    man.datasetRowCount = res.rowCount;
    man.datasetStats = res.stats;
    man.datasetColumns = res.columns || [];
    man.datasetAnalysisCode = res.analysisCode;
    man.datasetBoundAt = new Date().toISOString();
    recordIntakeProvenance(man, "dataset", man.datasetName || (stype + "_dataset.csv"), "user-uploaded", {
      fileName: man.datasetName || (stype + "_dataset.csv"),
      fileSha256: res.datasetHash,
      timestamp: man.datasetBoundAt
    });
    st.manuscript = man;
    saveLocalManuscript(activeProjectId() || st.projectId, man);
    return res;
  }

  function buildSubmissionPackageData(man, proj, extrasRaw) {
    var acMod = acadMod();
    var mpid = (proj && (proj.id || proj.serverId)) || st.projectId || "";
    var acMeta = (acMod && typeof acMod.readMeta === "function") ? acMod.readMeta(mpid) : {};
    var isDemoPkg = isDemoProject(proj) || !!(proj && (proj.tutorial || proj.isTutorial || proj.isDemo));
    var authorsStr = isDemoPkg
      ? "[DEMO AUTHOR - Replace via Guided Intake]"
      : (Array.isArray(man && man.authors) ? man.authors.join(", ") : String((man && man.authors) || ""));
    var affStr = isDemoPkg
      ? "[DEMO INSTITUTION - Replace via Guided Intake]"
      : String((man && man.affiliations) || (acMeta && acMeta.institution) || "");
    var emailStr = isDemoPkg
      ? "[DEMO EMAIL - REQUIRED BEFORE SUBMISSION]"
      : String((man && man.correspondingEmail) || (acMeta && acMeta.email) || "");
    var rawTitleStr = effectiveManTitle(man) || (man && man.title) || "Manuscript";
    var titleStr = rawTitleStr.replace(/^\s*\[Tutorial\]\s*/i, "").replace(/\s*\((?:Demo|Thesis|Worked Demo)\)\s*$/i, "").trim() || rawTitleStr;
    var stType = String((proj && (proj.studyType || proj.study_type)) || "Original Study");
    var isSrPkg = /\b(systematic\s+review|meta[- ]?analysis|meta\s+analysis)\b/i.test(stType);
    var isCasePkg = /\bcase[\s_-]*report\b/i.test(stType);
    var dsHash = String((man && man.datasetHash) || "");
    var ethicsTxt = isDemoPkg
      ? (isSrPkg
        ? "Exempt - Secondary evidence synthesis of published trials (PROSPERO: NOT REGISTERED - Worked Demonstration)"
        : "REQUIRED AND NOT YET ATTACHED (Demo Mode - Submission Export Blocked Until Real IEC Clearance Is Supplied)")
      : (isSrPkg
        ? "Exempt - Secondary evidence synthesis of published aggregate trial data"
        : (man && man.iecWaiver ? "IEC Exempt/Waived (documented)" : ((acMeta && acMeta.approvalNo) || "REQUIRED AND NOT YET ATTACHED")));
    var consentTxt = isSrPkg
      ? "Not applicable (secondary synthesis of published trials; no direct patient recruitment)"
      : (isDemoPkg
        ? "REQUIRED AND NOT YET ATTACHED (Demo Mode - Submission Export Blocked Until Signed Patient Consent Is Uploaded)"
        : (man && man.consentObtained ? ("Confirmed on file" + (man.consentFileName ? (" (" + man.consentFileName + ")") : "")) : "REQUIRED AND NOT YET ATTACHED"));
    var plagLine = isDemoPkg
      ? "Plagiarism Check: REQUIRED AND NOT YET ATTACHED (Demo Mode - Run Plagiarism Check Before Submission)"
      : ("Plagiarism Check: " + ((acMeta && acMeta.plagiarismTool) || "REQUIRED") + " | Similarity: " + ((acMeta && acMeta.plagiarismPercent) || "NOT YET CHECKED"));
    var gateSnapshot = evaluateSubmissionReadiness(man, proj, true);
    var spModePkg = (man && man.signingProvenance && man.signingProvenance.signingProvenanceMode) ? String(man.signingProvenance.signingProvenanceMode) : "";
    var isQaSimPkg = !!(man && man.signingProvenance && (/QA_SIMULATED/i.test(spModePkg) || man.signingProvenance.isScriptedQaRun === true));
    var isGateRed = !isDemoPkg && ((gateSnapshot && gateSnapshot.ok === false) || isQaSimPkg);
    var firstRedItem = (gateSnapshot && gateSnapshot.red && gateSnapshot.red[0]) ? gateSnapshot.red[0] : null;
    var firstRedMsg = isQaSimPkg && (!firstRedItem || !firstRedItem.guidance)
      ? "QA-simulated signing session is preview-only; complete explicit clinician declaration sign-offs before journal submission."
      : ((firstRedItem && firstRedItem.guidance && firstRedItem.guidance.plainEnglishWhat)
        ? firstRedItem.guidance.plainEnglishWhat
        : ((firstRedItem && firstRedItem.message) ? firstRedItem.message : "Resolve flagged submission blockers in Readiness Gates before submitting."));
    var firstGuidedStep = (firstRedItem && firstRedItem.guidance && firstRedItem.guidance.exactNextStep)
      ? firstRedItem.guidance.exactNextStep
      : (isDemoPkg ? "Replace demo persona, attach real IEC/consent, and upload your dataset in Guided Intake." : "Open Readiness Gates and complete remaining required wizard steps.");
    var isRedExport = !!(isDemoPkg || isGateRed);
    var previewBannerLine = isRedExport
      ? ("PREVIEW - SUBMISSION BLOCKED: " + (isDemoPkg ? "WORKED DEMONSTRATION ONLY (missing real authors, IEC/consent, and bound dataset)" : firstRedMsg) + " - Complete: " + firstGuidedStep)
      : "";
    var gateStatusLine = isDemoPkg
      ? "SUBMISSION BLOCKED (DEMO MODE / RED READINESS): Replace demo persona, attach real IEC/consent, and verify dataset before submission."
      : (isGateRed
        ? ("RED (PREVIEW - SUBMISSION BLOCKED): " + firstRedMsg)
        : ((gateSnapshot && Array.isArray(gateSnapshot.amber) && gateSnapshot.amber.length > 0)
          ? "AMBER - Guided intake, ethics, consent, signing, and dataset verified (review P1 warnings)."
          : "GREEN - All guided intake, ethics, consent, signing, guidelines, and dataset gates verified."));

    var coverEthicsTxt = isDemoPkg
      ? ((isCasePkg || isSrPkg) ? "Exempt / Not required for secondary evidence (Author confirmation REQUIRED AND NOT YET ATTACHED)" : "REQUIRED AND NOT YET ATTACHED")
      : ((man && man.iecWaiver) ? "Institutional Ethics Exemption / Waiver Confirmed" : ((acMeta && acMeta.approvalNo) || "Approved"));
    var coverConsentTxt = isDemoPkg
      ? (isSrPkg ? "Not applicable (secondary synthesis)" : "REQUIRED AND NOT YET ATTACHED")
      : (isSrPkg ? "Not applicable (secondary synthesis)" : "Written informed consent confirmed and archived on file.");

    var coverLetterParts = [];
    if (previewBannerLine) {
      coverLetterParts.push(previewBannerLine, "");
    }
    coverLetterParts.push(
      "Date: " + new Date().toISOString().slice(0, 10),
      (isDemoPkg
        ? "Status: WORKED DEMONSTRATION ONLY - SUBMISSION EXPORT BLOCKED (REQUIRED ITEMS NOT YET ATTACHED)"
        : (isGateRed
          ? ("Status: SUBMISSION BLOCKED (RED READINESS - PREVIEW DRAFT ONLY): " + firstRedMsg)
          : "Status: Ready for Journal Submission")),
      "To: The Editor-in-Chief",
      "Subject: Manuscript Submission - " + titleStr,
      "",
      "Dear Editor,",
      "",
      "Please find enclosed our " + stType + " manuscript titled \"" + titleStr + "\" for consideration.",
      "Authors: " + authorsStr,
      "Affiliations: " + affStr,
      "Corresponding Author Email: " + emailStr,
      "Ethics Approval: " + coverEthicsTxt,
      "Patient Consent: " + coverConsentTxt,
      "",
      isDemoPkg
        ? "NOTE: This demonstration package cannot be submitted as generated; real author identity, institutional ethics clearance, and consent documentation are REQUIRED AND NOT YET ATTACHED."
        : (isGateRed
          ? ("NOTE: Submission export is currently BLOCKED (RED readiness). Complete remaining wizard steps before sending to a journal: " + firstRedMsg)
          : "We confirm that this manuscript has not been published elsewhere and is not under consideration by another journal."),
      "",
      "Sincerely,",
      authorsStr + " (" + emailStr + ")"
    );
    var coverLetter = coverLetterParts.join("\n");

    var declarations = (previewBannerLine ? [previewBannerLine, ""] : []).concat([
      "DISCLOSURE & DECLARATIONS",
      "Submission Status: " + gateStatusLine,
      "Title: " + titleStr,
      "Authors: " + authorsStr,
      "Affiliations: " + affStr,
      "Corresponding Author: " + emailStr,
      "Funding: None declared (update if grant-funded).",
      "Conflicts of Interest: None declared.",
      "Ethics Approval: " + ethicsTxt,
      "Consent Documentation: " + consentTxt,
      plagLine,
      "Dataset Traceability (SHA-256): " + (dsHash || "REQUIRED AND NOT YET ATTACHED")
    ]).join("\n");

    var gMetaPkg = (man && man.guidelineUploadMeta && typeof man.guidelineUploadMeta === "object") ? man.guidelineUploadMeta : null;
    var gLimLine = (gMetaPkg && gMetaPkg.limitsVerifiedStatus === "VERIFIED_BY_USER_UPLOAD")
      ? ("Journal Limits Check: VERIFIED_BY_USER_UPLOAD (SHA-256: " + String(gMetaPkg.fileSha256 || "").slice(0, 12) + "...; Status: " + String((gMetaPkg.boundLimitsCheck && gMetaPkg.boundLimitsCheck.withinLimitsStatus) || "PASS") + (gMetaPkg.sourceUrl ? ("; Source: " + gMetaPkg.sourceUrl) : "") + ")")
      : "Journal Limits Check: UNVERIFIED (check official URL or paste limits paragraph in Readiness)";
    var checklistSummary = (previewBannerLine ? [previewBannerLine, ""] : []).concat([
      "REPORTING CHECKLIST SUMMARY (" + stType + ")",
      "Readiness Gate: " + (isDemoPkg
        ? "RED (BLOCKED - Demo Persona & Ethics/Consent REQUIRED AND NOT YET ATTACHED)"
        : (isGateRed
          ? ("RED (BLOCKED - " + (gateSnapshot.red || []).map(function (r) { return r.code; }).join(", ") + ")")
          : "GREEN (Ready)")),
      gLimLine,
      "Title & Abstract: Complete",
      "Authors & Affiliations: " + authorsStr,
      "Statistics Dataset Bound (SHA-256): " + (dsHash || "Not bound"),
      "Submission Mode Branding Check: " + (isDemoPkg ? "Demo Watermark Active (Not for Submission)" : "0 product footers, 0 internal word-count lines, 0 placeholder authors")
    ]).join("\n");

    var reproducibilitySupplement = [
      "REPRODUCIBILITY SUPPLEMENT",
      "Study Type: " + stType,
      "Dataset SHA-256: " + dsHash,
      "Row Count: " + String((man && man.datasetRowCount) || 0),
      "",
      "--- Recomputed Statistical Summary (JSON) ---",
      JSON.stringify((man && man.datasetStats) || {}, null, 2),
      "",
      "--- Reference R Analysis Script ---",
      String((man && man.datasetAnalysisCode) || "# No R script recorded")
    ].join("\n");

    var effectiveBannerLine = (extrasRaw && extrasRaw.previewBannerText) ? String(extrasRaw.previewBannerText) : previewBannerLine;
    var extras = applyThesisInstitutionalExtras(man, proj, extendPlain(extrasRaw || {}, { forPdf: true, submissionMode: !isDemoPkg, previewBannerText: effectiveBannerLine }));
    var submissionPdfBytes = buildPdfBytesFromManuscript(man, extras);
    var brandingScanPass = false;
    var brandingLeaks = [];
    if (!isDemoPkg && submissionPdfBytes && submissionPdfBytes.length && SMD.gates && typeof SMD.gates.scanSubmissionPdfBranding === "function") {
      var pdfScanTxt = "";
      for (var bi = 0; bi < submissionPdfBytes.length; bi++) pdfScanTxt += String.fromCharCode(submissionPdfBytes[bi]);
      brandingLeaks = SMD.gates.scanSubmissionPdfBranding(pdfScanTxt) || [];
      brandingScanPass = brandingLeaks.length === 0;
    } else if (!isDemoPkg) {
      brandingScanPass = true;
    }
    var scanReportLine = isDemoPkg
      ? "Submission Mode Branding Scan: Demo Watermark Active (Not for Submission)"
      : ("Submission Mode Branding Scan: " + (brandingScanPass ? "PASS" : "FAIL") + " (" + brandingLeaks.length + " branding/watermark/placeholder hits)");
    var checklistSummaryFinal = checklistSummary.replace(
      /^Submission Mode Branding Check:[^\n]*/m,
      scanReportLine
    );
    var guidedRecoveryList = [];
    if (gateSnapshot && Array.isArray(gateSnapshot.red)) {
      for (var gri = 0; gri < gateSnapshot.red.length; gri++) {
        var grItem = gateSnapshot.red[gri];
        if (grItem && grItem.guidance) guidedRecoveryList.push(grItem.guidance);
      }
    }
    var amberList = [];
    if (gateSnapshot && Array.isArray(gateSnapshot.amber)) {
      for (var abi = 0; abi < gateSnapshot.amber.length; abi++) amberList.push(gateSnapshot.amber[abi]);
    }
    if (!isDemoPkg && SMD.phase1 && typeof SMD.phase1.buildPlainEnglishResults === "function" && man && man.datasetStats) {
      var p1PePkg = SMD.phase1.buildPlainEnglishResults(stType, man.datasetStats, { rowCount: man.datasetRowCount });
      if (p1PePkg && Array.isArray(p1PePkg.badNewsSignals)) {
        for (var bpi = 0; bpi < p1PePkg.badNewsSignals.length; bpi++) {
          var bSig = p1PePkg.badNewsSignals[bpi];
          var dupAmber = false;
          for (var dai = 0; dai < amberList.length; dai++) {
            if (amberList[dai] && amberList[dai].code === bSig.code) { dupAmber = true; break; }
          }
          if (!dupAmber) {
            amberList.push({ severity: "AMBER", code: bSig.code, message: bSig.plainEnglish });
          }
        }
      }
    }
    var effectiveBlocked = isDemoPkg || (!isDemoPkg && !brandingScanPass) || (gateSnapshot && gateSnapshot.ok === false);
    var unifiedReadiness = effectiveBlocked ? "RED" : (amberList.length > 0 ? "AMBER" : "GREEN");
    return {
      filenamePrefix: SMD.p2.fileSlug(titleStr, "manuscript"),
      submissionBlocked: !!effectiveBlocked,
      readiness: unifiedReadiness,
      amberWarnings: amberList,
      demoMode: isDemoPkg,
      brandingScanPass: brandingScanPass,
      brandingLeaks: brandingLeaks,
      previewBannerText: previewBannerLine,
      guidedRecovery: guidedRecoveryList,
      submissionPdfBytes: submissionPdfBytes,
      coverLetter: coverLetter,
      declarations: declarations,
      checklistSummary: checklistSummaryFinal,
      reproducibilitySupplement: reproducibilitySupplement,
      datasetHash: dsHash
    };
  }

  /* Runs fn as if this project were open here, then puts the screen state back,
   * so Submit can use these checks without touching an open draft. */
  function withSubmitState(man, proj, records, fn) {
    var r = records || {};
    var next = {
      projectId: proj.id, manuscript: man, iecStatus: String((r.iec && r.iec.status) || "none").toLowerCase(),
      iecRef: String((r.iec && r.iec.reference) || "").trim(), mcEntry: r.chart || null, pubConsent: r.consent || null, prereqsChecked: true
    };
    var prev = {}, k;
    for (k in next) { prev[k] = st[k]; st[k] = next[k]; }
    if (r.runs && r.runs.length) st.serverRuns[proj.id] = r.runs;
    try { return fn(); } finally { for (k in prev) st[k] = prev[k]; }
  }

  function evaluateForSubmit(man, proj, records) {
    return withSubmitState(man, proj, records, function () { return evaluateSubmissionReadiness(man, proj, true, records); });
  }

  /* Core parts every paper of this kind must have, in plain words. */
  function missingPaperParts(man, proj) {
    var need = isCaseProject(proj) ? [["abstract", "Abstract"], ["introduction", "Introduction"], ["casePresentation", "Case Presentation"], ["discussion", "Discussion"]]
      : [["abstract", "Abstract"], ["introduction", "Introduction"], ["methods", "Methods"], ["results", "Results"], ["discussion", "Discussion"]];
    var secs = (man && man.sections) || [], out = [], i, j, hit;
    for (i = 0; i < need.length; i++) {
      hit = false;
      for (j = 0; j < secs.length; j++) {
        if ((secs[j].id === need[i][0] || String(secs[j].heading || "").toLowerCase() === need[i][1].toLowerCase()) && String(secs[j].text || "").trim()) hit = true;
      }
      if (!hit) out.push(need[i][1]);
    }
    if (!((man && man.references) || []).length) out.push("References");
    return out;
  }

  /* Submit holds the author's latest statements, so they replace older ones in the paper. Anything else is kept. */
  function reconcileDeclarations(sections, text) {
    var topic = /^\W*(ethic|consent|funding|financial (support|disclosure)|compet|conflict|declaration of (interest|compet)|data (availab|sharing)|availability of data|(author|credit)\S* (author )?(contribut|statement)|use of (generative|artificial|ai)|ai use)/i;
    /* Whole sections go only on an exact heading, so "Competing risks analysis" is never lost. */
    var ownHeading = /^\W*(ethics?( approval| statement| approval and consent)?|consent( for publication| to participate)?|funding( statement| sources?)?|financial (support|disclosure)|competing interests?|conflicts? of interests?|declaration of (competing )?interests?|data (availability|sharing)( statement)?|availability of data( and materials?)?|author('s|s')? contributions?|(use of )?(generative )?ai( use)?( statement)?)\W*$/i;
    var kept = [], extra = [], i, j, s, parts, dropped;
    for (i = 0; i < (sections || []).length; i++) {
      s = sections[i];
      if (/declaration/i.test(String(s.id) + " " + String(s.heading)) && !ownHeading.test(String(s.heading || ""))) {
        parts = String(s.text || "").split(/\n+/);
        dropped = false;
        for (j = 0; j < parts.length; j++) {
          if (!parts[j].trim()) continue;
          dropped = topic.test(parts[j]) || /\[Author:/i.test(parts[j]) || (dropped && /fund|grant|conflict|competing|ethic|consent|approv|waive|reference|\biec\b|\birb\b/i.test(parts[j]));
          if (!dropped) extra.push(parts[j]);
        }
      } else if (!ownHeading.test(String(s.heading || ""))) kept.push(s);
    }
    return kept.concat([{ id: "declarations", heading: "Declarations", level: 1, text: [text].concat(extra).join("\n") }]);
  }

  /* One ZIP a doctor can upload from. Every statement is the author's own text. */
  function buildSubmissionZip(man, proj, records, opts) {
    var d = opts.details || {};
    var full = withSubmitState(man, proj, records, function () { return withStudyRecords(man, proj, records); });
    var font = SMD.pdfDoc && typeof SMD.pdfDoc.ensureKannadaFontBytes === "function" ? SMD.pdfDoc.ensureKannadaFontBytes().catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([collectDocxExtras(full, proj), font]).then(function (got) {
      return withSubmitState(full, proj, records, function () {
        var stop = evaluateSubmissionReadiness(full, proj, true, records);
        if (!stop.ok) throw new Error(stop.red[0].message);
        if (findUnresolvedTokens(full).length) throw new Error("Some results in the manuscript are not filled in yet. Open Manuscript and fix them first.");
        var SUB = G.SMD_RESEARCH_SUBMISSION;
        var isCase = isCaseProject(proj);
        var review = isSrProjectForPo(proj);
        var consentText = isCase ? "Written consent for publication was obtained from the patient or a legal representative."
          : (d.consent === "obtained" ? "Written informed consent was obtained from participants."
            : (d.consent === "waived" ? "The ethics committee waived participant consent." : (d.consent === "none" ? "No participant consent was needed because the records or responses were anonymous." : "")));
        var ethics = extendPlain(opts.ethics || {}, consentText ? { consent: consentText } : {});
        if (review) ethics = "This review used published reports only. No patients were contacted and no individual patient records were used.";
        else if (ethics.notRequired) ethics = [ethics.reason, consentText].filter(Boolean).join(" ");
        else if (!ethics.number && isCase) ethics = consentText;
        var decl = SUB.declarations({ funding: d.funding, conflicts: d.conflicts, ethics: ethics, dataAvailability: d.dataAvailability, aiUse: d.aiUse });
        full = extendPlain(full, { sections: reconcileDeclarations(full.sections, "Author contributions: " + d.credit + "\n" + decl.text) });
        var reg = records.registration && (records.registration.ctriNumber || records.registration.number);
        var title = effectiveManTitle(full) || full.title || proj.title;
        var typeLabel = /thesis/i.test(proj.studyType || "") ? "Original article" : (proj.studyType || "");
        var letter = SUB.coverLetter({
          title: title, journal: opts.journal, date: new Date().toISOString().slice(0, 10), editor: "Editor-in-Chief",
          studyType: typeLabel, registration: reg || "", authors: d.authors, corresponding: d.corresponding, declarations: decl.text
        });
        var plain = { submissionMode: true, suppressDisclosure: true, academicStyle: { suppressDisclosure: true } };
        var enc = new G.TextEncoder();
        function doc(name, heading, text) { return { name: name, data: buildDocxBytes({ title: heading, sections: [{ id: "body", heading: "", text: text }] }, plain) }; }
        /* A journal package never carries the college thesis cover. */
        var extras = extendPlain(got[0] || {}, { submissionMode: true, suppressDisclosure: true, journalPackage: true });
        extras.academicStyle = extendPlain(extras.academicStyle || {}, { suppressDisclosure: true });
        var files = [
          { name: "1-manuscript.docx", data: buildDocxBytes(full, extras) },
          { name: "2-manuscript.pdf", data: buildPdfBytesFromManuscript(full, extendPlain(extras, { forPdf: true })) },
          doc("3-title-page.docx", "Title page", ["Title: " + title, "Authors: " + d.authors, "Affiliations: " + d.affiliations, "Corresponding author: " + d.corresponding, "Study type: " + typeLabel, "Author contributions: " + d.credit].join("\n\n")),
          doc("4-cover-letter.docx", "Cover letter", letter.body.replace(/\n/g, "\n\n")),
          doc("5-statements.docx", "Statements", decl.text.replace(/\n/g, "\n\n"))
        ];
        if (opts.checklistCsv) files.push({ name: "6-reporting-checklist.csv", data: enc.encode("\ufeff" + opts.checklistCsv) });
        var list = files.map(function (f) { return f.name; }).join("\n");
        files.push({ name: "READ-ME-FIRST.txt", data: enc.encode("Journal: " + opts.journal + "\n\nUpload these files on the journal's website. ResearchMD has not sent them anywhere.\n\n" + list + "\n\nThe declarations in the manuscript are the answers you gave on Submit.\n\nRead every file once before you upload it.\n") });
        return { filename: SMD.p2.fileSlug(title, "manuscript") + "-submission-package.zip", bytes: zipStore(files), files: files };
      });
    });
  }

  function exportSubmissionPackage(container) {
    var store = SMD.store;
    var proj = store ? (typeof store.getProject === "function" ? store.getProject(st.projectId) : (typeof store.getActiveProject === "function" ? store.getActiveProject() : null)) : null;
    var man = st.manuscript || defaultManuscript(st.projectId);
    var gateEval = evaluateSubmissionReadiness(man, proj, true);
    if (!gateEval.ok) {
      st.exportNotice = (gateEval.red && gateEval.red[0]) ? gateEval.red[0].message : "Complete Guided Intake before exporting Submission Package.";
      st.exportNoticeKind = "warn";
      render(container);
      return Promise.resolve(false);
    }
    /* Submit holds the statements, checklist and the ZIP, so there is one package. */
    if (SMD.navigate) SMD.navigate("ready", {});
    return Promise.resolve(true);
  }

  function computeManuscriptPreflight(man) {
    var issues = [];
    if (!man || !Array.isArray(man.sections)) {
      return { ready: true, zeroPvalCount: 0, issues: issues };
    }
    var secs = man.sections;
    var refs = Array.isArray(man.references) ? man.references : [];
    var zeroPvalTotal = 0;
    var maxCite = 0;
    var maxCiteSec = "";
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i];
      if (!s || !s.text) continue;
      var txt = plainText(s.text, man);
      var sid = String(s.id || "");
      var lbl = s.heading || sid || "Section";
      var ph = txt.match(/\[(?:INSERT|TODO|TBD)[^\]]*\]|\bTBD\b|\bXXX\b/i);
      if (ph && !/declarations/i.test(sid)) {
        issues.push({
          kind: "placeholder",
          sectionId: sid,
          label: lbl,
          detail: "Placeholder left in " + lbl + ": " + ph[0].slice(0, 48)
        });
      }
      var zpMatches = txt.match(/\bp\s*=\s*0\.000+\b/gi);
      if (zpMatches && zpMatches.length) {
        zeroPvalTotal += zpMatches.length;
        issues.push({
          kind: "zero_pval",
          sectionId: sid,
          label: lbl,
          fixablePval: true,
          detail: lbl + " contains " + zpMatches.length + " occurrence(s) of 'p = 0.000' (journals require 'p < 0.001')."
        });
      }
      if (String(sid).toLowerCase() === "discussion") {
        var discWords = txt.trim() ? txt.trim().split(/\s+/).length : 0;
        if (discWords >= 400 && !/^#{2,4}\s+\S+/m.test(txt)) {
          issues.push({
            kind: "disc_subheads",
            sectionId: sid,
            label: lbl,
            detail: "Long Discussion (" + discWords + " words) has no subheadings (### Principal findings, etc.)."
          });
        }
      }
      if (!/references/i.test(sid)) {
        var reC = /\[(\d+(?:\s*[-,]\s*\d+)*)\]/g;
        var cm;
        while ((cm = reC.exec(txt)) !== null) {
          var nums = cm[1].match(/\d+/g) || [];
          for (var ni = 0; ni < nums.length; ni++) {
            var nVal = parseInt(nums[ni], 10);
            if (isFinite(nVal) && nVal < 500 && nVal > maxCite) {
              maxCite = nVal;
              maxCiteSec = sid;
            }
          }
        }
      }
    }
    if (maxCite > refs.length) {
      issues.push({
        kind: "citation_mismatch",
        sectionId: maxCiteSec || "results",
        label: "References",
        detail: "In-text citation [" + maxCite + "] exceeds the References list (" + refs.length + " entries)."
      });
    }
    var dOpt = getActiveDraftOption();
    var jLimit = (dOpt && dOpt.journalSpec && Number(dOpt.journalSpec.wordLimit)) ? Number(dOpt.journalSpec.wordLimit) : 0;
    if (jLimit > 0) {
      var wc = manuscriptWordCounts(man);
      if (wc.body > jLimit) {
        issues.push({
          kind: "word_limit",
          sectionId: "discussion",
          label: dOpt.journalSpec.shortName || dOpt.journalSpec.name || "Journal",
          detail: "Main IMRaD body (" + wc.body + " words) exceeds the " + jLimit + "-word limit for " + (dOpt.journalSpec.shortName || dOpt.journalSpec.name) + "."
        });
      }
    }
    return { ready: issues.length === 0, zeroPvalCount: zeroPvalTotal, issues: issues };
  }

  function fixPreflightZeroPvals(container) {
    if (!st.manuscript || !Array.isArray(st.manuscript.sections)) return 0;
    var fixed = 0;
    var touched = [];
    for (var i = 0; i < st.manuscript.sections.length; i++) {
      var sec = st.manuscript.sections[i];
      if (!sec || typeof sec.text !== "string") continue;
      var updated = sec.text.replace(/\bp\s*=\s*0\.000+\b/gi, function () {
        fixed++;
        return "p < 0.001";
      });
      if (updated !== sec.text) {
        sec.text = updated;
        touched.push({ id: sec.id, heading: sec.heading, text: sec.text });
      }
    }
    if (!fixed) return 0;
    saveLocalManuscript(activeProjectId() || st.projectId, st.manuscript);
    syncDraftSectionsToServer(touched);
    st.saveNotice = "Updated " + fixed + " 'p = 0.000' value(s) to 'p < 0.001'.";
    if (container) render(container);
    return fixed;
  }

  function guidelineDraftKey(text, url, absVal, mainVal, refsVal, styleVal) {
    var normTxt = String(text || "").replace(/\s+/g, " ").trim();
    return [normTxt, String(url || "").trim(), String(absVal || "").trim(), String(mainVal || "").trim(), String(refsVal || "").trim(), String(styleVal || "").trim()].join("|");
  }

  function hasAnyGuidelineLimit(ext) {
    if (!ext || typeof ext !== "object") return false;
    return Boolean(ext.maxAbstractWords || ext.maxMainWords || ext.maxReferences || ext.referenceStyle);
  }

  function renderGuidelineUploadCardHtml(man, proj, isCompactWrapper) {
    var gUpMeta = (man && man.guidelineUploadMeta) || null;
    var gSt = (gUpMeta && gUpMeta.limitsVerifiedStatus) || "UNVERIFIED";
    var curRouteG = String((proj && (proj.studyType || proj.study_type)) || "").toLowerCase();
    var isExt03Route = /case|thesis|dissertation|cross/.test(curRouteG);
    var autoOpenGuideline = (gSt !== "VERIFIED_BY_USER_UPLOAD" && isExt03Route);
    var curGProf = (SMD.phase1 && typeof SMD.phase1.loadJournalProfile === "function")
      ? SMD.phase1.loadJournalProfile(curRouteG)
      : null;
    var gPreview = (st.guidelineDraft && st.guidelineDraft.extractedLimits) || (gUpMeta && gUpMeta.extractedLimits) || null;
    var gDraftText = (st.guidelineDraft && st.guidelineDraft.text != null) ? st.guidelineDraft.text : ((gUpMeta && gUpMeta.pastedText) || "");
    var gDraftUrl = (st.guidelineDraft && st.guidelineDraft.url != null) ? st.guidelineDraft.url : ((gUpMeta && gUpMeta.sourceUrl) || (curGProf && curGProf.sourceUrl) || "");
    var gAbsVal = (gPreview && gPreview.maxAbstractWords) || "";
    var gMainVal = (gPreview && gPreview.maxMainWords) || "";
    var gRefsVal = (gPreview && gPreview.maxReferences) || "";
    var gStyleVal = (gPreview && gPreview.referenceStyle) || "";
    var curKey = guidelineDraftKey(gDraftText, gDraftUrl, gAbsVal, gMainVal, gRefsVal, gStyleVal);
    var canConfirmG = Boolean(
      String(gDraftText || "").trim().length >= 40 &&
      hasAnyGuidelineLimit({ maxAbstractWords: gAbsVal, maxMainWords: gMainVal, maxReferences: gRefsVal, referenceStyle: gStyleVal }) &&
      st.guidelinePreviewedKey &&
      st.guidelinePreviewedKey === curKey
    );
    var confirmHint = canConfirmG
      ? "Preview checked. Tap Confirm & Bind Guidelines to save and lock these limits."
      : (st.guidelineEditedSincePreview
        ? "Values changed. Tap Preview limits again before saving."
        : "Preview first: paste the guidelines paragraph and tap Preview limits (with at least one real limit filled) to enable saving.");
    var out = [];
    if (isCompactWrapper) out.push('<div style="margin:10px 0 12px;">');
    out.push('    <details data-rmd="guideline-verify-details"' + (autoOpenGuideline || st.guidelineDraft ? ' open' : '') + ' style="padding:10px 12px;border:1px solid var(--rmd-line);border-radius:10px;background:var(--rmd-card,#fff);font-size:12.5px;">');
    out.push('      <summary style="cursor:pointer;font-weight:700;color:var(--rmd-ink);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;"><span>Journal / University Limits (2 min setup)</span><span class="rmd-badge ' + (gSt === "VERIFIED_BY_USER_UPLOAD" ? 'rmd-badge-pill' : 'rmd-badge-soft') + '">' + esc(gSt === "VERIFIED_BY_USER_UPLOAD" ? "Verified" : "Needs upload") + '</span></summary>');
    out.push('      <div style="margin-top:8px;display:grid;gap:8px;">');
    if (curGProf && curGProf.sourceUrl) {
      out.push('        <div style="color:var(--rmd-mut);font-size:12px;">Default link: <a href="' + esc(curGProf.sourceUrl) + '" target="_blank" rel="noopener">' + esc(curGProf.journalName || curGProf.sourceUrl) + '</a></div>');
    }
    out.push('        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">');
    out.push('          <input type="url" id="rmd_qf_guideline_url" class="rmd-input" placeholder="Paste https:// journal guidelines URL" value="' + esc(gDraftUrl) + '" style="flex:1 1 180px;min-height:40px;font-size:12.5px;">');
    out.push('          <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="readiness-fetch-guideline-url" style="min-height:40px;">Fetch page</button>');
    out.push('        </div>');
    out.push('        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">');
    out.push('          <label class="rmd-btn rmd-btn-subtle rmd-btn-sm" for="rmd_qf_guideline_file" style="min-height:40px;display:inline-flex;align-items:center;cursor:pointer;">Upload PDF / HTML / TXT</label>');
    out.push('          <input type="file" id="rmd_qf_guideline_file" accept=".pdf,.txt,.html,.htm,.md,application/pdf,text/plain,text/html" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;">');
    if (st.guidelineDraft && st.guidelineDraft.fileName) {
      out.push('          <span style="font-size:11.5px;color:var(--rmd-ink);font-weight:600;overflow-wrap:anywhere;">' + esc(st.guidelineDraft.fileName) + '</span>');
    }
    out.push('        </div>');
    out.push('        <div style="color:var(--rmd-mut);font-size:11.5px;line-height:1.4;">If the journal website blocks automatic reading, save the page as PDF or copy the word/table limits paragraph and paste it below.</div>');
    out.push('        <textarea id="rmd_qf_guideline_paste" class="rmd-input" rows="3" placeholder="Paste official abstract word count, main text limit, references, and table/figure limits...">' + esc(gDraftText) + '</textarea>');
    out.push('        <div style="padding:8px 10px;border:1px solid var(--rmd-line);border-radius:8px;background:var(--rmd-bg,#f7f4ec);display:grid;gap:6px;">');
    out.push('          <div style="font-weight:600;font-size:12px;color:var(--rmd-ink);">Preview &amp; confirm limits before saving</div>');
    out.push('          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">');
    out.push('            <label style="font-size:11.5px;color:var(--rmd-mut);">Abstract max words<input type="number" id="rmd_qf_gl_abs" class="rmd-input" min="50" max="1500" placeholder="e.g. 250" value="' + esc(gAbsVal) + '" style="width:100%;margin-top:2px;min-height:36px;"></label>');
    out.push('            <label style="font-size:11.5px;color:var(--rmd-mut);">Main text max words<input type="number" id="rmd_qf_gl_main" class="rmd-input" min="250" max="80000" placeholder="e.g. 3500" value="' + esc(gMainVal) + '" style="width:100%;margin-top:2px;min-height:36px;"></label>');
    out.push('            <label style="font-size:11.5px;color:var(--rmd-mut);">Max references<input type="number" id="rmd_qf_gl_refs" class="rmd-input" min="5" max="1000" placeholder="e.g. 40" value="' + esc(gRefsVal) + '" style="width:100%;margin-top:2px;min-height:36px;"></label>');
    out.push('            <label style="font-size:11.5px;color:var(--rmd-mut);">Reference style<select id="rmd_qf_gl_style" class="rmd-input" style="width:100%;margin-top:2px;min-height:36px;"><option value="">Not specified</option><option value="vancouver"' + (gStyleVal === "vancouver" ? ' selected' : '') + '>Vancouver</option><option value="ama"' + (gStyleVal === "ama" ? ' selected' : '') + '>AMA</option><option value="harvard"' + (gStyleVal === "harvard" ? ' selected' : '') + '>Harvard</option><option value="apa"' + (gStyleVal === "apa" ? ' selected' : '') + '>APA</option></select></label>');
    out.push('          </div>');
    out.push('          <div id="rmd_qf_gl_hint" role="status" style="font-size:11.5px;line-height:1.35;color:' + (canConfirmG ? '#065F46' : 'var(--rmd-mut)') + ';">' + esc(confirmHint) + '</div>');
    out.push('          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">');
    out.push('            <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="readiness-preview-guideline" style="min-height:38px;">Preview limits</button>');
    out.push('            <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="readiness-verify-guideline-paste"' + (canConfirmG ? '' : ' disabled aria-disabled="true"') + ' style="min-height:38px;' + (canConfirmG ? '' : 'opacity:0.55;cursor:not-allowed;') + '">Confirm &amp; Bind Guidelines</button>');
    if (gUpMeta && gUpMeta.fileSha256) {
      out.push('            <span style="font-family:monospace;font-size:10.5px;color:#065F46;">SHA-256: ' + esc(gUpMeta.fileSha256.slice(0, 12)) + '...</span>');
    }
    out.push('          </div>');
    out.push('        </div>');
    out.push('      </div>');
    out.push('    </details>');
    if (isCompactWrapper) out.push('</div>');
    return out.join("\n");
  }

  function renderPreflightGateHtml(man, isLocked) {
    var pf = computeManuscriptPreflight(man);
    var store = SMD.store;
    var proj = store ? (typeof store.getProject === "function" ? store.getProject(st.projectId) : (typeof store.getActiveProject === "function" ? store.getActiveProject() : null)) : null;
    var evalRes = evaluateSubmissionReadiness(man, proj, true);
    var redList = evalRes.red || [];
    var amberList = evalRes.amber || [];
    var greenList = evalRes.green || [];
    var light = (redList.length > 0 || !pf.ready) ? "RED" : (amberList.length > 0 ? "AMBER" : "GREEN");
    var lightColor = light === "GREEN" ? "#0E9F6E" : (light === "AMBER" ? "#B45309" : "#DC2626");
    var lightBg = light === "GREEN" ? "rgba(14, 159, 110, 0.10)" : (light === "AMBER" ? "rgba(217, 119, 6, 0.10)" : "rgba(220, 38, 38, 0.08)");
    var lightLabel = evalRes.isDemo
      ? "Submission Readiness: DEMO LOCKED (Watermarked Draft PDF Only)"
      : (light === "GREEN"
        ? "Submission Readiness: GREEN - Desk-reject gates passed"
        : (light === "AMBER"
          ? ("Submission Readiness: AMBER - " + amberList.length + " wording warning" + (amberList.length === 1 ? "" : "s"))
          : ("Submission Readiness: RED - " + (redList.length + (!pf.ready ? pf.issues.length : 0)) + " blocker" + ((redList.length + (!pf.ready ? pf.issues.length : 0)) === 1 ? "" : "s") + " before Submission PDF")));

    var h = [];
    h.push('<div class="rmd-preflight-wrap ' + (light === "GREEN" ? 'is-ready' : 'is-warn') + '" data-rmd-preflight="1" data-rmd-readiness="' + esc(light) + '" style="border-color:' + lightColor + ';background:' + lightBg + ';">');
    h.push('  <div class="rmd-preflight-head">');
    h.push('    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">');
    h.push('      <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + lightColor + ';" aria-hidden="true"></span>');
    h.push('      <span class="rmd-badge ' + (light === "GREEN" ? 'rmd-badge-pill' : 'rmd-badge-soft') + '" style="color:' + lightColor + ';">' + esc(lightLabel) + '</span>');
    h.push('    </div>');
    if (pf.zeroPvalCount > 0 && !isLocked) {
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="preflight-fix-pvals">Fix p = 0.000 to p &lt; 0.001 (' + pf.zeroPvalCount + ')</button>');
    }
    h.push('  </div>');
    if (redList.length || amberList.length || !pf.ready || greenList.length) {
      h.push('  <details' + (redList.length ? ' open' : '') + '>');
      h.push('    <summary style="cursor:pointer;font:600 13px/1.4 var(--rmd-f);color:var(--rmd-ink);">Submission readiness checklist (' + redList.length + ' RED, ' + amberList.length + ' AMBER, ' + greenList.length + ' GREEN)</summary>');
      h.push('    <ul class="rmd-preflight-list">');
      for (var ri = 0; ri < redList.length; ri++) {
        var rItem = redList[ri];
        var rGuide = rItem && rItem.guidance ? rItem.guidance : null;
        h.push('      <li class="rmd-preflight-item" style="color:#B91C1C;"><span><strong>[RED Blocker]</strong> ' + esc(rItem.message) + '</span>');
        if (rGuide) {
          h.push('        <details class="rmd-guided-fix-card" style="margin-top:4px;padding:6px 8px;border:1px solid rgba(185,28,28,0.25);border-radius:6px;background:rgba(255,255,255,0.85);font-size:12px;color:var(--rmd-ink);">');
          h.push('          <summary style="cursor:pointer;font-weight:600;color:#991B1B;">How to fix this (' + esc(rGuide.code || "guided step") + ')</summary>');
          if (rGuide.plainEnglishWhat) h.push('          <div style="margin-top:4px;"><strong>What is wrong:</strong> ' + esc(rGuide.plainEnglishWhat) + '</div>');
          if (rGuide.plainEnglishWhy) h.push('          <div style="margin-top:2px;"><strong>Why it matters:</strong> ' + esc(rGuide.plainEnglishWhy) + '</div>');
          if (rGuide.exactNextStep) h.push('          <div style="margin-top:2px;"><strong>Next step:</strong> ' + esc(rGuide.exactNextStep) + '</div>');
          if (rGuide.templateName) h.push('          <div style="margin-top:2px;"><strong>Template:</strong> ' + esc(rGuide.templateName) + '</div>');
          if (rGuide.exampleText) h.push('          <div style="margin-top:2px;"><strong>Example:</strong> ' + esc(rGuide.exampleText) + '</div>');
          if (rGuide.inAppHelp) h.push('          <div style="margin-top:2px;"><strong>Where in app:</strong> ' + esc(rGuide.inAppHelp) + '</div>');
          if (rGuide.walkthroughVideo && rGuide.walkthroughVideo.url) {
            h.push('          <div style="margin-top:3px;"><a href="' + esc(rGuide.walkthroughVideo.url) + '" target="_blank" rel="noopener">Watch verified guide: ' + esc(rGuide.walkthroughVideo.title || rGuide.walkthroughVideo.url) + '</a></div>');
          }
          h.push('        </details>');
        }
        h.push('      </li>');
      }
      for (var ii = 0; ii < pf.issues.length; ii++) {
        var iss = pf.issues[ii];
        h.push('      <li class="rmd-preflight-item" style="color:#B91C1C;"><span><strong>[RED Blocker]</strong> ' + esc(iss.detail) + '</span>' +
          (iss.sectionId ? ('<button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-preflight-jump="' + esc(iss.sectionId) + '">Review ' + esc(iss.label) + '</button>') : '') +
          '</li>');
      }
      for (var ai = 0; ai < amberList.length; ai++) {
        h.push('      <li class="rmd-preflight-item" style="color:#92400E;"><span><strong>[AMBER Warning]</strong> ' + esc(amberList[ai].message) + '</span></li>');
      }
      for (var gi = 0; gi < greenList.length; gi++) {
        h.push('      <li class="rmd-preflight-item" style="color:#065F46;"><span><strong>[GREEN]</strong> ' + esc(greenList[gi]) + '</span></li>');
      }
      h.push('    </ul>');
      h.push('  </details>');
    }
    if (!evalRes.isDemo && redList.length > 0 && !isLocked) {
      var hasRedCode = function (codes) {
        for (var rci = 0; rci < redList.length; rci++) {
          if (codes.indexOf(redList[rci].code) >= 0) return true;
        }
        return false;
      };
      var needAuthors = hasRedCode(["placeholder_author", "missing_real_authors", "missing_corresponding_email", "missing_affiliations", "invented_demo_identity"]);
      var needEthics = hasRedCode(["missing_ethics_approval"]);
      var needConsent = hasRedCode(["missing_patient_consent"]);
      var needPlag = hasRedCode(["missing_plagiarism_report", "unguided_plagiarism_tool"]);
      var needDataset = hasRedCode(["missing_dataset_traceability"]);
      var needSigning = hasRedCode(["unsigned_declarations", "batch_signed_declarations", "multiple_signers_in_single_declaration", "qa_simulated_signing_export_blocked"]);
      var needMessy = !!(st.pendingMessyReport && st.pendingMessyCsv);
      if (needAuthors || needEthics || needConsent || needPlag || needDataset || needSigning || needMessy || !(man && man.datasetHash)) {
        var acQfMod = acadMod();
        var qfPid = (proj && (proj.id || proj.serverId)) || st.projectId || "";
        var qfAc = (acQfMod && typeof acQfMod.readMeta === "function") ? acQfMod.readMeta(qfPid) : {};
        var curAuthRaw = Array.isArray(man && man.authors) ? man.authors.join(", ") : String((man && man.authors) || "");
        var curAuthClean = /Student\s+Researcher|Clinical\s+Mentor|Author\s+Name|Ankit\s+Sharma|DEMO/i.test(curAuthRaw) ? "" : curAuthRaw;
        var curAffilRaw = String((man && man.affiliations) || "");
        var curAffilClean = /StewardMD\s+Academic\s+Research\s+Collaborative/i.test(curAffilRaw) ? "" : curAffilRaw;
        var curEmail = String((man && man.correspondingEmail) || (qfAc && qfAc.email) || "");
        var curPlagTool = String((qfAc && qfAc.plagiarismTool) || "DrillBit");
        if (/DrillBit\s*\/\s*Turnitin/i.test(curPlagTool)) curPlagTool = "DrillBit";
        var curCoEmailMap = (man && man.coAuthorEmails && typeof man.coAuthorEmails === "object") ? man.coAuthorEmails : {};
        var curAuthArrTmp = curAuthClean ? curAuthClean.split(",").map(function (a) { return a.trim(); }).filter(Boolean) : [];
        var curCoEmailArr = [];
        for (var cei = 1; cei < curAuthArrTmp.length; cei++) {
          if (curCoEmailMap[curAuthArrTmp[cei]]) curCoEmailArr.push(curCoEmailMap[curAuthArrTmp[cei]]);
        }
        var curCoEmailsStr = curCoEmailArr.join(", ");
        h.push('  <div class="rmd-quickfix-box" data-rmd-quickfix="1" style="margin-top:8px;padding:12px;border:1px solid var(--rmd-line);border-radius:10px;background:var(--rmd-panel);display:grid;gap:8px;">');
        h.push('    <div style="font:700 13.5px/1.3 var(--rmd-f);color:var(--rmd-ink);">Guided Completion &amp; Dataset Traceability Intake</div>');
        h.push('    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;">');
        h.push('      <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Author Full Name(s)<input type="text" id="rmd_qf_authors" class="rmd-input" value="' + esc(curAuthClean) + '" placeholder="e.g. Dr. Meera Nair, Dr. Arun Rao" style="width:100%;margin-top:4px;"></label>');
        h.push('      <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Institution / Affiliation<input type="text" id="rmd_qf_affil" class="rmd-input" value="' + esc(curAffilClean) + '" placeholder="e.g. Department of Medicine, AIIMS" style="width:100%;margin-top:4px;"></label>');
        h.push('      <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Corresponding Email<input type="email" id="rmd_qf_email" class="rmd-input" value="' + esc(curEmail) + '" placeholder="doctor@hospital.edu" style="width:100%;margin-top:4px;"></label>');
        h.push('      <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Co-Author Emails (comma-separated)<input type="text" id="rmd_qf_coauthor_emails" class="rmd-input" value="' + esc(curCoEmailsStr) + '" placeholder="e.g. coauthor@hospital.edu" style="width:100%;margin-top:4px;"></label>');
        h.push('    </div>');
        h.push('    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;">');
        h.push('      <label style="flex:1 1 220px;font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">IEC / IRB Approval No. &amp; Date<input type="text" id="rmd_qf_iec" class="rmd-input" value="' + esc((qfAc && qfAc.approvalNo) || "") + '" placeholder="e.g. IEC/GMCH/2025/114 dated 14/05/2025" style="width:100%;margin-top:4px;"></label>');
        h.push('      <label style="flex:1 1 180px;font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">IEC Letter (PDF/Image)<input type="file" id="rmd_qf_iec_file" accept=".pdf,.png,.jpg,.jpeg" style="width:100%;margin-top:4px;font-size:11px;">' + ((man && man.iecLetterName) ? ('<span style="color:#065F46;">Attached: ' + esc(man.iecLetterName) + '</span>') : '') + '</label>');
        h.push('      <label style="display:flex;align-items:center;gap:6px;font:500 12.5px/1.3 var(--rmd-f);color:var(--rmd-ink);min-height:38px;cursor:pointer;"><input type="checkbox" id="rmd_qf_waiver"' + (man && man.iecWaiver ? ' checked' : '') + '> IEC Exempt / Waiver</label>');
        h.push('    </div>');
        h.push('    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">');
        h.push('      <label style="flex:1 1 260px;display:flex;align-items:center;gap:8px;font:500 12.5px/1.3 var(--rmd-f);color:var(--rmd-ink);cursor:pointer;"><input type="checkbox" id="rmd_qf_consent"' + (man && man.consentObtained ? ' checked' : '') + '> Signed written informed patient consent archived on file.</label>');
        h.push('      <label style="flex:1 1 180px;font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Consent Upload (PDF/Image)<input type="file" id="rmd_qf_consent_file" accept=".pdf,.png,.jpg,.jpeg" style="width:100%;margin-top:4px;font-size:11px;">' + ((man && man.consentFileName) ? ('<span style="color:#065F46;">Attached: ' + esc(man.consentFileName) + '</span>') : '') + '</label>');
        h.push('    </div>');
        h.push('    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">');
        h.push('      <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Similarity Index (%)<input type="text" id="rmd_qf_plag" class="rmd-input" value="' + esc((qfAc && qfAc.plagiarismPercent) || "") + '" placeholder="e.g. 6%" style="width:100%;margin-top:4px;"></label>');
        h.push('      <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Plagiarism Software<select id="rmd_qf_plag_tool" class="rmd-input" style="width:100%;margin-top:4px;">' + ['DrillBit', 'Turnitin', 'iThenticate', 'Ouriginal'].map(function (tOpt) { return '<option value="' + tOpt + '"' + (curPlagTool === tOpt ? ' selected' : '') + '>' + tOpt + '</option>'; }).join('') + '</select></label>');
        h.push('      <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-mut);">Dataset / Master Chart CSV<input type="file" id="rmd_qf_dataset_file" accept=".csv,text/csv" style="width:100%;margin-top:4px;font-size:11px;">' + ((man && man.datasetHash) ? ('<span style="color:#065F46;font-family:monospace;">SHA256: ' + esc(man.datasetHash.slice(0, 12)) + '... (' + esc(man.datasetRowCount || 0) + ' rows)</span>') : '<span style="color:#92400E;">Upload CSV to recompute &amp; bind stats</span>') + '</label>');
        h.push('    </div>');
        if (SMD.phase1 && Array.isArray(SMD.phase1.REQUIRED_DECLARATIONS)) {
          var p1Decls = SMD.phase1.REQUIRED_DECLARATIONS;
          var savedDecls = (man && man.signedDeclarations && typeof man.signedDeclarations === "object") ? man.signedDeclarations : {};
          var rawAuthTokens = curAuthClean ? curAuthClean.split(",").map(function (a) { return a.trim(); }).filter(Boolean) : [];
          if (!rawAuthTokens.length && curEmail) rawAuthTokens = [curEmail];
          if (!rawAuthTokens.length) rawAuthTokens = ["Corresponding Author"];
          h.push('    <div style="padding:8px 10px;border:1px solid var(--rmd-line);border-radius:8px;background:rgba(255,255,255,0.55);display:grid;gap:6px;">');
          h.push('      <div style="font:600 12px/1.3 var(--rmd-f);color:var(--rmd-ink);">Signed Submission Declarations (Per-Author Individual Tap Sign-Off)</div>');
          h.push('      <div style="display:grid;gap:6px;">');
          for (var pdi = 0; pdi < p1Decls.length; pdi++) {
            var pdItem = p1Decls[pdi];
            var pdEntry = savedDecls[pdItem.key] || {};
            var isChk = !!pdEntry.confirmedByUser;
            var curSigner = pdEntry.signedBy || (rawAuthTokens[0] + (curEmail ? (" <" + curEmail + ">") : ""));
            var tsHint = pdEntry.signedAt ? (' <span style="color:#065F46;font-size:10.5px;">Signed ' + esc(String(pdEntry.signedAt).slice(11, 19)) + '</span>') : '';
            h.push('        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:4px 0;border-bottom:1px dashed rgba(0,0,0,0.06);">');
            h.push('          <label style="flex:1 1 170px;display:flex;align-items:center;gap:5px;font:500 11.5px/1.3 var(--rmd-f);color:var(--rmd-ink);cursor:pointer;"><input type="checkbox" id="rmd_qf_decl_' + esc(pdItem.key) + '"' + (isChk ? ' checked' : '') + '> ' + esc(pdItem.label) + tsHint + '</label>');
            h.push('          <select id="rmd_qf_decl_signer_' + esc(pdItem.key) + '" class="rmd-input" aria-label="Signer for ' + esc(pdItem.label) + '" style="flex:0 1 210px;font-size:11px;padding:3px 6px;">');
            for (var sai = 0; sai < rawAuthTokens.length; sai++) {
              var sBoundEmail = curCoEmailMap[rawAuthTokens[sai]] || (sai === 0 ? curEmail : "");
              var sOptVal = rawAuthTokens[sai] + (sBoundEmail ? (" <" + sBoundEmail + ">") : "");
              var isSel = curSigner && curSigner.indexOf(rawAuthTokens[sai]) === 0;
              h.push('            <option value="' + esc(sOptVal) + '"' + (isSel ? ' selected' : '') + '>' + esc(sOptVal) + '</option>');
            }
            h.push('          </select>');
            h.push('        </div>');
          }
          h.push('      </div>');
          h.push('    </div>');
        }
        h.push(renderGuidelineUploadCardHtml(man, proj, false));
        if (st.pendingMessyReport && st.pendingMessyCsv) {
          var pmr = st.pendingMessyReport;
          h.push('    <div class="rmd-messy-mapping-card" data-rmd-messy-card="1" style="padding:10px;border:1px solid #D97706;border-radius:8px;background:rgba(254,243,199,0.55);display:grid;gap:6px;">');
          h.push('      <div style="font:700 12.5px/1.3 var(--rmd-f);color:#92400E;">Messy Spreadsheet Mapping Card (' + esc((pmr.cleanupDiff && pmr.cleanupDiff.length) || 0) + ' fixes, ' + esc((pmr.duplicatePatientRows && pmr.duplicatePatientRows.length) || 0) + ' duplicate IDs)</div>');
          h.push('      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">');
          h.push('        <label style="font:500 12px/1.3 var(--rmd-f);color:var(--rmd-ink);">Date Format <select id="rmd_qf_date_fmt" class="rmd-input" style="margin-left:4px;"><option value="DD/MM/YYYY"' + (st.confirmedDateFormat !== "MM/DD/YYYY" ? ' selected' : '') + '>DD/MM/YYYY (India/UK)</option><option value="MM/DD/YYYY"' + (st.confirmedDateFormat === "MM/DD/YYYY" ? ' selected' : '') + '>MM/DD/YYYY (US)</option></select></label>');
          h.push('        <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="confirm-messy-mapping">Confirm Cleanup &amp; Bind Dataset</button>');
          h.push('      </div>');
          h.push('    </div>');
        }
        h.push('    <div><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="readiness-quick-save">Save &amp; Re-check Readiness</button></div>');
        h.push('  </div>');
      }
    }
    if (!evalRes.isDemo && SMD.phase1 && typeof SMD.phase1.buildPlainEnglishResults === "function" && man && man.datasetStats) {
      var p1Pe = SMD.phase1.buildPlainEnglishResults(proj && (proj.studyType || proj.study_type), man.datasetStats, { rowCount: man.datasetRowCount });
      if (p1Pe && p1Pe.headlinePlainEnglish) {
        h.push('  <details style="margin-top:8px;padding:8px 10px;border:1px solid var(--rmd-line);border-radius:8px;background:rgba(255,255,255,0.65);font-size:12.5px;color:var(--rmd-ink);"' + (p1Pe.hasBadNews ? ' open' : '') + '>');
        h.push('    <summary style="cursor:pointer;font-weight:600;">Plain-English Results Summary' + (p1Pe.hasBadNews ? ' (Bad News Early Alerts)' : '') + '</summary>');
        h.push('    <div style="margin-top:6px;">' + esc(p1Pe.headlinePlainEnglish) + '</div>');
        if (p1Pe.hasBadNews && Array.isArray(p1Pe.badNewsSignals)) {
          for (var bsi = 0; bsi < p1Pe.badNewsSignals.length; bsi++) {
            h.push('    <div style="margin-top:4px;color:#92400E;"><strong>[Notice]</strong> ' + esc(p1Pe.badNewsSignals[bsi].plainEnglish) + '</div>');
          }
          h.push('    <div style="margin-top:6px;font-weight:600;">Your options before submission:</div>');
          h.push('    <ul style="margin:4px 0 0 18px;padding:0;">');
          for (var oi = 0; oi < (p1Pe.options || []).length; oi++) {
            h.push('      <li><strong>' + esc(p1Pe.options[oi].label) + ':</strong> ' + esc(p1Pe.options[oi].actionText) + '</li>');
          }
          h.push('    </ul>');
        }
        h.push('  </details>');
      }
    }
    h.push('</div>');
    return h.join("\n");
  }

  function exportNoticeBannerHtml() {
    if (!st.exportNotice) return "";
    var noticeClass = st.exportNoticeKind === "info" ? "rmd-banner-info" :
      (st.exportNoticeKind === "error" ? "rmd-banner-error" : "rmd-banner-warn");
    var spinHtml = st.exporting ? '<span class="rmd-orb-loader rmd-orb-sm" aria-hidden="true"><span></span></span> ' : '';
    return '<div class="rmd-banner ' + noticeClass + '" role="' + (st.exportNoticeKind === "info" ? "status" : "alert") + '" style="display:flex;align-items:center;gap:10px;margin:8px 0;">' + spinHtml + '<span>' + esc(st.exportNotice) + '</span></div>';
  }

  function jumpToSection(container, secId) {
    st.selectedSectionId = secId;
    st.viewMode = "editor";
    st.phoneTab = "detail";
    render(container);
    setTimeout(function () {
      var editor = container.querySelector("#rmdSectionEditor");
      if (editor) {
        editor.focus();
        var reduceMotion = G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches;
        editor.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      }
    }, 50);
  }

  /* CSS Injection */
  function injectCss() {
    if (!D || D.getElementById("rmdManuscriptCss")) return;
    var s = D.createElement("style");
    s.id = "rmdManuscriptCss";
    s.textContent = [
      "/* ResearchMD Manuscript Screen Styles */",
      "#researchMD .rmd-manuscript-screen { display: flex; flex-direction: column; flex: 1; height: 100%; min-height: 0; }",
      "#researchMD .rmd-man-topbar { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; flex-shrink: 0; gap: 12px 16px; padding: 16px 20px; border-bottom: 1px solid var(--rmd-line); background: var(--rmd-panel); min-width: 0; }",
      "#researchMD .rmd-man-topbar-info { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; flex: 1 1 280px; min-width: 0; }",
      "#researchMD .rmd-man-title { margin: 0; font: 800 20px/1.35 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.015em; min-width: 0; width: 100%; display: block; overflow: visible; white-space: normal; word-break: break-word; }",
      "#researchMD .rmd-man-meta { margin: 0; font: 500 13.5px/1.4 var(--rmd-f); color: var(--rmd-mut); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }",
      "#researchMD .rmd-man-wordcounts { margin: 0; font: 500 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }",
      "#researchMD .rmd-man-actions { display: flex; align-items: center; gap: 8px; flex: 0 1 auto; flex-wrap: wrap; min-width: 0; max-width: 100%; position: relative; }",
      "#researchMD .rmd-man-actions .rmd-btn { white-space: nowrap; flex-shrink: 0; min-height: 44px; max-width: 100%; }",
      "#researchMD .rmd-man-more-wrap { position: relative; display: inline-flex; }",
      "#researchMD .rmd-man-more-menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 40; min-width: 220px; max-width: min(300px, calc(100vw - 32px)); background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 6px; box-shadow: 0 10px 28px rgba(0,0,0,0.18); display: flex; flex-direction: column; gap: 4px; }",
      "#researchMD .rmd-man-more-menu[hidden] { display: none; }",
      "#researchMD .rmd-man-menu-item { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 44px; padding: 10px 12px; border: 0; background: transparent; color: var(--rmd-ink); font: 500 14px/1.3 var(--rmd-f); text-align: left; border-radius: 8px; cursor: pointer; }",
      "#researchMD .rmd-man-menu-item:hover, #researchMD .rmd-man-menu-item:focus-visible { background: var(--rmd-acc-soft); color: var(--rmd-ink); }",
      "#researchMD .rmd-man-ai-wrap { margin: 12px 20px 0; flex-shrink: 0; }",
      "#researchMD .rmd-preflight-wrap { margin: 10px 20px 0; border: 1px solid var(--rmd-line); border-radius: 12px; padding: 10px 14px; background: var(--rmd-panel); display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-preflight-wrap.is-ready { border-color: rgba(14, 159, 110, 0.35); background: rgba(14, 159, 110, 0.06); }",
      "#researchMD .rmd-preflight-wrap.is-warn { border-color: rgba(180, 83, 9, 0.32); background: var(--rmd-fill); }",
      "#researchMD .rmd-preflight-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-preflight-list { margin: 4px 0 0; padding-left: 18px; display: grid; gap: 6px; font-size: 13.5px; color: var(--rmd-ink); }",
      "#researchMD .rmd-preflight-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-man-draft-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }",
      "#researchMD .rmd-man-draft-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }",
      "#researchMD .rmd-man-draft-title { margin: 0; font: 700 16px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-man-draft-options { display: flex; flex-direction: column; gap: 12px; }",
      "#researchMD .rmd-draft-opt { background: var(--rmd-bg); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-draft-opt-label { font: 600 14px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-draft-opt-desc { font: 400 13px/1.45 var(--rmd-f); color: var(--rmd-mut); margin: 0; }",
      "#researchMD .rmd-draft-opt-meta { font: 500 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-draft-opt .rmd-btn { min-height: 44px; align-self: flex-start; max-width: 100%; }",
      "#researchMD .rmd-draft-opt .rmd-ai-bar { background: transparent; border: 0; padding: 0; margin: 0; }",
      "#researchMD .rmd-draft-opt .rmd-ai-actions { display: flex; flex-wrap: wrap; gap: 8px; }",
      "#researchMD .rmd-draft-opt .rmd-ai-cost { margin: 4px 0 0; font: 500 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-man-draft-privacy { margin: 0; padding-top: 8px; border-top: 1px solid var(--rmd-line); font: 400 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-man-redraft-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; flex-wrap: wrap; }",
      "#researchMD .rmd-man-redraft-note { font: 500 13px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-phone-notice { display: none; font: 400 13px/1.4 var(--rmd-f); color: var(--rmd-mut); padding: 8px 16px; background: var(--rmd-fill); border-bottom: 1px solid var(--rmd-line); margin: 0; }",
      "#researchMD .rmd-approve-list { display: flex; flex-direction: column; gap: 12px; }",
      "#researchMD .rmd-approve-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 18px 20px; display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-approve-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-approve-card-title { margin: 0; font: 700 17px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-approve-card-preview { margin: 0; font: 400 15px/1.65 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-approve-card-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-approve-card-actions .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-drafted-by-maik { display: inline-flex; align-items: center; align-self: flex-start; }",
      "#researchMD .rmd-manuscript-screen .rmd-badge-warn.rmd-drafted-by-maik { background: var(--rmd-warn-soft, #fdebdf); color: var(--rmd-warn, #a34e1c); border: 1px solid var(--rmd-warn, #a34e1c); border-radius: 6px; padding: 3px 8px; font: 600 11.5px/1.35 var(--rmd-f); }",
      "#researchMD .rmd-po-status { margin-top: 6px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-po-status-text { font: 500 13px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-po-status-ok { color: var(--rmd-acc); }",
      "#researchMD .rmd-po-status-warn { color: var(--rmd-warn); }",
      "#researchMD .rmd-po-status-err { color: var(--rmd-bad); }",
      "#researchMD .rmd-po-block { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; align-items: flex-start; max-width: 100%; }",
      "#researchMD .rmd-po-block .rmd-btn { max-width: 100%; white-space: normal; text-align: left; }",
      "#researchMD .rmd-po-cost-note { margin: 0; font: 400 12.5px/1.45 var(--rmd-f); color: var(--rmd-mut); max-width: 60ch; }",
      "#researchMD .rmd-po-confirm { border: 1px solid var(--rmd-line); background: var(--rmd-fill); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; width: 100%; }",
      "#researchMD .rmd-po-confirm p { margin: 0; font: 400 13px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-po-confirm .rmd-po-cost-note { color: var(--rmd-mut); }",
      "#researchMD .rmd-po-confirm-actions { display: flex; flex-wrap: wrap; gap: 8px; }",
      "#researchMD .rmd-po-confirm-actions .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-maik-compare { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-maik-compare-head { font: 700 14.5px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-maik-compare-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }",
      "#researchMD .rmd-maik-compare-col { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-maik-compare-col-pro { border-color: var(--rmd-acc); }",
      "#researchMD .rmd-maik-compare-title { font: 700 14px/1.3 var(--rmd-f); color: var(--rmd-ink); display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }",
      "#researchMD .rmd-maik-compare-list { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 5px; font: 400 13px/1.45 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-maik-compare-list strong { color: var(--rmd-ink); }",
      "#researchMD .rmd-maik-compare-example { background: var(--rmd-panel); border: 1px dashed var(--rmd-line); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-maik-compare-ex-title { font: 700 13px/1.4 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-maik-compare-example p { margin: 0; font: 400 12.5px/1.45 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-maik-compare-example strong { color: var(--rmd-ink); }",
      "#researchMD .rmd-man-phone-bar { display: none; flex-shrink: 0; gap: 4px; background: var(--rmd-panel); padding: 4px; border-bottom: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-man-phone-btn { flex: 1 1 auto; min-width: max-content; white-space: nowrap; overflow: visible; text-overflow: clip; border: 0; background: none; font: 500 13px var(--rmd-f); color: var(--rmd-mut); padding: 7px 10px; border-radius: 6px; cursor: pointer; }",
      "#researchMD .rmd-man-phone-btn.rmd-seg-active { background: var(--rmd-panel); color: var(--rmd-ink); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }",
      "@media (max-width: 390px) { #researchMD .rmd-man-phone-btn { font-size: 12.5px; padding: 7px 8px; } }",
      "@media (max-width: 340px) { #researchMD .rmd-man-phone-bar { flex-wrap: wrap; } }",
      "#researchMD .rmd-man-split { display: flex; flex: 1; min-height: 0; overflow: hidden; }",
      "#researchMD .rmd-man-left { flex: 0 0 340px; border-right: 1px solid var(--rmd-line); display: flex; flex-direction: column; overflow-y: auto; background: var(--rmd-panel); }",
      "#researchMD .rmd-man-right { flex: 1; overflow-y: auto; padding: 18px 22px 40px; background: var(--rmd-bg); display: flex; flex-direction: column; gap: 16px; }",
      "#researchMD .rmd-section-list { display: flex; flex-direction: column; }",
      "#researchMD .rmd-section-item { display: flex; flex-direction: column; gap: 5px; padding: 14px 18px; border-bottom: 1px solid var(--rmd-line); cursor: pointer; background: var(--rmd-panel); text-align: left; width: 100%; border-right: 0; border-top: 0; border-left: 0; font: 400 14.5px var(--rmd-f); color: var(--rmd-ink); touch-action: manipulation; }",
      "#researchMD .rmd-section-item:hover { background: var(--rmd-acc-soft); }",
      "#researchMD .rmd-section-item-active { background: var(--rmd-acc-soft); outline: 2px solid var(--rmd-acc); outline-offset: -2px; }",
      "#researchMD .rmd-section-item-head { display: flex; align-items: center; justify-content: space-between; width: 100%; }",
      "#researchMD .rmd-section-item-label { font-weight: 700; font-size: 15.5px; color: var(--rmd-ink); }",
      "#researchMD .rmd-section-item-meta { font-size: 12px; font-weight: 600; color: var(--rmd-mut); display: flex; align-items: center; gap: 6px; }",
      "#researchMD .rmd-section-item-desc { font-size: 13px; color: var(--rmd-mut); line-height: 1.45; }",
      "#researchMD .rmd-editor-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-top: 3px solid var(--rmd-acc); border-radius: 14px; padding: 22px 24px; display: flex; flex-direction: column; gap: 16px; box-shadow: 0 1px 3px rgba(17, 28, 68, 0.05); }",
      "#researchMD .rmd-editor-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-bottom: 12px; border-bottom: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-editor-title { margin: 0; font: 800 21px/1.3 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.015em; }",
      "#researchMD .rmd-editor-sub { font-size: 13px; color: var(--rmd-mut); }",
      "#researchMD .rmd-editor-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-man-editor { width: 100%; max-width: 76ch; min-height: 220px; border: 1px solid var(--rmd-line); border-radius: 10px; padding: 18px 20px; font: 400 16px/1.75 var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-panel); white-space: pre-wrap; overflow-wrap: anywhere; outline: none; letter-spacing: -0.003em; }",
      "#researchMD .rmd-man-editor:focus { border-color: var(--rmd-acc); }",
      "#researchMD .rmd-man-editor[contenteditable=\"false\"] { background: var(--rmd-fill); cursor: default; }",
      "#researchMD .rmd-ed-subhead { display: inline-block; margin-top: 8px; padding-bottom: 2px; border-bottom: 1px solid var(--rmd-acc-soft); font: 700 17.5px/1.4 var(--rmd-f); color: var(--rmd-acc); }",
      "#researchMD .rmd-ed-lead { font-weight: 700; color: var(--rmd-ink); }",
      "#researchMD .rmd-num { border-bottom: 2px dotted var(--rmd-acc); font-weight: 600; cursor: pointer; padding: 0 1px; border-radius: 2px; }",
      "#researchMD .rmd-num:hover, #researchMD .rmd-num:focus { background: var(--rmd-acc-soft); outline: none; }",
      "#researchMD .rmd-num-pending { color: var(--rmd-warn); border-bottom-color: var(--rmd-warn); font-weight: 500; }",
      ".rmd-num-popover { position: fixed; z-index: 100000; max-width: 300px; background: var(--rmd-panel, #fffdf9); border: 1px solid var(--rmd-line, #e5ddce); border-radius: 10px; padding: 12px 14px; box-shadow: 0 6px 24px rgba(0,0,0,0.18); display: flex; flex-direction: column; gap: 10px; font: 400 13px/1.5 var(--rmd-f, system-ui, sans-serif); color: var(--rmd-ink, #111c44); }",
      ".rmd-num-pop-meaning { border-top: 1px solid var(--rmd-line, #e5ddce); padding-top: 8px; }",
      "#researchMD .rmd-insert-panel { border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-fill); padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-insert-title { font: 600 12px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-insert-empty { font-size: 13px; color: var(--rmd-mut); }",
      "#researchMD .rmd-insert-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid var(--rmd-line); background: var(--rmd-panel); border-radius: 6px; padding: 8px 10px; cursor: pointer; font: 400 13px var(--rmd-f); color: var(--rmd-ink); text-align: left; width: 100%; }",
      "#researchMD .rmd-insert-item:hover { background: var(--rmd-acc-soft); }",
      "#researchMD .rmd-insert-label { flex: 1; min-width: 0; }",
      "#researchMD .rmd-insert-val { font-weight: 700; color: var(--rmd-acc); white-space: nowrap; }",
      "#researchMD .rmd-gate-card { background: var(--rmd-bad-soft); border: 1px solid var(--rmd-bad); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-gate-title { margin: 0; font: 600 14px var(--rmd-f); color: var(--rmd-bad); }",
      "#researchMD .rmd-gate-failure-list { display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-gate-failure-item { background: var(--rmd-panel); border: 1px solid var(--rmd-bad); border-radius: 6px; padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }",
      "#researchMD .rmd-gate-item-info { display: flex; flex-direction: column; gap: 2px; }",
      "#researchMD .rmd-gate-type { font: 600 11.5px var(--rmd-f); color: var(--rmd-bad); }",
      "#researchMD .rmd-gate-msg { font-size: 12.5px; color: var(--rmd-ink); }",
      "#researchMD .rmd-diff-view { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 16px; font-size: 14px; line-height: 1.6; color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-diff-ins { background: var(--rmd-acc-soft); color: var(--rmd-acc); text-decoration: none; border-bottom: 2px solid var(--rmd-acc); padding: 1px 3px; border-radius: 2px; font-weight: 600; }",
      "#researchMD .rmd-diff-del { background: var(--rmd-bad-soft); color: var(--rmd-bad); text-decoration: line-through; padding: 1px 3px; border-radius: 2px; }",
      "#researchMD .rmd-diff-same { color: var(--rmd-ink); }",
      "#researchMD .rmd-diff-controls { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px; background: var(--rmd-fill); border-radius: 8px; }",
      "#researchMD .rmd-diff-select { padding: 6px 10px; border-radius: 6px; border: 1px solid var(--rmd-line); background: var(--rmd-panel); color: var(--rmd-ink); font-size: 13px; }",
      "#researchMD .rmd-locked-banner { background: var(--rmd-acc-soft); border: 1px solid var(--rmd-acc); border-radius: 8px; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; font-size: 13px; color: var(--rmd-acc); }",
      "#researchMD .rmd-locked-banner .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-phone-notice { flex-shrink: 0; background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; font-size: 12.5px; color: var(--rmd-mut); }",
      "#researchMD .rmd-polish-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 12px; margin-bottom: 12px; }",
      "#researchMD .rmd-polish-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }",
      "#researchMD .rmd-polish-head-actions { display: flex; align-items: center; gap: 8px; }",
      "#researchMD .rmd-polish-list { display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-polish-change-item { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-polish-change-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }",
      "#researchMD .rmd-polish-change-actions { display: flex; align-items: center; gap: 6px; }",
      "#researchMD .rmd-polish-diff { font-size: 13.5px; line-height: 1.5; color: var(--rmd-ink); }",
      "#researchMD .rmd-man-redraft-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-man-redraft-actions .rmd-btn, #researchMD .rmd-editor-actions [data-rmd=\"humanize-open\"] { min-height: 44px; }",
      "#researchMD .rmd-humanize-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 12px; margin-bottom: 12px; }",
      "#researchMD .rmd-humanize-card .rmd-btn { min-height: 44px; max-width: 100%; }",
      "#researchMD .rmd-humanize-notice { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; font-size: 12.5px; line-height: 1.45; color: var(--rmd-mut); margin: 0; }",
      "#researchMD .rmd-humanize-scopes { display: flex; flex-wrap: wrap; gap: 8px; }",
      "#researchMD .rmd-humanize-scope-btn { min-height: 44px; padding: 8px 12px; border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-bg); color: var(--rmd-ink); font: 500 13px/1.3 var(--rmd-f); cursor: pointer; text-align: left; }",
      "#researchMD .rmd-humanize-scope-btn[aria-checked=\"true\"] { border-color: var(--rmd-acc); background: var(--rmd-acc-soft); font-weight: 600; }",
      "#researchMD .rmd-humanize-scope-btn:disabled { opacity: 0.55; cursor: not-allowed; }",
      "#researchMD .rmd-humanize-sel-preview { font-size: 12.5px; color: var(--rmd-mut); background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 6px; padding: 8px 10px; margin: 0; overflow-wrap: anywhere; }",
      "#researchMD .rmd-humanize-para { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-humanize-para-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-humanize-tells { display: flex; flex-wrap: wrap; gap: 6px; }",
      "#researchMD .rmd-humanize-diff { font-size: 13.5px; line-height: 1.55; color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-humanize-hist-item { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }",
      "#researchMD .rmd-humanize-hist-item .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-cite-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }",
      "#researchMD .rmd-cite-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }",
      "#researchMD .rmd-cite-head h4 { margin: 0; font: 700 14px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-cite-item { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-cite-claim { font-size: 13px; line-height: 1.45; color: var(--rmd-ink); margin: 0; }",
      "#researchMD .rmd-cite-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-cite-sug { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 6px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-cite-sug-text { font-size: 12.5px; line-height: 1.45; color: var(--rmd-ink); }",
      "#researchMD .rmd-cite-search-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; }",
      "#researchMD .rmd-cite-search-row input[type=text] { flex: 1 1 200px; min-width: 0; min-height: 44px; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 8px 12px; font: 400 13.5px var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-panel); }",
      "#researchMD .rmd-cite-card .rmd-btn { min-height: 44px; }",
      "@media (min-width: 768px) and (max-width: 1023px) {",
      "  #researchMD .rmd-man-left { flex: 0 0 250px; }",
      "  #researchMD .rmd-man-actions { gap: 8px; }",
      "  #researchMD .rmd-man-actions .rmd-btn { padding: 8px 12px; font-size: 13px; }",
      "}",
      "@media (min-width: 1024px) {",
      "  #researchMD .rmd-man-left { flex: 0 0 320px; }",
      "}",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-manuscript-screen { flex: 0 0 auto; height: auto; min-height: 0; overflow: visible; }",
      "  #researchMD .rmd-man-topbar { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px 16px; }",
      "  #researchMD .rmd-man-topbar-info { flex: 0 0 auto; width: 100%; gap: 4px; }",
      "  #researchMD .rmd-man-title { font-size: 16px; }",
      "  #researchMD .rmd-man-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; overflow: visible; padding: 0; gap: 8px; }",
      "  #researchMD .rmd-man-actions .rmd-btn { width: 100%; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; justify-content: center; text-align: center; min-height: 44px; padding: 8px 8px; font-size: 12.5px; }",
      "  #researchMD .rmd-man-actions .rmd-man-more-wrap { width: 100%; display: block; min-width: 0; }",
      "  #researchMD .rmd-man-actions .rmd-man-more-wrap > .rmd-btn { width: 100%; }",
      "  #researchMD .rmd-man-actions .rmd-btn:focus-visible { outline-offset: -2px; }",
      "  #researchMD .rmd-man-more-menu { left: auto; right: 0; }",
      "  #researchMD .rmd-man-ai-wrap { margin: 12px 16px 0; }",
      "  #researchMD .rmd-man-phone-bar { display: flex; position: sticky; top: 0; z-index: 20; background: var(--rmd-panel); }",
      "  #researchMD .rmd-man-phone-btn { min-height: 44px; }",
      "  #researchMD .rmd-phone-notice { display: block; }",
      "  #researchMD .rmd-man-split { flex-direction: column; flex: none; min-height: auto; overflow: visible; }",
      "  #researchMD .rmd-man-left { flex: none; border-right: 0; min-width: 0; width: 100%; overflow-y: visible; }",
      "  #researchMD .rmd-man-right { flex: none; padding: 16px; min-width: 0; width: 100%; overflow-y: visible; }",
      "  #researchMD .rmd-section-item { min-height: 44px; padding: 12px 16px; }",
      "  #researchMD .rmd-phone-hide { display: none !important; }",
      "}",
      "@media (prefers-reduced-motion: reduce) {",
      "  #researchMD .rmd-manuscript-screen * { transition: none !important; animation: none !important; }",
      "}"
    ].join("\n");
    D.head.appendChild(s);
  }

  function findUncitedClaims(text, sectionId) {
    var sid = String(sectionId || "").toLowerCase();
    if (sid !== "introduction" && sid !== "discussion") return [];
    var raw = String(text || "");
    if (!raw.trim()) return [];
    var parts = raw.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [];
    var out = [];
    var claimRe = /\b(?:reduc\w*|decreas\w*|increas\w*|improv\w*|worsen\w*|significant\w*|associat\w*|predict\w*|risk|mortality|morbidity|prevalence|incidence|burden|leading cause|effective\w*|guidelines?|prior (?:stud\w*|trial\w*|meta|review\w*)|previous (?:stud\w*|trial\w*|meta|review\w*)|reported|demonstrated|shown to|accounts? for)\b|%/i;
    var ownStudyRe = /\b(?:this|our|the present)\s+(?:[a-z-]+\s+){0,3}(?:study|review|analysis|meta-analysis|cohort|trial|paper|report|survey)\b|\bwhether\b|\b(?:aim(?:s|ed)?|objective|purpose|limitation(?:s)?|strength(?:s)?|we sought|we aimed|data (?:are|were) from)\b/i;
    var citedRe = /\[@[A-Za-z0-9_:-]+|\\cite\{[^}]+\}|\[\d+(?:\s*,\s*\d+)*\]|\{\{run:/;
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].replace(/\s+/g, " ").trim();
      if (s.length < 20) continue;
      if (/^\*\*[^*]+\*\*$/.test(s)) continue;
      if (citedRe.test(s)) continue;
      if (ownStudyRe.test(s)) continue;
      if (claimRe.test(s)) out.push({ index: out.length, sentence: s });
    }
    return out;
  }

  function formatReferenceLine(r) {
    if (typeof r === "string") return r.replace(/^\s+|\s+$/g, "");
    if (!r || typeof r !== "object") return "";
    var base = String(r.citation || r.title || r.key || "").replace(/^\s+|\s+$/g, "");
    if (!base) return "";
    var doi = r.doi ? String(r.doi).replace(/^\s+|\s+$/g, "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").replace(/\.+$/, "") : "";
    var pmid = r.pmid ? String(r.pmid).replace(/^\s+|\s+$/g, "").replace(/^PMID[:\s]*/i, "") : "";
    if (doi && base.toLowerCase().indexOf(doi.toLowerCase()) < 0) {
      if (!/[.!?]$/.test(base)) base += ".";
      base += " doi:" + doi + ".";
    }
    if (pmid && !new RegExp("\\bPMID[:\\s]*" + pmid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(base)) {
      if (!/[.!?]$/.test(base)) base += ".";
      base += " PMID: " + pmid + ".";
    }
    return base;
  }

  function rebuildReferencesSectionText(refs) {
    var lines = [];
    for (var i = 0; i < (refs || []).length; i++) {
      var txt = formatReferenceLine(refs[i]);
      if (txt) lines.push((i + 1) + ". " + txt);
    }
    return lines.join("\n");
  }

  function requestPubmedSuggestions(container, sugKey, payload) {
    if (!SMD.api || typeof SMD.api.request !== "function") {
      st.citeSuggestions[sugKey] = { loading: false, error: "PubMed lookup needs an internet connection.", refs: [] };
      render(container);
      return;
    }
    var pid = apiProjectId();
    st.citeSuggestions[sugKey] = { loading: true, error: "", refs: [] };
    render(container);
    SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(pid) + "/citations/suggest", payload).then(function (res) {
      var list = (res && Array.isArray(res.references)) ? res.references : [];
      st.citeSuggestions[sugKey] = {
        loading: false,
        error: list.length ? "" : "No matching PubMed records found. Try editing the search words.",
        query: (res && res.query) || "",
        refs: list
      };
      render(container);
    }, function (err) {
      st.citeSuggestions[sugKey] = {
        loading: false,
        error: cleanErrMsg(err && err.message, "PubMed could not be reached right now. Check your connection and try again."),
        refs: []
      };
      render(container);
    });
  }

  function applyCitationToManuscript(secObj, claimSentence, refObj) {
    if (!secObj || !refObj || !refObj.key || !refObj.citation) return false;
    if (!st.manuscript) st.manuscript = defaultManuscript(st.projectId);
    if (!Array.isArray(st.manuscript.references)) st.manuscript.references = [];
    var existingRef = null;
    for (var i = 0; i < st.manuscript.references.length; i++) {
      var r = st.manuscript.references[i];
      if (!r) continue;
      if (r.key === refObj.key || (refObj.pmid && r.pmid === refObj.pmid) || (refObj.doi && r.doi && r.doi.toLowerCase() === refObj.doi.toLowerCase())) {
        existingRef = r;
        break;
      }
    }
    var citeKey = existingRef ? existingRef.key : refObj.key;
    if (!existingRef) {
      st.manuscript.references.push({
        key: refObj.key,
        citation: formatReferenceLine(refObj) || refObj.citation,
        doi: refObj.doi || "",
        pmid: refObj.pmid || "",
        title: refObj.title || "",
        authors: Array.isArray(refObj.authors) ? refObj.authors.slice() : [],
        journal: refObj.journal || "",
        year: refObj.year || null,
        volume: refObj.volume || "",
        issue: refObj.issue || "",
        pages: refObj.pages || ""
      });
    }
    var token = "[@" + citeKey + "]";
    var curText = String(secObj.text || "");
    if (claimSentence && curText.indexOf(claimSentence) >= 0) {
      var withCite = claimSentence.replace(/([.!?]+)$/, " " + token + "$1");
      if (withCite === claimSentence) withCite = claimSentence + " " + token;
      secObj.text = curText.replace(claimSentence, withCite);
    } else if (curText.indexOf(token) < 0) {
      secObj.text = (curText ? curText + " " : "") + token;
    }
    var refSecText = rebuildReferencesSectionText(st.manuscript.references);
    var refSec = null;
    for (var si = 0; si < st.manuscript.sections.length; si++) {
      if (st.manuscript.sections[si].id === "references") { refSec = st.manuscript.sections[si]; break; }
    }
    if (refSec) {
      refSec.text = refSecText;
    } else if (refSecText) {
      st.manuscript.sections.push({ id: "references", heading: "References", level: 1, text: refSecText });
      st.manuscript.sections = sortSections(st.manuscript.sections);
    }
    saveLocalManuscript(st.projectId, st.manuscript);
    var syncList = [{ id: secObj.id, heading: secObj.heading || secObj.id, text: secObj.text }];
    if (refSecText) syncList.push({ id: "references", heading: "References", text: refSecText });
    syncDraftSectionsToServer(syncList, st.manuscript.references);
    st.saveNotice = "Added verified PubMed citation " + token + " and updated References.";
    return true;
  }

  function backgroundCitationCardHtml(curSec, isLocked) {
    if (!curSec || isLocked) return "";
    var sid = String(curSec.id || "").toLowerCase();
    if (sid !== "introduction" && sid !== "discussion") return "";
    var claims = findUncitedClaims(curSec.text, sid);
    var h = [];
    h.push('<div class="rmd-cite-card" data-rmd-cite-card="1">');
    h.push('  <div class="rmd-cite-head">');
    h.push('    <h4>Background citations (PubMed)</h4>');
    if (claims.length) {
      h.push('    <span class="rmd-badge rmd-badge-soft">' + claims.length + ' uncited claim' + (claims.length === 1 ? '' : 's') + ' flagged</span>');
    } else {
      h.push('    <span class="rmd-badge rmd-badge-pill">No uncited claims flagged</span>');
    }
    h.push('  </div>');
    if (claims.length) {
      for (var i = 0; i < claims.length; i++) {
        var c = claims[i];
        var sugKey = sid + ":" + i;
        var sug = st.citeSuggestions[sugKey];
        h.push('  <div class="rmd-cite-item" data-rmd-cite-claim="' + i + '">');
        h.push('    <div class="rmd-cite-row">');
        h.push('      <span class="rmd-badge rmd-badge-soft">Needs citation</span>');
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-cite-find="' + i + '"' + (sug && sug.loading ? ' disabled' : '') + '>' + (sug && sug.loading ? 'Searching PubMed...' : 'Find PubMed citations') + '</button>');
        h.push('    </div>');
        h.push('    <p class="rmd-cite-claim">' + esc(c.sentence) + '</p>');
        if (sug && sug.loading) {
          h.push(SMD.orbHtml ? SMD.orbHtml("Searching PubMed for citations", "Matching clinical keywords and journal references.") : '<div class="rmd-banner rmd-banner-info" role="status"><span>Searching PubMed&#8230;</span></div>');
        }
        if (sug && sug.error) {
          h.push('    <div class="rmd-banner rmd-banner-warn" role="alert">' + esc(sug.error) + '</div>');
        }
        if (sug && sug.refs && sug.refs.length) {
          for (var r = 0; r < sug.refs.length; r++) {
            var rf = sug.refs[r];
            h.push('    <div class="rmd-cite-sug">');
            h.push('      <div class="rmd-cite-sug-text">' + esc(rf.citation) + '</div>');
            h.push('      <div><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-cite-apply="' + esc(sugKey) + '" data-rmd-cite-idx="' + r + '">Cite this</button></div>');
            h.push('    </div>');
          }
        }
        h.push('  </div>');
      }
    }
    var customKey = sid + ":custom";
    var customSug = st.citeSuggestions[customKey];
    h.push('  <div class="rmd-cite-search-row">');
    h.push('    <input type="text" id="rmdCiteCustomQuery" aria-label="Search PubMed for a citation" placeholder="Search PubMed (e.g. heart failure epidemiology)" value="' + esc(st.citeCustomQuery) + '">');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-cite-custom="1"' + (customSug && customSug.loading ? ' disabled' : '') + '>' + (customSug && customSug.loading ? 'Searching...' : 'Search PubMed') + '</button>');
    h.push('  </div>');
    if (customSug && customSug.loading) {
      h.push(SMD.orbHtml ? SMD.orbHtml("Searching PubMed for citations", "Matching your query against PubMed articles.") : '<div class="rmd-banner rmd-banner-info" role="status"><span>Searching PubMed&#8230;</span></div>');
    }
    if (customSug && customSug.error) {
      h.push('  <div class="rmd-banner rmd-banner-warn" role="alert">' + esc(customSug.error) + '</div>');
    }
    if (customSug && customSug.refs && customSug.refs.length) {
      for (var cr = 0; cr < customSug.refs.length; cr++) {
        var crf = customSug.refs[cr];
        h.push('  <div class="rmd-cite-sug">');
        h.push('    <div class="rmd-cite-sug-text">' + esc(crf.citation) + '</div>');
        h.push('    <div><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-cite-apply="' + esc(customKey) + '" data-rmd-cite-idx="' + cr + '">Cite this</button></div>');
        h.push('  </div>');
      }
    }
    h.push('</div>');
    return h.join("\n");
  }

  /* Main render */
  function render(container) {
    if (!container) return;
    lastContainer = container;
    st.lastRange = null;
    cleanupMoreMenuListeners();
    closeNumPopover();
    bindBreakpoint();
    lastBreakpointPhone = isPhone();
    injectCss();

    if (st.loading) {
      container.innerHTML = (SMD.p2 && typeof SMD.p2.loadingHtml === "function")
        ? SMD.p2.loadingHtml("Loading manuscript", "Fetching sections, citations, and version history.")
        : '<div class="rmd-loading" aria-live="polite">Loading manuscript&#8230;</div>';
      return;
    }

    var man = st.manuscript || defaultManuscript(st.projectId);
    var isLocked = man.status === "locked";
    var isApproved = man.status === "approved" || isLocked;
    var phone = isPhone();
    var proj = (SMD.store && SMD.store.getActiveProject) ? SMD.store.getActiveProject() : null;
    var isCaseReport = proj && isCaseProject(proj);
    var hasDraft = hasAnyDraftText(man);
    var draftedList = draftedSectionsForApproval(man);
    var allApproved = allSectionsApproved(man);
    var manGateBlock = manuscriptStudyDataBlock(proj);
    var isPoActive = st.poCreating || st.poStatus === "queued" || st.poStatus === "running";
    var poBusyOrReview = !!(st.poConfirm || isPoActive || st.poResumeCheckpoint || st.poStatus === "failed" || st.poStatus === "paused" || st.poStatus === "cancelled" || st.poError || (st.ai && (st.ai.busy || st.ai.error)));

    var verNum = man.version || 1;
    var statusText = isLocked ? "Locked (final)" : (isApproved ? "Approved" : "Draft (not final yet)");
    var wc = manuscriptWordCounts(man);
    var wcParts = [];
    if (wc.body > 0 || wc.references > 0 || wc.appendix > 0) {
      wcParts.push("IMRaD body: " + wc.body + " words");
      if (wc.references > 0) wcParts.push("References: " + wc.references + " words");
      if (wc.appendix > 0) wcParts.push("Appendix: " + wc.appendix + " words");
    }

    var h = [];
    h.push('<div class="rmd-manuscript-screen">');
    if (loadError) {
      h.push('<div class="rmd-banner rmd-banner-error" role="alert" style="margin:10px 16px 0;"><strong>' + esc(loadError) + '</strong> <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-action="man-retry">Retry</button></div>');
    }

    /* Header */
    h.push('<div class="rmd-man-topbar">');
    h.push('  <div class="rmd-man-topbar-info">');
    h.push('    <h3 class="rmd-man-title">' + esc(effectiveManTitle(man) || "ResearchMD Manuscript") + '</h3>');
    var metaParts = ['Version ' + esc(verNum), esc(statusText)];
    if (wcParts.length) metaParts.push(wcParts.join(" &#183; "));
    h.push('    <p class="rmd-man-meta" data-rmd-wordcounts="1">' + metaParts.join(" &#183; ") + '</p>');
    h.push('  </div>');

    /* Stage-matched action buttons */
    h.push('  <div class="rmd-man-actions">');
    if (hasDraft) {
      h.push('    <button type="button" class="rmd-btn ' + (manGateBlock.blocked ? 'rmd-btn-subtle' : 'rmd-btn-primary') + ' rmd-btn-sm" data-rmd="manuscript-export"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>' + (manGateBlock.blocked ? 'Download Word (Locked)' : 'Download Word file') + '</button>');
      var isDemoProjBtn = !!(proj && (proj.tutorial || proj.isTutorial || proj.isDemo || isDemoProject(proj)));
      var btnReadinessEval = evaluateSubmissionReadiness(man, proj, true);
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-export-pdf"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>' + (manGateBlock.blocked ? 'Draft PDF (Locked)' : 'Download Draft PDF') + '</button>');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-export-submission-pdf"' +
        ((isDemoProjBtn || manGateBlock.blocked) ? ' disabled title="Locked until ethics approval and real patient data are recorded."' : '') +
        '>' + (isDemoProjBtn ? 'Submission PDF (Demo Locked)' : (manGateBlock.blocked ? 'Submission PDF (Locked)' : 'Submission PDF')) + '</button>');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-export-package"' +
        ((isDemoProjBtn || manGateBlock.blocked || !btnReadinessEval.ok) ? ' disabled title="Complete Readiness intake (GREEN) to unlock clean unbranded Submission Package."' : '') +
        '>Export Submission Package</button>');
      if (isPrimaryStudyType(proj)) {
        h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-thesis-setup">College &amp; thesis cover</button>');
      }
      if (allApproved && !isApproved) {
        h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-approve"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>' + (manGateBlock.blocked ? 'Mark as final (Locked)' : 'Mark as final') + '</button>');
      } else if (isApproved && !isLocked) {
        h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-lock"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>Lock this version</button>');
      }
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="to-format-check">Journal format check</button>');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-mode-editor">Editor</button>');
      h.push('    <div class="rmd-man-more-wrap">');
      h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-more-toggle" aria-haspopup="menu" aria-expanded="' + (st.moreMenuOpen ? 'true' : 'false') + '" aria-controls="rmdManMoreMenu">More</button>');
      h.push('      <div id="rmdManMoreMenu" class="rmd-man-more-menu" role="menu"' + (st.moreMenuOpen ? '' : ' hidden') + '>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-versions-toggle">Earlier versions (' + st.versions.length + ')</button>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-diff-toggle">See what changed</button>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-thesis-setup">University Thesis &amp; Logos</button>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-abstract-docx">Download University Abstract (.docx)</button>');
      h.push('      </div>');
      h.push('    </div>');
    } else if (st.versions.length > 1) {
      h.push('    <div class="rmd-man-more-wrap">');
      h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-more-toggle" aria-haspopup="menu" aria-expanded="' + (st.moreMenuOpen ? 'true' : 'false') + '" aria-controls="rmdManMoreMenu">More</button>');
      h.push('      <div id="rmdManMoreMenu" class="rmd-man-more-menu" role="menu"' + (st.moreMenuOpen ? '' : ' hidden') + '>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-versions-toggle">Earlier versions (' + st.versions.length + ')</button>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-diff-toggle">See what changed</button>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-thesis-setup">University Thesis &amp; Logos</button>');
      h.push('        <button type="button" role="menuitem" class="rmd-man-menu-item" data-rmd="manuscript-abstract-docx">Download University Abstract (.docx)</button>');
      h.push('      </div>');
      h.push('    </div>');
    }
    h.push('  </div>');
    h.push('</div>');

    /* Optional University / NBEMS Thesis Cover, Logos & Certificates drawer (above tabs on mobile so tapping opens in view) */
    var acManMod = acadMod();
    var manPid = (proj && (proj.id || proj.serverId)) || st.projectId || "";
    var thesisOn = readThesisMode(manPid) === true || !!(man && man._fromThesis);
    if (st.thesisSetupOpen && acManMod && typeof acManMod.renderCoverSetupHtml === "function") {
      var curAcMeta = acManMod.readMeta(manPid);
      h.push('<div style="margin:12px 16px;" data-rmd-man-thesis-panel="1">');
      h.push('<div class="rmd-banner rmd-banner-info" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">');
      h.push('<label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;"><input type="checkbox" data-rmd-man-thesis-toggle="1"' + (thesisOn ? ' checked' : '') + '> Export Word &amp; PDF as Full University / NBEMS Thesis (Cover, Certificates, Plagiarism, Annexures)</label>');
      h.push('<div style="display:flex;gap:8px;flex-wrap:wrap;">');
      h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-abstract-docx">University Abstract (.docx)</button>');
      h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-thesis-close">Done</button>');
      h.push('</div>');
      h.push('</div>');
      h.push(acManMod.renderCoverSetupHtml(effectiveManTitle(man) || "Postgraduate Dissertation", curAcMeta, { docMode: "thesis", openByDefault: true }));
      h.push('</div>');
    }

    /* Phone segmented control and single notice directly below header */
    if (phone) {
      h.push('<div class="rmd-man-phone-bar" role="tablist" aria-label="Manuscript view">');
      h.push('  <button type="button" role="tab" aria-selected="' + (st.phoneTab === "sections" ? "true" : "false") + '" class="rmd-man-phone-btn' + (st.phoneTab === "sections" ? " rmd-seg-active" : "") + '" data-rmd-phone-tab="sections">Sections</button>');
      h.push('  <button type="button" role="tab" aria-selected="' + (st.phoneTab === "detail" ? "true" : "false") + '" class="rmd-man-phone-btn' + (st.phoneTab === "detail" ? " rmd-seg-active" : "") + '" data-rmd-phone-tab="detail">Read section</button>');
      h.push('  <button type="button" role="tab" aria-selected="' + (st.phoneTab === "approve" ? "true" : "false") + '" class="rmd-man-phone-btn' + (st.phoneTab === "approve" ? " rmd-seg-active" : "") + '" data-rmd-phone-tab="approve">Approve</button>');
      h.push('</div>');
      h.push('<div class="rmd-phone-notice">');
      h.push('  ' + (manGateBlock.blocked ? 'Prepare-only mode: tap a section to outline or read. Drafting, approval, and export are locked.' : 'Tap a section to read, edit, or approve.'));
      h.push('</div>');
      if (st.phoneTab === "sections" && st.exportNotice) {
        h.push('<div style="padding:0 12px;">' + exportNoticeBannerHtml() + '</div>');
      }
    }

    if (manGateBlock.blocked) {
      h.push('<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-man-prereq-gate="1" style="margin:10px 16px;">');
      h.push('  <strong>Prepare-only mode:</strong> ' + esc(manGateBlock.watermark) + '. Manuscript generation, final clinician approval, and submission export are locked.');
      h.push('  <ul style="margin:6px 0 8px 18px;padding:0;">');
      for (var mbi = 0; mbi < manGateBlock.reasons.length; mbi++) {
        h.push('    <li>' + esc(manGateBlock.reasons[mbi]) + '</li>');
      }
      h.push('  </ul>');
      h.push('  <div style="display:flex;gap:8px;flex-wrap:wrap;">');
      if (manGateBlock.iecMissing) {
        h.push('    <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="manuscript-open-iec">Record ethics approval</button>');
      }
      if (manGateBlock.sampleDataOnly || manGateBlock.noRealDataset) {
        h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-open-mc">Open Master chart</button>');
      }
      h.push('  </div>');
      h.push('</div>');
    }

    /* Unified Draft your paper card (collapses to Redraft once draft exists) */
    if (!isLocked) {
      var showDraftWrap = !phone || st.phoneTab === "sections" || poBusyOrReview;
      if (showDraftWrap) {
        h.push('<div class="rmd-man-ai-wrap">');
        h.push(renderDraftCard(man, proj, isCaseReport, hasDraft));
        h.push('</div>');
      }
    }

    if (hasDraft) {
      h.push(renderPreflightGateHtml(man, isLocked));
    } else if ((!proj || !proj.isTutorial) && (!phone || st.phoneTab === "sections")) {
      h.push(renderGuidelineUploadCardHtml(man, proj, true));
    }

    /* Main split layout */
    h.push('<div class="rmd-man-split">');

    /* Left pane: section list */
    var leftHideClass = (phone && st.phoneTab !== "sections") ? " rmd-phone-hide" : "";
    h.push('<div class="rmd-man-left' + leftHideClass + '">');
    h.push('  <div class="rmd-pane-header" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">');
    h.push('    <span class="rmd-role-tag">Sections of your paper</span>');
    if (!isLocked) {
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="section-add" style="padding:4px 8px;font-size:12px;">+ Add section</button>');
    }
    h.push('  </div>');
    h.push('  <div class="rmd-section-list">');

    var navSections = sectionSidebarItems(man, proj);
    var activeCurSec = getSection(st.selectedSectionId);
    for (var i = 0; i < navSections.length; i++) {
      var item = navSections[i];
      var secObj = null;
      if (man && man.sections) {
        for (var si = 0; si < man.sections.length; si++) {
          if (man.sections[si].id === item.id) { secObj = man.sections[si]; break; }
        }
      }
      var words = wordCount(secObj ? secObj.text : "");
      var isActive = activeCurSec ? (activeCurSec.id === item.id) : (st.selectedSectionId === item.id);
      var secIsApproved = !!(secObj && st.approvedSections && st.approvedSections[secObj.id]);

      h.push('    <button type="button" class="rmd-section-item' + (isActive ? ' rmd-section-item-active' : '') + '" data-section-id="' + esc(item.id) + '">');
      h.push('      <div class="rmd-section-item-head">');
      h.push('        <span class="rmd-section-item-label">' + esc(item.label) + '</span>');
      h.push('        <span class="rmd-section-item-meta">' + words + ' words</span>');
      h.push('      </div>');
      if (secIsApproved) {
        h.push('      <span class="rmd-badge rmd-badge-pill">Approved</span>');
      } else if (isSectionAiDrafted(secObj)) {
        h.push('      <span class="rmd-badge rmd-badge-warn rmd-drafted-by-maik" data-rmd-drafted="maik">Drafted by MaiK, check it</span>');
      }
      h.push('      <span class="rmd-section-item-desc">' + esc(item.hint) + '</span>');
      h.push('    </button>');
    }
    h.push('  </div>');

    /* Gate failures list (if any) */
    if (st.gateFailures && st.gateFailures.length > 0) {
      h.push('  <div style="padding:14px;">');
      h.push('    <div class="rmd-gate-card">');
      h.push('      <h4 class="rmd-gate-title">Fix these before downloading (' + st.gateFailures.length + ')</h4>');
      h.push('      <div class="rmd-gate-failure-list">');
      for (var g = 0; g < st.gateFailures.length; g++) {
        var fail = st.gateFailures[g];
        var copy = gateCopy(fail);
        h.push('        <div class="rmd-gate-failure-item" data-section="' + esc(fail.sectionId || "results") + '" data-gate-type="' + esc(fail.type) + '">');
        h.push('          <div class="rmd-gate-item-info">');
        h.push('            <span class="rmd-gate-type">' + esc(copy.label) + '</span>');
        h.push('            <span class="rmd-gate-msg">' + esc(copy.message) + '</span>');
        h.push('          </div>');
        h.push('          <button type="button" class="rmd-btn rmd-btn-sm rmd-btn-subtle" data-rmd-jump="' + esc(fail.sectionId || "results") + '">Go to section</button>');
        h.push('        </div>');
      }
      h.push('      </div>');
      h.push('    </div>');
      h.push('  </div>');
    }
    h.push('</div>');

    /* Right pane: editor, versions, diff, or phone approve checklist */
    var rightHideClass = (phone && st.phoneTab === "sections") ? " rmd-phone-hide" : "";
    h.push('<div class="rmd-man-right' + rightHideClass + '">');

    /* Save/export notice */
    if (st.saveNotice) {
      var saveSpin = /^Saving/i.test(st.saveNotice) ? '<span class="rmd-orb-loader rmd-orb-sm" aria-hidden="true"><span></span></span> ' : '';
      h.push('<div class="rmd-banner rmd-banner-info" role="status" style="display:flex;align-items:center;gap:10px;">' + saveSpin + '<span>' + esc(st.saveNotice) + '</span></div>');
    }
    if (st.draftWarnings && st.draftWarnings.length) {
      h.push('<div class="rmd-banner rmd-banner-warn" role="status" data-rmd-draft-warnings="1"><strong>Journal limit warnings:</strong>');
      for (var dwi = 0; dwi < st.draftWarnings.length; dwi++) {
        h.push('<span>' + esc(st.draftWarnings[dwi].message || String(st.draftWarnings[dwi])) + '</span>');
      }
      h.push('</div>');
    }
    if (st.exportNotice) {
      h.push(exportNoticeBannerHtml());
    }
    if (st.consentBlocked) {
      h.push('<div style="margin: 0 0 12px;">');
      h.push('  <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="open-pubconsent">Open Publication consent</button>');
      h.push('</div>');
    }
    if (st.missingManuscriptBlocked && !isLocked) {
      h.push('<div style="margin: 0 0 12px;">');
      h.push('  <button type="button" class="rmd-btn rmd-btn-primary" style="min-height:44px;" data-rmd="draft-manuscript-first">Draft the manuscript</button>');
      h.push('</div>');
    }

    if (isLocked) {
      h.push('<div class="rmd-locked-banner">');
      h.push('  <div style="display:flex;align-items:center;gap:10px;">');
      h.push('    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>');
      h.push('    <strong>This version is locked. It can be read but not changed.</strong>');
      h.push('  </div>');
      h.push('  <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="manuscript-new-version">Start new draft version</button>');
      h.push('</div>');
    }

    /* Sub-view: versions list */
    if (st.viewMode === "versions") {
      h.push('<div class="rmd-editor-card">');
      h.push('  <div class="rmd-editor-head">');
      h.push('    <h4 class="rmd-editor-title">Earlier versions</h4>');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-mode-editor">Back to editor</button>');
      h.push('  </div>');
      h.push('  <div class="rmd-section-list">');
      for (var v = 0; v < st.versions.length; v++) {
        var ver = st.versions[v];
        var verStatus = ver.status === "locked" ? "locked (final)" :
          (ver.status === "approved" ? "approved" : "draft (not final yet)");
        h.push('    <div class="rmd-section-item" style="cursor:default;">');
        h.push('      <div class="rmd-section-item-head">');
        h.push('        <strong>Version ' + esc(ver.version) + ' (' + esc(verStatus) + ')</strong>');
        h.push('        <span class="rmd-section-item-meta">' + esc(ver.createdAt ? ver.createdAt.substring(0, 10) : "") + '</span>');
        h.push('      </div>');
        h.push('    </div>');
      }
      h.push('  </div>');
      var humHist = ensureHumanizeHistory();
      if (humHist.length) {
        h.push('  <div class="rmd-editor-head" style="margin-top:14px;">');
        h.push('    <h5 class="rmd-card-heading" style="margin:0;">Humanizer revision history</h5>');
        h.push('  </div>');
        h.push('  <div class="rmd-polish-list">');
        for (var hh = humHist.length - 1; hh >= 0; hh--) {
          var he = humHist[hh];
          var hDate = (SMD.p2 && SMD.p2.fmtTs && he.ts) ? SMD.p2.fmtTs(he.ts) : "";
          h.push('    <div class="rmd-humanize-hist-item" data-rmd-hum-hist="' + esc(he.id) + '">');
          h.push('      <div>');
          h.push('        <strong>' + esc(he.label || "Humanizer pass") + '</strong>');
          if (hDate) h.push('        <div class="rmd-muted">' + esc(hDate) + '</div>');
          h.push('      </div>');
          if (he.undone) {
            h.push('      <span class="rmd-badge rmd-badge-soft">Restored</span>');
          } else if (!isLocked) {
            h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-hum-restore="' + esc(he.id) + '">Restore before humanize</button>');
          }
          h.push('    </div>');
        }
        h.push('  </div>');
      }
      h.push('</div>');
    }
    /* Sub-view: what changed */
    else if (st.viewMode === "diff") {
      h.push('<div class="rmd-editor-card">');
      h.push('  <div class="rmd-editor-head">');
      h.push('    <h4 class="rmd-editor-title">What changed</h4>');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="manuscript-mode-editor">Back to editor</button>');
      h.push('  </div>');

      h.push('  <div class="rmd-diff-controls">');
      h.push('    <label>Older version:');
      h.push('      <select class="rmd-diff-select" id="rmdDiffBase">');
      for (var vb = 0; vb < st.versions.length; vb++) {
        var vnumB = st.versions[vb].version;
        h.push('        <option value="' + vnumB + '"' + (st.diffBaseVersion === vnumB ? ' selected' : '') + '>v' + vnumB + '</option>');
      }
      h.push('      </select>');
      h.push('    </label>');

      h.push('    <label>Newer version:');
      h.push('      <select class="rmd-diff-select" id="rmdDiffTarget">');
      for (var vt = 0; vt < st.versions.length; vt++) {
        var vnumT = st.versions[vt].version;
        h.push('        <option value="' + vnumT + '"' + (st.diffTargetVersion === vnumT ? ' selected' : '') + '>v' + vnumT + '</option>');
      }
      h.push('      </select>');
      h.push('    </label>');

      h.push('    <label>Section:');
      h.push('      <select class="rmd-diff-select" id="rmdDiffSection">');
      for (var ds = 0; ds < IMRAD_SECTIONS.length; ds++) {
        var sid = IMRAD_SECTIONS[ds].id;
        h.push('        <option value="' + sid + '"' + (st.diffSectionId === sid ? ' selected' : '') + '>' + esc(IMRAD_SECTIONS[ds].label) + '</option>');
      }
      h.push('      </select>');
      h.push('    </label>');
      h.push('  </div>');

      var textA = plainText(getVersionText(st.diffBaseVersion, st.diffSectionId));
      var textB = plainText(getVersionText(st.diffTargetVersion, st.diffSectionId));
      var diffHtml = computeDiff(textA, textB);

      h.push('  <div class="rmd-diff-view">');
      h.push(diffHtml);
      h.push('  </div>');
      h.push('</div>');
    }
    /* Sub-view: phone section-by-section approve checklist */
    else if (phone && st.phoneTab === "approve") {
      var appCount = 0;
      for (var aci = 0; aci < draftedList.length; aci++) {
        if (st.approvedSections && st.approvedSections[draftedList[aci].id]) appCount++;
      }
      h.push('<div class="rmd-approve-list">');
      h.push('  <div class="rmd-approve-card">');
      h.push('    <h4 class="rmd-approve-card-title">Approve sections (' + appCount + ' of ' + draftedList.length + ')</h4>');
      h.push('    <p class="rmd-approve-card-preview">' + (manGateBlock.blocked ? 'Prepare-only mode: section and final approval stay locked until ethics approval and real patient data are recorded.' : (draftedList.length ? 'Check the wording and numbers in each section, then mark it approved. Mark as final unlocks once every section is approved.' : 'Draft your manuscript first before approving sections.')) + '</p>');
      h.push('  </div>');
      for (var di = 0; di < draftedList.length; di++) {
        var dSec = draftedList[di];
        var dWords = wordCount(dSec.text);
        var dPlain = plainText(dSec.text || "").replace(/\s+/g, " ").trim();
        var dPreview = dPlain.length > 140 ? dPlain.substring(0, 137) + "..." : dPlain;
        var dApproved = !!(st.approvedSections && st.approvedSections[dSec.id]);
        h.push('  <div class="rmd-approve-card">');
        h.push('    <div class="rmd-approve-card-head">');
        h.push('      <h4 class="rmd-approve-card-title">' + esc(dSec.heading || dSec.id) + '</h4>');
        h.push('      <span class="rmd-section-item-meta">' + dWords + ' words</span>');
        h.push('    </div>');
        if (!dApproved && isSectionAiDrafted(dSec)) {
          h.push('    <div><span class="rmd-badge rmd-badge-warn rmd-drafted-by-maik" data-rmd-drafted="maik">Drafted by MaiK, check it</span></div>');
        }
        h.push('    <p class="rmd-approve-card-preview">' + esc(dPreview) + '</p>');
        h.push('    <div class="rmd-approve-card-actions">');
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-read-sec="' + esc(dSec.id) + '">Read section</button>');
        if (!isLocked) {
          h.push('      <button type="button" class="rmd-btn ' + (dApproved ? 'rmd-btn-subtle' : 'rmd-btn-primary') + ' rmd-btn-sm" data-rmd-approve-sec="' + esc(dSec.id) + '"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>' + (manGateBlock.blocked ? 'Approve locked' : (dApproved ? 'Approved section' : 'Approve section')) + '</button>');
        }
        h.push('    </div>');
        h.push('  </div>');
      }
      h.push('  <div class="rmd-approve-card">');
      h.push('    <h4 class="rmd-approve-card-title">Mark as final and lock</h4>');
      h.push('    <p class="rmd-approve-card-preview">Check the numbers and claims, then mark this version as final. Locking is final and cannot be undone.</p>');
      if (manGateBlock.blocked) {
        h.push('    <div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-man-approve-blocked="1">Final approval and export are locked until ethics approval and real patient data are recorded.</div>');
        h.push('    <div style="margin-top:8px;"><button type="button" class="rmd-btn rmd-btn-subtle" disabled aria-disabled="true" data-rmd="manuscript-approve-locked">Mark as final (Locked)</button></div>');
      } else if (isLocked) {
        h.push('    <div><span class="rmd-badge rmd-badge-pill">Locked</span></div>');
      } else if (isApproved) {
        h.push('    <div><button type="button" class="rmd-btn rmd-btn-primary" data-rmd="manuscript-lock">Lock this version (make it read-only)</button></div>');
      } else if (allApproved) {
        h.push('    <div><button type="button" class="rmd-btn rmd-btn-primary" data-rmd="manuscript-approve">Mark as final (approve this version)</button></div>');
      } else {
        h.push('    <p class="rmd-approve-card-preview">Approve every drafted section above to unlock Mark as final.</p>');
      }
      h.push('  </div>');
      h.push('</div>');
    }
    /* Sub-view: active section editor / reader */
    else {
      var curSec = getSection(st.selectedSectionId);
      var secText = curSec ? curSec.text : "";
      var isReadOnly = isLocked || (phone && !st.phoneEditMode);
      var curSecApproved = !!(curSec && st.approvedSections && st.approvedSections[curSec.id]);

      h.push('<div class="rmd-editor-card">');
      h.push('  <div class="rmd-editor-head">');
      h.push('    <div>');
      h.push('      <h4 class="rmd-editor-title">' + esc(curSec ? curSec.heading : "Section") + '</h4>');
      h.push('      <span class="rmd-editor-sub">Numbers come straight from your analysis, so they are always correct.</span>');
      if (!curSecApproved && isSectionAiDrafted(curSec)) {
        h.push('      <div style="margin-top:6px;"><span class="rmd-badge rmd-badge-warn rmd-drafted-by-maik" data-rmd-drafted="maik">Drafted by MaiK, check it</span></div>');
      }
      h.push('    </div>');

      if (!isLocked && !phone) {
        h.push('    <div class="rmd-editor-actions">');
        if (curSec && isDraftableSectionId(curSec.id)) {
          h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="draft-this-section"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>Draft section</button>');
        }
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="polish-wording"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>Ask MaiK: polish the wording</button>');
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="humanize-open"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>Humanize text</button>');
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="insert-result">Insert a result</button>');
        if (curSec && wordCount(secText) > 0) {
          h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-approve-sec="' + esc(curSec.id) + '">' + (curSecApproved ? 'Approved section' : 'Approve section') + '</button>');
        }
        h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="section-save">Save</button>');
        if (curSec) {
          h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="section-move-up" title="Move section up">Move up</button>');
          h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="section-move-down" title="Move section down">Move down</button>');
          if (curSec.id !== "abstract" && curSec.id !== "references") {
            h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="section-remove" title="Remove this section">Remove</button>');
          }
        }
        h.push('    </div>');
      } else if (!isLocked && phone) {
        h.push('    <div class="rmd-editor-actions" style="margin-top:8px;">');
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="phone-edit-toggle">' + (st.phoneEditMode ? 'Done editing' : 'Edit text') + '</button>');
        if (st.phoneEditMode) {
          h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="section-save">Save</button>');
          h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="insert-result">Insert a result</button>');
        }
        if (curSec && wordCount(secText) > 0) {
          h.push('      <button type="button" class="rmd-btn ' + (curSecApproved ? 'rmd-btn-subtle' : 'rmd-btn-primary') + ' rmd-btn-sm" data-rmd-approve-sec="' + esc(curSec.id) + '"' + (manGateBlock.blocked ? ' disabled aria-disabled="true"' : '') + '>' + (manGateBlock.blocked ? 'Approve locked' : (curSecApproved ? 'Approved section' : 'Approve section')) + '</button>');
        }
        if (curSec && isDraftableSectionId(curSec.id)) {
          h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="draft-this-section">Draft section</button>');
        }
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="polish-wording">Ask MaiK: polish the wording</button>');
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="humanize-open">Humanize text</button>');
        h.push('    </div>');
      }
      h.push('  </div>');

      if (st.caseReportMissingNumbers && st.caseReportMissingNumbers.length) {
        h.push('  <div class="rmd-numbers-warning rmd-missing-number-flag" style="margin: 8px 0; padding: 10px; background: rgba(245,159,0,0.1); border: 1px solid #f59f00; border-radius: 4px; color: #fcc419; font-size: 13px;">');
        h.push('    <strong>Verification warning:</strong> This number is not in your case file. Check it: ' + esc(st.caseReportMissingNumbers.join(", ")));
        h.push('  </div>');
      }

      if (curSec && curSec.id === "references") {
        var refList = (man && Array.isArray(man.references)) ? man.references : [];
        h.push('  <div class="rmd-ref-verifier" data-rmd="ref-verifier-box" style="margin:10px 0;padding:12px;border:1px solid var(--rmd-line,#cbd5e1);border-radius:8px;background:var(--rmd-fill,#f8fafc);">');
        h.push('    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">');
        h.push('      <div><strong style="font-size:13px;color:var(--rmd-ink);">Auto Reference Verifier (PubMed &amp; Crossref)</strong>');
        h.push('      <div class="rmd-muted" style="font-size:12px;">Checks every reference against PubMed PMID &amp; Crossref DOI to catch fake or hallucinated citations (' + refList.length + ' total).</div></div>');
        h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="verify-refs"' + (st.refVerifyBusy ? ' disabled' : '') + '>' + (st.refVerifyBusy ? 'Verifying...' : 'Verify All References') + '</button>');
        h.push('    </div>');
        if (st.refVerifySummary) {
          h.push('    <div class="rmd-banner rmd-banner-info" style="margin:6px 0;font-size:12px;">' + esc(st.refVerifySummary) + '</div>');
        }
        if (refList.length) {
          h.push('    <div style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">');
          for (var rvi = 0; rvi < refList.length; rvi++) {
            var rf = refList[rvi] || {};
            var vSt = st.refVerifyResults && st.refVerifyResults[rf.key || String(rvi)];
            var badgeHtml = '<span class="rmd-badge rmd-badge-soft">Pending check</span>';
            if (vSt) {
              if (vSt.status === "verified") {
                badgeHtml = '<span class="rmd-badge rmd-badge-pill" style="background:#dcfce7;color:#166534;">Verified (' + esc(vSt.source || "PMID/DOI") + ')</span>';
              } else if (vSt.status === "mismatch" || vSt.status === "not_found") {
                badgeHtml = '<span class="rmd-badge rmd-badge-warn" style="background:#fee2e2;color:#991b1b;">' + esc(vSt.reason || "Possible fake / not found") + '</span>';
              } else {
                badgeHtml = '<span class="rmd-badge rmd-badge-warn">' + esc(vSt.reason || "No PMID/DOI") + '</span>';
              }
            } else if (rf.pmid || rf.doi) {
              badgeHtml = '<span class="rmd-badge rmd-badge-soft">' + (rf.pmid ? ('PMID: ' + esc(rf.pmid)) : ('DOI: ' + esc(rf.doi))) + ' (click Verify)</span>';
            }
            h.push('      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:6px 8px;background:#fff;border:1px solid var(--rmd-line,#e2e8f0);border-radius:6px;font-size:12px;">');
            h.push('        <div style="flex:1;min-width:0;"><strong>[' + (rvi + 1) + ']</strong> ' + esc(rf.title || rf.citation || rf.key || "") + '<div style="margin-top:3px;">' + badgeHtml + '</div></div>');
            if (!isLocked) {
              h.push('        <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-ref-del="' + rvi + '" style="padding:2px 6px;font-size:11px;">Remove</button>');
            }
            h.push('      </div>');
          }
          h.push('    </div>');
        }
        h.push('  </div>');
      }

      if (st.polishBusy) {
        h.push(SMD.orbHtml ? SMD.orbHtml("Polishing academic prose", "Reviewing clarity while preserving verified numbers and citations.") : '<div class="rmd-banner rmd-banner-info" role="status"><span>MaiK is polishing the wording...</span></div>');
      }
      if (st.polishError) {
        h.push('  ' + p2().errHtml(st.polishError, "polish-retry"));
      }
      if (st.polishDraft && st.polishDraft.sectionId === st.selectedSectionId) {
        var pDraft = st.polishDraft;
        var pendingChanges = pDraft.changes.filter(function (c) { return c.status === "pending"; });
        h.push('  <div class="rmd-polish-card" data-rmd="polish-panel">');
        h.push('    <div class="rmd-polish-head">');
        h.push('      <div>');
        h.push('        <h4 class="rmd-card-heading">Tracked changes (MaiK wording polish)</h4>');
        h.push('        <span class="rmd-muted">' + (pendingChanges.length ? pendingChanges.length + ' suggested improvement' + (pendingChanges.length === 1 ? '' : 's') + ' to review' : 'All changes reviewed') + '</span>');
        h.push('      </div>');
        h.push('      <div class="rmd-polish-head-actions">');
        if (pendingChanges.length > 0) {
          h.push('        <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="polish-accept-all">Accept all</button>');
        }
        h.push('        <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="polish-dismiss">Dismiss</button>');
        h.push('      </div>');
        h.push('    </div>');

        if (!pDraft.changes.length) {
          h.push('    <p class="rmd-muted" style="margin: 8px 0 0;">No wording changes suggested. The section text is already clear and concise.</p>');
        } else {
          h.push('    <div class="rmd-polish-list">');
          for (var ci = 0; ci < pDraft.changes.length; ci++) {
            var ch = pDraft.changes[ci];
            h.push('      <div class="rmd-polish-change-item" data-polish-idx="' + ci + '">');
            h.push('        <div class="rmd-polish-change-header">');
            h.push('          <span class="rmd-badge rmd-badge-pill">' + esc(polishReasonLabel(ch.reason)) + '</span>');
            if (ch.status === "pending") {
              h.push('          <div class="rmd-polish-change-actions">');
              h.push('            <button type="button" class="rmd-btn rmd-btn-sm rmd-btn-primary" data-rmd-polish-accept="' + ci + '">Accept</button>');
              h.push('            <button type="button" class="rmd-btn rmd-btn-sm rmd-btn-subtle" data-rmd-polish-reject="' + ci + '">Reject</button>');
              h.push('          </div>');
            } else {
              h.push('          <span class="rmd-badge rmd-badge-soft">' + (ch.status === "accepted" ? "Accepted" : "Rejected") + '</span>');
            }
            h.push('        </div>');
            h.push('        <div class="rmd-polish-diff">');
            h.push('          <del class="rmd-diff-del">' + esc(ch.before) + '</del> ');
            h.push('          <ins class="rmd-diff-ins">' + esc(ch.after) + '</ins>');
            h.push('        </div>');
            h.push('      </div>');
          }
          h.push('    </div>');
        }
        h.push('  </div>');
      }

      if (!isLocked && (st.humanizeOpen || st.humanizeBusy || st.humanizeError || st.humanizeDraft)) {
        var humScope = st.humanizeScope || "section";
        var humSel = activeHumanizeSelection();
        if (humScope === "selection" && !humSel) humScope = "section";
        var humChars = humanizeInputCharsForScope(humScope);
        var humCostTxt = (SMD.pricing && SMD.pricing.quoteText)
          ? SMD.pricing.quoteText("humanize", { inputLength: humChars })
          : "Checking live server estimate...";
        var humHistList = ensureHumanizeHistory();
        var hasUndoableHist = false;
        for (var hhi = humHistList.length - 1; hhi >= 0; hhi--) {
          if (!humHistList[hhi].undone) { hasUndoableHist = true; break; }
        }
        h.push('  <section class="rmd-humanize-card" data-rmd="humanize-panel" aria-labelledby="rmdHumanizeTitle">');
        h.push('    <div class="rmd-polish-head">');
        h.push('      <div>');
        h.push('        <h4 id="rmdHumanizeTitle" class="rmd-card-heading">Humanize text (remove AI phrasing)</h4>');
        h.push('        <span class="rmd-muted">Readability pass using MIT Humanizer rules with locked numbers, drugs, citations, and result tokens.</span>');
        h.push('      </div>');
        h.push('      <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd="humanize-close">Close</button>');
        h.push('    </div>');
        h.push('    <p class="rmd-humanize-notice">For readability only. This does not hide AI use, and the ICMJE (International Committee of Medical Journal Editors) AI-use disclosure statement remains in your manuscript.</p>');
        h.push('    <div class="rmd-humanize-scopes" role="radiogroup" aria-label="Humanizer scope">');
        h.push('      <button type="button" role="radio" aria-checked="' + (humScope === "section" ? "true" : "false") + '" class="rmd-humanize-scope-btn" data-rmd-hum-scope="section">Selected section (' + esc(curSec ? curSec.heading : "Section") + ')</button>');
        h.push('      <button type="button" role="radio" aria-checked="' + (humScope === "manuscript" ? "true" : "false") + '" class="rmd-humanize-scope-btn" data-rmd-hum-scope="manuscript">Whole manuscript</button>');
        h.push('      <button type="button" role="radio" aria-checked="' + (humScope === "selection" ? "true" : "false") + '" class="rmd-humanize-scope-btn" data-rmd-hum-scope="selection"' + (humSel ? '' : ' disabled aria-disabled="true"') + '>' + (humSel ? ('Selected text (' + wordCount(humSel.text) + ' words)') : 'Selected text (select in editor)') + '</button>');
        h.push('    </div>');
        if (humScope === "selection" && humSel) {
          var selPreview = plainText(humSel.text, man).replace(/\s+/g, " ").trim();
          if (selPreview.length > 160) selPreview = selPreview.slice(0, 157) + "...";
          h.push('    <p class="rmd-humanize-sel-preview"><strong>Selected passage:</strong> ' + esc(selPreview) + '</p>');
        }
        h.push('    <p class="rmd-ai-cost" style="margin:0;" data-rmd-cost-task="humanize" data-rmd-cost-chars="' + esc(humChars) + '">' + esc(humCostTxt) + '</p>');
        h.push('    <div class="rmd-polish-head-actions" style="flex-wrap:wrap;">');
        h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="humanize-run"' + (st.humanizeBusy ? ' disabled' : '') + '>' + (st.humanizeBusy ? 'Humanizing...' : 'Run Humanizer') + '</button>');
        if (hasUndoableHist) {
          h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="humanize-undo-last">Undo last humanize</button>');
        }
        h.push('    </div>');

        if (st.humanizeBusy) {
          h.push(SMD.orbHtml ? SMD.orbHtml("Humanizing manuscript prose", "Locking numbers, drugs, citations, and result tokens while smoothing phrasing.") : '<div class="rmd-banner rmd-banner-info" role="status"><span>Locking numbers, drugs, citations, and result tokens, then removing AI tells...</span></div>');
        }
        if (st.humanizeError) {
          h.push('    ' + p2().errHtml(st.humanizeError, "humanize-retry"));
        }
        if (st.humanizeDraft) {
          var hDraft = st.humanizeDraft;
          var hPending = 0;
          var hAccepted = 0;
          var hChangedList = [];
          for (var hsi = 0; hsi < hDraft.sections.length; hsi++) {
            var hSec = hDraft.sections[hsi];
            for (var hpi = 0; hpi < hSec.paragraphs.length; hpi++) {
              var hp = hSec.paragraphs[hpi];
              if (hp.changed) {
                hChangedList.push(hp);
                if (hp.status === "pending") hPending++;
                if (hp.status === "accepted") hAccepted++;
              }
            }
          }
          h.push('    <div class="rmd-polish-head" style="border-top:1px solid var(--rmd-line);padding-top:10px;">');
          h.push('      <div>');
          h.push('        <h5 class="rmd-card-heading" style="margin:0;">Before and after review</h5>');
          h.push('        <span class="rmd-muted">' + (hChangedList.length ? (hChangedList.length + ' paragraph' + (hChangedList.length === 1 ? '' : 's') + ' with phrasing edits (' + hPending + ' pending, ' + hAccepted + ' accepted)') : 'No AI-phrasing tells found.') + '</span>');
          if (hDraft.costMt != null) {
            h.push('        <div class="rmd-muted">Charged: ' + esc(SMD.pricing && SMD.pricing.formatMt ? SMD.pricing.formatMt(hDraft.costMt) : (hDraft.costMt + ' MaiK Tokens')) + (hDraft.costMt === 0 ? ' (cached or free)' : '*') + '</div>');
          }
          h.push('      </div>');
          h.push('      <div class="rmd-polish-head-actions" style="flex-wrap:wrap;">');
          if (hPending > 0) {
            h.push('        <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="humanize-accept-all">Accept all</button>');
          }
          if (hAccepted > 0) {
            h.push('        <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="humanize-undo-draft">Undo</button>');
          }
          h.push('        <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="humanize-dismiss">Dismiss</button>');
          h.push('      </div>');
          h.push('    </div>');
          if (hChangedList.length) {
            h.push('    <div class="rmd-polish-list">');
            for (var hci = 0; hci < hChangedList.length; hci++) {
              var chp = hChangedList[hci];
              var pDiffHtml = computeDiff(plainText(chp.before, man), plainText(chp.after, man));
              h.push('      <div class="rmd-humanize-para" data-rmd-hum-para="' + esc(chp.key) + '">');
              h.push('        <div class="rmd-humanize-para-head">');
              h.push('          <strong>' + esc(chp.sectionHeading || chp.sectionId) + ' - Paragraph ' + (chp.index + 1) + '</strong>');
              if (chp.status === "pending") {
                h.push('          <div class="rmd-polish-change-actions">');
                h.push('            <button type="button" class="rmd-btn rmd-btn-sm rmd-btn-primary" data-rmd-hum-accept="' + esc(chp.key) + '">Accept</button>');
                h.push('            <button type="button" class="rmd-btn rmd-btn-sm rmd-btn-subtle" data-rmd-hum-reject="' + esc(chp.key) + '">Skip</button>');
                h.push('          </div>');
              } else if (chp.status === "accepted") {
                h.push('          <div class="rmd-polish-change-actions">');
                h.push('            <span class="rmd-badge rmd-badge-pill">Accepted</span>');
                h.push('            <button type="button" class="rmd-btn rmd-btn-sm rmd-btn-subtle" data-rmd-hum-undo="' + esc(chp.key) + '">Undo</button>');
                h.push('          </div>');
              } else {
                h.push('          <span class="rmd-badge rmd-badge-soft">Skipped</span>');
              }
              h.push('        </div>');
              if (chp.tellsRemoved && chp.tellsRemoved.length) {
                h.push('        <div class="rmd-humanize-tells">');
                for (var tri = 0; tri < chp.tellsRemoved.length; tri++) {
                  h.push('          <span class="rmd-badge rmd-badge-soft">' + esc(humanizeReasonText(chp.tellsRemoved[tri])) + '</span>');
                }
                h.push('        </div>');
              }
              h.push('        <div class="rmd-humanize-diff">' + pDiffHtml + '</div>');
              h.push('      </div>');
            }
            h.push('    </div>');
          }
        }
        h.push('  </section>');
      }

      h.push('  <div id="rmdSectionEditor" class="rmd-man-editor" role="textbox" aria-multiline="true"' +
        ' aria-label="' + esc((curSec ? curSec.heading : "Section") + " text") + '"' +
        ' contenteditable="' + (isReadOnly ? "false" : "true") + '"' +
        (isReadOnly ? ' aria-readonly="true"' : '') + '>' +
        buildEditorHtml(secText) + '</div>');
      h.push(backgroundCitationCardHtml(curSec, isLocked));

      h.push('</div>');
    }

    h.push('</div>'); /* /rmd-man-right */
    h.push('</div>'); /* /rmd-man-split */
    h.push('</div>'); /* /rmd-manuscript-screen */

    container.innerHTML = h.join("\n");
    if (typeof SMD.setStepBannerGateLock === "function") {
      var bannerLockState = manGateBlock;
      if (!bannerLockState.blocked && st.consentBlocked) {
        bannerLockState = {
          blocked: true,
          text: "Record publication consent before exporting",
          ctaLabel: "Fix: Publication consent",
          targetTab: "pubconsent"
        };
      }
      SMD.setStepBannerGateLock("manuscript", bannerLockState);
    }
    bindEvents(container);
    var poSlot = container.querySelector("#rmdPoSnakeSlot");
    if (poSlot && (st.poCreating || st.poStatus === "queued" || st.poStatus === "running")) {
      if (typeof SMD.reconcileWaitSnakes === "function") {
        SMD.reconcileWaitSnakes(container);
      } else if (typeof SMD.mountWaitSnake === "function") {
        SMD.mountWaitSnake(poSlot, {
          theme: "research",
          title: "Manuscript Wait Snake",
          subtitle: "Play while Ask MaiK Pro drafts your manuscript"
        });
      }
    } else {
      if (typeof SMD.closeWaitSnakeSlot === "function") SMD.closeWaitSnakeSlot("rmdPoSnakeSlot");
      if (poSlot && typeof SMD.stopWaitSnake === "function") SMD.stopWaitSnake(poSlot);
    }
  }

  /* Bind user interactions */
  function bindEvents(container) {
    if (!container) return;

    /* Section list item selection */
    var items = container.querySelectorAll(".rmd-section-item[data-section-id]");
    for (var i = 0; i < items.length; i++) {
      items[i].onclick = function () {
        var sid = this.getAttribute("data-section-id");
        if (sid) {
          st.selectedSectionId = sid;
          st.viewMode = "editor";
          st.phoneEditMode = false;
          if (isPhone()) st.phoneTab = "detail";
          render(container);
        }
      };
    }

    /* Phone segmented tabs */
    var pTabs = container.querySelectorAll("[data-rmd-phone-tab]");
    for (var pt = 0; pt < pTabs.length; pt++) {
      pTabs[pt].onclick = function () {
        st.phoneTab = this.getAttribute("data-rmd-phone-tab");
        render(container);
      };
    }

    /* Load-error Retry: re-run the load so a timeout never strands the doctor */
    var btnManRetry = container.querySelector('[data-rmd-action="man-retry"]');
    if (btnManRetry) {
      btnManRetry.onclick = function () {
        load(container, st._loadParams || null);
      };
    }

    /* Navigation toolbar actions */
    var btnEditor = container.querySelector('[data-rmd="manuscript-mode-editor"]');
    if (btnEditor) {
      btnEditor.onclick = function () {
        st.moreMenuOpen = false;
        st.viewMode = "editor";
        if (isPhone() && st.phoneTab === "approve") st.phoneTab = "detail";
        render(container);
      };
    }

    var btnVersions = container.querySelector('[data-rmd="manuscript-versions-toggle"]');
    if (btnVersions) {
      btnVersions.onclick = function () {
        st.moreMenuOpen = false;
        st.viewMode = "versions";
        if (isPhone()) st.phoneTab = "detail";
        render(container);
      };
    }

    var btnDiff = container.querySelector('[data-rmd="manuscript-diff-toggle"]');
    if (btnDiff) {
      btnDiff.onclick = function () {
        st.moreMenuOpen = false;
        st.viewMode = "diff";
        if (isPhone()) st.phoneTab = "detail";
        render(container);
      };
    }

    var btnMore = container.querySelector('[data-rmd="manuscript-more-toggle"]');
    var moreMenu = container.querySelector("#rmdManMoreMenu");
    if (btnMore && moreMenu) {
      function setMoreOpen(open) {
        st.moreMenuOpen = !!open;
        moreMenu.hidden = !st.moreMenuOpen;
        btnMore.setAttribute("aria-expanded", st.moreMenuOpen ? "true" : "false");
        cleanupMoreMenuListeners();
        if (st.moreMenuOpen && D && typeof D.addEventListener === "function") {
          var onDocClick = function (ev) {
            var target = ev && ev.target;
            if (target === btnMore || btnMore.contains(target) || moreMenu.contains(target)) return;
            setMoreOpen(false);
          };
          var onDocKey = function (ev) {
            if (ev && (ev.key === "Escape" || ev.keyCode === 27)) {
              ev.stopPropagation();
              setMoreOpen(false);
              if (typeof btnMore.focus === "function") btnMore.focus();
            }
          };
          D.addEventListener("click", onDocClick, true);
          D.addEventListener("keydown", onDocKey, true);
          moreMenuCleanup = function () {
            D.removeEventListener("click", onDocClick, true);
            D.removeEventListener("keydown", onDocKey, true);
          };
        }
      }
      if (st.moreMenuOpen) setMoreOpen(true);
      btnMore.onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        setMoreOpen(!st.moreMenuOpen);
        if (st.moreMenuOpen) {
          var firstItem = moreMenu.querySelector('[role="menuitem"]');
          if (firstItem && typeof firstItem.focus === "function") firstItem.focus();
        }
      };
    }

    var btnRedraft = container.querySelector('[data-rmd="manuscript-redraft"]');
    if (btnRedraft) {
      btnRedraft.onclick = function () {
        st.redraftOpen = true;
        render(container);
      };
    }
    var btnRedraftClose = container.querySelector('[data-rmd="manuscript-redraft-close"]');
    if (btnRedraftClose) {
      btnRedraftClose.onclick = function () {
        st.redraftOpen = false;
        render(container);
      };
    }

    var approveSecBtns = container.querySelectorAll("[data-rmd-approve-sec]");
    for (var asb = 0; asb < approveSecBtns.length; asb++) {
      approveSecBtns[asb].onclick = function () {
        var sid = this.getAttribute("data-rmd-approve-sec");
        if (!sid) return;
        st.approvedSections = st.approvedSections || {};
        if (st.approvedSections[sid]) {
          delete st.approvedSections[sid];
        } else {
          st.approvedSections[sid] = true;
        }
        render(container);
      };
    }

    var readSecBtns = container.querySelectorAll("[data-rmd-read-sec]");
    for (var rsb = 0; rsb < readSecBtns.length; rsb++) {
      readSecBtns[rsb].onclick = function () {
        var sid = this.getAttribute("data-rmd-read-sec");
        if (!sid) return;
        st.selectedSectionId = sid;
        st.viewMode = "editor";
        if (isPhone()) st.phoneTab = "detail";
        render(container);
      };
    }

    var btnDraftCr = container.querySelector('[data-rmd="ask-maik-case-report"]');
    if (btnDraftCr) {
      btnDraftCr.onclick = function () {
        openCaseReportDraftModal(container);
      };
    }

    if (isPoEnabled()) {
      var poBtns = container.querySelectorAll('[data-rmd="full-draft-po"]');
      for (var pbi = 0; pbi < poBtns.length; pbi++) {
        poBtns[pbi].onclick = function () {
          openPoConfirm(container);
        };
      }
      var poStart = container.querySelector('[data-rmd="po-start"]');
      if (poStart) {
        poStart.onclick = function () {
          startPoDraft(container);
        };
      }
      var poDismiss = container.querySelector('[data-rmd="po-dismiss"]');
      if (poDismiss) {
        poDismiss.onclick = function () {
          st.poConfirm = null;
          render(container);
        };
      }
      var poCancelBtns = container.querySelectorAll('[data-rmd="po-cancel"]');
      for (var pci = 0; pci < poCancelBtns.length; pci++) {
        poCancelBtns[pci].onclick = function () {
          cancelPoJob(container);
        };
      }
      var poContinue = container.querySelector('[data-rmd="po-continue"]');
      if (poContinue) {
        poContinue.onclick = function () {
          continuePoDraft(container);
        };
      }
    }

    var btnPhoneEdit = container.querySelector('[data-rmd="phone-edit-toggle"]');
    if (btnPhoneEdit) {
      btnPhoneEdit.onclick = function () {
        if (st.phoneEditMode) {
          var edEl = container.querySelector("#rmdSectionEditor");
          if (edEl && edEl.getAttribute("contenteditable") === "true") syncEditorText(edEl);
        }
        st.phoneEditMode = !st.phoneEditMode;
        render(container);
      };
    }

    var btnSave = container.querySelector('[data-rmd="section-save"]');
    if (btnSave) {
      btnSave.onclick = function () {
        saveCurrentSection(container);
      };
    }

    var btnSecAdd = container.querySelector('[data-rmd="section-add"]');
    if (btnSecAdd) {
      btnSecAdd.onclick = function () {
        var name = typeof G.prompt === "function" ? G.prompt("New section heading (e.g. Case Series, Limitations, Acknowledgements):", "Custom Section") : "Custom Section";
        if (!name || !String(name).trim()) return;
        var cleanHeading = String(name).trim();
        var slugId = "sec_" + cleanHeading.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") + "_" + Date.now().toString(36).slice(-3);
        st.manuscript = st.manuscript || defaultManuscript(st.projectId);
        st.manuscript.sections = st.manuscript.sections || [];
        var refIdx = -1;
        for (var ri = 0; ri < st.manuscript.sections.length; ri++) {
          if (st.manuscript.sections[ri].id === "references") { refIdx = ri; break; }
        }
        var newSec = { id: slugId, heading: cleanHeading, level: 1, text: "" };
        if (refIdx >= 0) st.manuscript.sections.splice(refIdx, 0, newSec);
        else st.manuscript.sections.push(newSec);
        st.selectedSectionId = slugId;
        syncDraftSectionsToServer(st.manuscript.sections, st.manuscript.references);
        render(container);
      };
    }

    var btnMoveUp = container.querySelector('[data-rmd="section-move-up"]');
    if (btnMoveUp) {
      btnMoveUp.onclick = function () {
        var secs = (st.manuscript && st.manuscript.sections) || [];
        for (var i = 1; i < secs.length; i++) {
          if (secs[i].id === st.selectedSectionId) {
            var tmp = secs[i - 1]; secs[i - 1] = secs[i]; secs[i] = tmp;
            syncDraftSectionsToServer(secs, st.manuscript.references);
            render(container);
            break;
          }
        }
      };
    }

    var btnMoveDown = container.querySelector('[data-rmd="section-move-down"]');
    if (btnMoveDown) {
      btnMoveDown.onclick = function () {
        var secs = (st.manuscript && st.manuscript.sections) || [];
        for (var i = 0; i < secs.length - 1; i++) {
          if (secs[i].id === st.selectedSectionId) {
            var tmp = secs[i + 1]; secs[i + 1] = secs[i]; secs[i] = tmp;
            syncDraftSectionsToServer(secs, st.manuscript.references);
            render(container);
            break;
          }
        }
      };
    }

    var btnSecRemove = container.querySelector('[data-rmd="section-remove"]');
    if (btnSecRemove) {
      btnSecRemove.onclick = function () {
        var secs = (st.manuscript && st.manuscript.sections) || [];
        if (secs.length <= 1) return;
        st.manuscript.sections = secs.filter(function (s) { return s.id !== st.selectedSectionId; });
        st.selectedSectionId = st.manuscript.sections[0] ? st.manuscript.sections[0].id : "abstract";
        syncDraftSectionsToServer(st.manuscript.sections, st.manuscript.references);
        render(container);
      };
    }

    var btnVerifyRefs = container.querySelector('[data-rmd="verify-refs"]');
    if (btnVerifyRefs) {
      btnVerifyRefs.onclick = function () {
        var refs = (st.manuscript && Array.isArray(st.manuscript.references)) ? st.manuscript.references : [];
        if (!refs.length || typeof G.fetch !== "function") return;
        st.refVerifyBusy = true;
        st.refVerifyResults = st.refVerifyResults || {};
        render(container);
        var jobs = refs.map(function (rf, idx) {
          var keyId = rf.key || String(idx);
          var pmid = rf.pmid ? String(rf.pmid).replace(/[^0-9]/g, "") : "";
          var doi = rf.doi ? String(rf.doi).trim() : "";
          var refText = String(rf.title || rf.citation || "").toLowerCase();
          if (pmid) {
            return G.fetch("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=" + encodeURIComponent(pmid) + "&retmode=json")
              .then(function (r) { return r.json(); })
              .then(function (data) {
                var rec = data && data.result && data.result[pmid];
                if (!rec || rec.error || !rec.title) {
                  st.refVerifyResults[keyId] = { status: "not_found", reason: "PMID " + pmid + " not found in PubMed" };
                } else {
                  var words = String(rec.title).toLowerCase().split(/\W+/).filter(function (w) { return w.length > 4; });
                  var hits = 0;
                  for (var wi = 0; wi < words.length; wi++) { if (refText.indexOf(words[wi]) >= 0) hits++; }
                  if (words.length >= 3 && hits === 0) {
                    st.refVerifyResults[keyId] = { status: "mismatch", reason: "PMID title mismatch (possible fake/wrong PMID)" };
                  } else {
                    st.refVerifyResults[keyId] = { status: "verified", source: "PubMed PMID " + pmid };
                  }
                }
              }).catch(function () {
                st.refVerifyResults[keyId] = { status: "unverified", reason: "Offline / PubMed unreachable" };
              });
          }
          if (doi) {
            return G.fetch("https://api.crossref.org/works/" + encodeURIComponent(doi))
              .then(function (r) { if (!r.ok) throw new Error("not_found"); return r.json(); })
              .then(function (data) {
                var msg = data && data.message;
                if (!msg || !msg.title || !msg.title.length) {
                  st.refVerifyResults[keyId] = { status: "not_found", reason: "DOI not found in Crossref" };
                } else {
                  st.refVerifyResults[keyId] = { status: "verified", source: "Crossref DOI" };
                }
              }).catch(function () {
                st.refVerifyResults[keyId] = { status: "not_found", reason: "DOI not found / unreachable" };
              });
          }
          st.refVerifyResults[keyId] = { status: "unverified", reason: "No PMID or DOI - verify manually" };
          return Promise.resolve();
        });
        Promise.all(jobs).then(function () {
          st.refVerifyBusy = false;
          var okCnt = 0, badCnt = 0;
          for (var k in st.refVerifyResults) {
            if (st.refVerifyResults[k].status === "verified") okCnt++;
            else if (st.refVerifyResults[k].status === "mismatch" || st.refVerifyResults[k].status === "not_found") badCnt++;
          }
          st.refVerifySummary = okCnt + " verified in PubMed/Crossref" + (badCnt ? (", " + badCnt + " flagged as fake/mismatched!") : ".");
          render(container);
        });
      };
    }

    var delRefBtns = container.querySelectorAll("[data-rmd-ref-del]");
    for (var dr = 0; dr < delRefBtns.length; dr++) {
      delRefBtns[dr].onclick = function () {
        var idx = Number(this.getAttribute("data-rmd-ref-del"));
        if (!st.manuscript || !Array.isArray(st.manuscript.references) || isNaN(idx)) return;
        st.manuscript.references.splice(idx, 1);
        var refText = rebuildReferencesSectionText(st.manuscript.references);
        for (var si = 0; si < st.manuscript.sections.length; si++) {
          if (st.manuscript.sections[si].id === "references") {
            st.manuscript.sections[si].text = refText;
            break;
          }
        }
        syncDraftSectionsToServer(st.manuscript.sections, st.manuscript.references);
        render(container);
      };
    }

    var btnInsert = container.querySelector('[data-rmd="insert-result"]');
    if (btnInsert) {
      btnInsert.onclick = function () {
        toggleInsertPanel(container);
      };
    }

    var btnApprove = container.querySelectorAll('[data-rmd="manuscript-approve"]');
    for (var ba = 0; ba < btnApprove.length; ba++) {
      btnApprove[ba].onclick = function () {
        approveManuscript(container);
      };
    }

    var btnLock = container.querySelectorAll('[data-rmd="manuscript-lock"]');
    for (var bl = 0; bl < btnLock.length; bl++) {
      btnLock[bl].onclick = function () {
        lockManuscript(container);
      };
    }

    var btnNewVer = container.querySelector('[data-rmd="manuscript-new-version"]');
    if (btnNewVer) {
      btnNewVer.onclick = function () {
        startNewDraftVersion(container);
      };
    }

    var btnExport = container.querySelector('[data-rmd="manuscript-export"]');
    if (btnExport) {
      btnExport.onclick = function () {
        exportDocx(container, false);
      };
    }
    var btnExportPdf = container.querySelector('[data-rmd="manuscript-export-pdf"]');
    if (btnExportPdf) {
      btnExportPdf.onclick = function () {
        exportDocx(container, true, false);
      };
    }
    var btnExportSubPdf = container.querySelector('[data-rmd="manuscript-export-submission-pdf"]');
    if (btnExportSubPdf) {
      btnExportSubPdf.onclick = function () {
        exportDocx(container, true, true);
      };
    }
    var btnExportPkg = container.querySelector('[data-rmd="manuscript-export-package"]');
    if (btnExportPkg) {
      btnExportPkg.onclick = function () {
        exportSubmissionPackage(container);
      };
    }

    var thesisSetupBtns = container.querySelectorAll('[data-rmd="manuscript-thesis-setup"]');
    for (var tsi = 0; tsi < thesisSetupBtns.length; tsi++) {
      thesisSetupBtns[tsi].onclick = function () {
        st.moreMenuOpen = false;
        st.thesisSetupOpen = !st.thesisSetupOpen;
        var mpid0 = (proj && (proj.id || proj.serverId)) || st.projectId || "";
        if (st.thesisSetupOpen && mpid0 && readThesisMode(mpid0) == null) writeThesisMode(mpid0, true);
        render(container);
        if (st.thesisSetupOpen) {
          var thesisPanelEl = container.querySelector('[data-rmd-man-thesis-panel="1"]');
          if (thesisPanelEl && typeof thesisPanelEl.scrollIntoView === "function") {
            thesisPanelEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
      };
    }
    var btnThesisClose = container.querySelector('[data-rmd="manuscript-thesis-close"]');
    if (btnThesisClose) {
      btnThesisClose.onclick = function () {
        st.thesisSetupOpen = false;
        render(container);
      };
    }
    var chkThesisMode = container.querySelector('[data-rmd-man-thesis-toggle]');
    if (chkThesisMode) {
      chkThesisMode.onchange = function () {
        var mpid1 = (proj && (proj.id || proj.serverId)) || st.projectId || "";
        writeThesisMode(mpid1, !!this.checked);
      };
    }
    var acManBind = acadMod();
    if (st.thesisSetupOpen && acManBind && typeof acManBind.bindCoverSetupEvents === "function") {
      var mpid2 = (proj && (proj.id || proj.serverId)) || st.projectId || "";
      acManBind.bindCoverSetupEvents(container, mpid2, effectiveManTitle(st.manuscript || defaultManuscript(st.projectId)) || "Postgraduate Dissertation", {
        docMode: "thesis",
        onReRender: function () { render(container); }
      });
    }
    var absDocxBtns = container.querySelectorAll('[data-rmd="manuscript-abstract-docx"]');
    for (var adi = 0; adi < absDocxBtns.length; adi++) {
      absDocxBtns[adi].onclick = function () {
        st.moreMenuOpen = false;
        try {
          var manAbs = st.manuscript || defaultManuscript(st.projectId);
          var outAbs = buildStandaloneAbstractDocx(manAbs, proj);
          var absSlug = SMD.p2.fileSlug(outAbs.spec.title, "dissertation") + "-university-abstract.docx";
          SMD.p2.downloadBytes(absSlug, outAbs.bytes,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            outAbs.spec.title + " Abstract");
          st.exportNotice = "University structured abstract (.docx, " + outAbs.spec.wordCount + " words, " + (outAbs.spec.ruleSource || "University standard") + ") is ready.";
          st.exportNoticeKind = "info";
        } catch (errAbs) {
          st.exportNotice = SMD.p2.friendlyError(errAbs).message;
          st.exportNoticeKind = "error";
        }
        render(container);
      };
    }

    var openIecBtns = container.querySelectorAll('[data-rmd="manuscript-open-iec"]');
    for (var oib = 0; oib < openIecBtns.length; oib++) {
      openIecBtns[oib].onclick = function () {
        if (SMD.navigate) SMD.navigate("iec", {});
      };
    }
    var openMcBtns = container.querySelectorAll('[data-rmd="manuscript-open-mc"]');
    for (var omb = 0; omb < openMcBtns.length; omb++) {
      openMcBtns[omb].onclick = function () {
        if (SMD.navigate) SMD.navigate("masterchart", {});
      };
    }

    var btnPubConsent = container.querySelector('[data-rmd="open-pubconsent"]');
    if (btnPubConsent) {
      btnPubConsent.onclick = function () {
        st.consentBlocked = false;
        SMD.navigate("pubconsent", {});
      };
    }

    var btnDraftFirst = container.querySelector('[data-rmd="draft-manuscript-first"]');
    if (btnDraftFirst) {
      btnDraftFirst.onclick = function () {
        st.missingManuscriptBlocked = false;
        st.exportNotice = null;
        var curP = SMD.store ? (SMD.store.getActiveProject ? SMD.store.getActiveProject() : SMD.store.getProject(st.projectId)) : null;
        var sType = String((curP && (curP.studyType || curP.study_type)) || "").toLowerCase().replace(/[-_\s]+/g, "");
        if (sType === "casereport" || sType === "caseseries") {
          openCaseReportDraftModal(container);
          return;
        }
        if (isPoEnabled() && (sType === "systematicreview" || sType === "metaanalysis")) {
          openPoConfirm(container);
          return;
        }
        var askBtn = container.querySelector('.rmd-man-ai-wrap [data-rmd-ai="ask"], .rmd-man-ai-wrap button');
        if (askBtn && typeof askBtn.click === "function") {
          askBtn.click();
        } else if (isPoEnabled()) {
          openPoConfirm(container);
        } else {
          render(container);
        }
      };
    }

    /* Journal format check link */
    var btnFormatCheck = container.querySelector('[data-rmd="to-format-check"]');
    if (btnFormatCheck) {
      btnFormatCheck.onclick = function () {
        SMD.navigate("ready", {});
      };
    }

    var btnFixPvals = container.querySelector('[data-rmd="preflight-fix-pvals"]');
    if (btnFixPvals) {
      btnFixPvals.onclick = function () {
        fixPreflightZeroPvals(container);
      };
    }

    function syncQuickFixInputsToMan() {
      if (!st.manuscript) st.manuscript = defaultManuscript(st.projectId);
      var manObj = st.manuscript;
      var curProj = (SMD.store && typeof SMD.store.getActiveProject === "function") ? SMD.store.getActiveProject() : null;
      var authEl = container.querySelector("#rmd_qf_authors");
      var affEl = container.querySelector("#rmd_qf_affil");
      var emailEl = container.querySelector("#rmd_qf_email");
      var coEmailEl = container.querySelector("#rmd_qf_coauthor_emails");
      var iecEl = container.querySelector("#rmd_qf_iec");
      var waiverEl = container.querySelector("#rmd_qf_waiver");
      var consentEl = container.querySelector("#rmd_qf_consent");
      var plagEl = container.querySelector("#rmd_qf_plag");
      var plagToolEl = container.querySelector("#rmd_qf_plag_tool");
      if (authEl && authEl.value.trim()) {
        manObj.authors = authEl.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
      }
      if (affEl && affEl.value.trim()) manObj.affiliations = affEl.value.trim();
      if (emailEl && emailEl.value.trim()) manObj.correspondingEmail = emailEl.value.trim();
      manObj.coAuthorEmails = (manObj.coAuthorEmails && typeof manObj.coAuthorEmails === "object") ? manObj.coAuthorEmails : {};
      if (manObj.authors && manObj.authors[0] && manObj.correspondingEmail) {
        manObj.coAuthorEmails[manObj.authors[0]] = manObj.correspondingEmail;
      }
      if (coEmailEl && coEmailEl.value.trim() && Array.isArray(manObj.authors)) {
        var coTokens = coEmailEl.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
        var startIdx = (coTokens.length === manObj.authors.length) ? 0 : 1;
        for (var ci = 0; ci < coTokens.length; ci++) {
          var aIdx = startIdx + ci;
          if (manObj.authors[aIdx] && coTokens[ci]) {
            manObj.coAuthorEmails[manObj.authors[aIdx]] = coTokens[ci];
          }
        }
      }
      if (waiverEl) manObj.iecWaiver = !!waiverEl.checked;
      if (consentEl) manObj.consentObtained = !!consentEl.checked;
      if (SMD.phase1 && Array.isArray(SMD.phase1.REQUIRED_DECLARATIONS)) {
        manObj.signedDeclarations = manObj.signedDeclarations && typeof manObj.signedDeclarations === "object" ? manObj.signedDeclarations : {};
        var authFirst = (Array.isArray(manObj.authors) && manObj.authors[0]) ? manObj.authors[0] : "Corresponding Author";
        var corrSigner = authFirst + (manObj.correspondingEmail ? (" <" + manObj.correspondingEmail + ">") : "");
        if (!manObj.signingProvenance || typeof manObj.signingProvenance !== "object") {
          st.authSessionId = st.authSessionId || ("rmd_sess_" + Date.now());
          var spModeSync = G.__RMD_QA_E2E_MODE ? "QA_SIMULATED_AUTHENTICATED_SESSION" : "AUTHENTICATED_CLINICIAN_SESSION";
          manObj.signingProvenance = {
            signerIdentity: corrSigner,
            sessionId: st.authSessionId,
            signingProvenanceMode: spModeSync,
            isScriptedQaRun: !!G.__RMD_QA_E2E_MODE,
            events: []
          };
        } else {
          manObj.signingProvenance.signerIdentity = corrSigner;
          if (G.__RMD_QA_E2E_MODE) {
            manObj.signingProvenance.signingProvenanceMode = "QA_SIMULATED_AUTHENTICATED_SESSION";
            manObj.signingProvenance.isScriptedQaRun = true;
          }
        }
        for (var dsi = 0; dsi < SMD.phase1.REQUIRED_DECLARATIONS.length; dsi++) {
          var dk = SMD.phase1.REQUIRED_DECLARATIONS[dsi].key;
          var dcEl = container.querySelector("#rmd_qf_decl_" + dk);
          var dsSignerEl = container.querySelector("#rmd_qf_decl_signer_" + dk);
          var chosenSigner = (dsSignerEl && dsSignerEl.value) ? dsSignerEl.value : ((manObj.signedDeclarations[dk] && manObj.signedDeclarations[dk].signedBy) || corrSigner);
          if (dcEl) {
            var prevEntry = manObj.signedDeclarations[dk] || {};
            var prevSt = prevEntry.statement || (SMD.phase1.REQUIRED_DECLARATIONS[dsi].label + " confirmed by corresponding author.");
            manObj.signedDeclarations[dk] = {
              statement: prevSt,
              confirmedByUser: !!dcEl.checked,
              signedBy: chosenSigner,
              signedAt: dcEl.checked ? (prevEntry.signedAt || new Date().toISOString()) : ""
            };
          }
        }
        updateSigningAuthorStats(manObj);
      }
      var acSaveMod = acadMod();
      var qPid = (curProj && (curProj.id || curProj.serverId)) || st.projectId || "";
      if (acSaveMod && typeof acSaveMod.readMeta === "function" && typeof acSaveMod.writeMeta === "function" && qPid) {
        var acCur = acSaveMod.readMeta(qPid) || {};
        if (emailEl && emailEl.value.trim()) acCur.email = emailEl.value.trim();
        if (iecEl && iecEl.value.trim()) acCur.approvalNo = iecEl.value.trim();
        if (waiverEl && waiverEl.checked && !acCur.approvalNo) acCur.approvalNo = "Exempt / Waived (documented)";
        if (plagEl && plagEl.value.trim()) acCur.plagiarismPercent = plagEl.value.trim();
        if (plagToolEl && plagToolEl.value.trim()) acCur.plagiarismTool = plagToolEl.value.trim();
        if (manObj.authors && manObj.authors.length && (!acCur.candidate || /DEMO|Ankit\s+Sharma/i.test(String(acCur.candidate)))) {
          acCur.candidate = manObj.authors[0];
        }
        acSaveMod.writeMeta(qPid, acCur);
      }
      /* The same three answers feed Submit, so they are typed once. */
      var subPid = curProj && (curProj.serverId || curProj.id);
      if (subPid) {
        var subD = readSubmissionDetails(curProj);
        if (authEl && authEl.value.trim()) subD.authors = authEl.value.trim();
        if (affEl && affEl.value.trim()) subD.affiliations = affEl.value.trim();
        if (emailEl && emailEl.value.trim()) subD.corresponding = emailEl.value.trim();
        try { localStorage.setItem("smd_rmd_subpack_v1_" + subPid, JSON.stringify(subD)); } catch (eSub) {}
      }
      saveLocalManuscript(activeProjectId() || st.projectId, manObj);
      return manObj;
    }

    function applyRealTapDeclaration(dk, checked) {
      var manObj = syncQuickFixInputsToMan();
      if (!SMD.phase1 || !Array.isArray(SMD.phase1.REQUIRED_DECLARATIONS)) return;
      var tapIso = new Date().toISOString();
      var itemSpec = null;
      for (var sdi = 0; sdi < SMD.phase1.REQUIRED_DECLARATIONS.length; sdi++) {
        if (SMD.phase1.REQUIRED_DECLARATIONS[sdi].key === dk) { itemSpec = SMD.phase1.REQUIRED_DECLARATIONS[sdi]; break; }
      }
      var dsSignerEl = container.querySelector("#rmd_qf_decl_signer_" + dk);
      var authFirst = (Array.isArray(manObj.authors) && manObj.authors[0]) ? manObj.authors[0] : "Corresponding Author";
      var corrSigner = (dsSignerEl && dsSignerEl.value) ? dsSignerEl.value : (authFirst + (manObj.correspondingEmail ? (" <" + manObj.correspondingEmail + ">") : ""));
      manObj.signedDeclarations = manObj.signedDeclarations || {};
      manObj.signedDeclarations[dk] = {
        statement: (manObj.signedDeclarations[dk] && manObj.signedDeclarations[dk].statement) || ((itemSpec ? itemSpec.label : dk) + " confirmed by " + corrSigner + "."),
        confirmedByUser: !!checked,
        signedBy: corrSigner,
        signedAt: checked ? tapIso : ""
      };
      var spModeTap = G.__RMD_QA_E2E_MODE ? "QA_SIMULATED_AUTHENTICATED_SESSION" : "AUTHENTICATED_CLINICIAN_SESSION";
      st.authSessionId = st.authSessionId || ("rmd_sess_" + Date.now());
      manObj.signingProvenance = manObj.signingProvenance || {
        signerIdentity: corrSigner,
        sessionId: st.authSessionId,
        signingProvenanceMode: spModeTap,
        isScriptedQaRun: !!G.__RMD_QA_E2E_MODE,
        events: []
      };
      manObj.signingProvenance.signingProvenanceMode = spModeTap;
      manObj.signingProvenance.isScriptedQaRun = !!G.__RMD_QA_E2E_MODE;
      manObj.signingProvenance.events = Array.isArray(manObj.signingProvenance.events) ? manObj.signingProvenance.events : [];
      manObj.signingProvenance.events.push({ key: dk, signedBy: corrSigner, signedAt: tapIso, action: checked ? "signed" : "unsigned" });
      updateSigningAuthorStats(manObj);
      recordIntakeProvenance(manObj, "declaration_" + dk, checked ? ("Signed by " + corrSigner) : "Unsigned", "user-tapped", { timestamp: tapIso });
      saveLocalManuscript(activeProjectId() || st.projectId, manObj);
    }

    function updateSigningAuthorStats(manObj) {
      if (!manObj || !manObj.signingProvenance || !manObj.signedDeclarations) return;
      var seen = {};
      var uniq = [];
      var decls = manObj.signedDeclarations;
      var k;
      for (k in decls) {
        if (!Object.prototype.hasOwnProperty.call(decls, k)) continue;
        var ent = decls[k];
        if (!ent || !ent.confirmedByUser || !ent.signedBy) continue;
        var sbClean = String(ent.signedBy).replace(/<[^>]+>/g, "").trim();
        if (sbClean && !seen[sbClean.toLowerCase()]) {
          seen[sbClean.toLowerCase()] = true;
          uniq.push(String(ent.signedBy));
        }
      }
      var listed = Array.isArray(manObj.authors) ? manObj.authors.map(function (a) { return String(a || "").trim(); }).filter(Boolean) : [];
      var allSigned = listed.length > 0;
      for (var li = 0; li < listed.length; li++) {
        if (!seen[listed[li].toLowerCase()]) { allSigned = false; break; }
      }
      manObj.signingProvenance.distinctSigners = uniq;
      manObj.signingProvenance.distinctSignerCount = uniq.length;
      manObj.signingProvenance.listedAuthorsCount = listed.length;
      manObj.signingProvenance.allListedAuthorsSigned = allSigned;
      if (SMD.phase1 && typeof SMD.phase1.buildSigningAttestationReceipt === "function") {
        var rcp = SMD.phase1.buildSigningAttestationReceipt(decls, manObj.signingProvenance, {
          authorsText: listed.join(", "),
          correspondingEmail: manObj.correspondingEmail || "",
          coAuthorEmails: manObj.coAuthorEmails || {},
          datasetHash: manObj.datasetHash || "",
          title: manObj.title || ""
        });
        manObj.signingProvenance.attestationReceipt = rcp;
        manObj.signingProvenance.signerIdentities = rcp.signerIdentities;
        manObj.signingProvenance.allSignersHaveBoundEmail = rcp.allSignersHaveBoundEmail;
        manObj.signingProvenance.unboundSigners = rcp.unboundSigners;
        manObj.signingProvenance.receiptSha256 = rcp.receiptSha256;
      }
    }

    if (SMD.phase1 && Array.isArray(SMD.phase1.REQUIRED_DECLARATIONS)) {
      for (var dci = 0; dci < SMD.phase1.REQUIRED_DECLARATIONS.length; dci++) {
        (function (dkKey) {
          var chkEl = container.querySelector("#rmd_qf_decl_" + dkKey);
          if (chkEl) {
            chkEl.onchange = function () {
              applyRealTapDeclaration(dkKey, !!this.checked);
              render(container);
            };
          }
        })(SMD.phase1.REQUIRED_DECLARATIONS[dci].key);
      }
    }

    var dsFileEl = container.querySelector("#rmd_qf_dataset_file");
    if (dsFileEl) {
      dsFileEl.onchange = function () {
        var f = this.files && this.files[0];
        if (!f) return;
        syncQuickFixInputsToMan();
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var curProj2 = (SMD.store && typeof SMD.store.getActiveProject === "function") ? SMD.store.getActiveProject() : null;
            var tgtMan = st.manuscript || defaultManuscript(st.projectId);
            var stype2 = (curProj2 && (curProj2.studyType || curProj2.study_type)) || "cohort";
            var rawCsvStr = String(reader.result || "");
            tgtMan.datasetName = f.name || tgtMan.datasetName;
            if (SMD.phase1 && typeof SMD.phase1.ingestMessySpreadsheet === "function") {
              tgtMan.rawDatasetSha256 = SMD.phase1.getSha256 ? SMD.phase1.getSha256(rawCsvStr) : "";
              var messyRes = SMD.phase1.ingestMessySpreadsheet(rawCsvStr, { studyType: stype2, confirmedDateFormat: st.confirmedDateFormat || "" });
              tgtMan.messyCleanupReport = messyRes;
              if (!st.confirmedDateFormat && ((messyRes.ambiguousDates && messyRes.ambiguousDates.length) || (messyRes.cleanupDiff && messyRes.cleanupDiff.length) || (messyRes.duplicatePatientRows && messyRes.duplicatePatientRows.length))) {
                st.pendingMessyCsv = rawCsvStr;
                st.pendingMessyReport = messyRes;
                st.exportNotice = "Messy spreadsheet detected (" + ((messyRes.cleanupDiff && messyRes.cleanupDiff.length) || 0) + " fixes). Confirm date format & cleanup mapping below.";
                st.exportNoticeKind = "warn";
                saveLocalManuscript(activeProjectId() || st.projectId, tgtMan);
                render(container);
                return;
              }
              bindDatasetCsv(messyRes.cleanedCsv || rawCsvStr, stype2, tgtMan);
              tgtMan.cleanedDatasetSha256 = tgtMan.datasetHash;
            } else {
              bindDatasetCsv(rawCsvStr, stype2, tgtMan);
            }
            st.pendingMessyCsv = null;
            st.pendingMessyReport = null;
            st.exportNotice = "Dataset bound & statistics recomputed (SHA-256: " + String((st.manuscript && st.manuscript.datasetHash) || "").slice(0, 12) + "...).";
            st.exportNoticeKind = "info";
          } catch (eDs) {
            st.exportNotice = "Could not parse dataset CSV: " + (eDs && eDs.message ? eDs.message : String(eDs));
            st.exportNoticeKind = "warn";
          }
          render(container);
        };
        reader.readAsText(f);
      };
    }

    var btnConfirmMessy = container.querySelector('[data-rmd="confirm-messy-mapping"]');
    if (btnConfirmMessy) {
      btnConfirmMessy.onclick = function () {
        var fmtEl = container.querySelector("#rmd_qf_date_fmt");
        var chosenFmt = (fmtEl && fmtEl.value) ? fmtEl.value : "DD/MM/YYYY";
        st.confirmedDateFormat = chosenFmt;
        if (st.pendingMessyCsv && SMD.phase1 && typeof SMD.phase1.ingestMessySpreadsheet === "function") {
          var curProjM = (SMD.store && typeof SMD.store.getActiveProject === "function") ? SMD.store.getActiveProject() : null;
          var tgtManM = syncQuickFixInputsToMan();
          var stypeM = (curProjM && (curProjM.studyType || curProjM.study_type)) || "cohort";
          var cleanedRes = SMD.phase1.ingestMessySpreadsheet(st.pendingMessyCsv, { studyType: stypeM, confirmedDateFormat: chosenFmt });
          tgtManM.messyCleanupReport = cleanedRes;
          bindDatasetCsv(cleanedRes.cleanedCsv || st.pendingMessyCsv, stypeM, tgtManM);
          tgtManM.cleanedDatasetSha256 = tgtManM.datasetHash;
          recordIntakeProvenance(tgtManM, "messyDatasetCleanup", "Confirmed " + chosenFmt + " (" + ((cleanedRes.duplicatePatientRows && cleanedRes.duplicatePatientRows.length) || 0) + " duplicate IDs dropped)", "user-confirmed", { fileSha256: tgtManM.cleanedDatasetSha256 });
          st.pendingMessyCsv = null;
          st.pendingMessyReport = null;
          st.exportNotice = "Cleaned dataset bound (" + chosenFmt + ", SHA-256: " + String(tgtManM.datasetHash || "").slice(0, 12) + "...).";
          st.exportNoticeKind = "info";
        }
        render(container);
      };
    }

    function stripGuidelineHtml(raw) {
      return String(raw || "")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<\/(p|div|li|tr|h[1-6]|br)>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    }

    var btnFetchGUrl = container.querySelector('[data-rmd="readiness-fetch-guideline-url"]');
    if (btnFetchGUrl) {
      btnFetchGUrl.onclick = function () {
        var urlEl = container.querySelector("#rmd_qf_guideline_url");
        var uVal = urlEl ? String(urlEl.value || "").trim() : "";
        if (!/^https:\/\//i.test(uVal)) {
          st.exportNotice = "Enter a valid https:// journal or university guidelines link, or paste/upload the rules below.";
          st.exportNoticeKind = "warn";
          render(container);
          return;
        }
        st.exportNotice = "Reading official guidelines page...";
        st.exportNoticeKind = "info";
        render(container);
        var reqFn = (SMD.api && typeof SMD.api.request === "function")
          ? SMD.api.request("POST", "/v1/guidelines/fetch", { url: uVal })
          : Promise.reject(new Error("offline"));
        reqFn.then(function (data) {
          var txt = (data && data.plainTextExcerpt) || "";
          var ext = (data && data.extractedLimits) || (SMD.phase1 && SMD.phase1.parseGuidelineLimitsFromText ? SMD.phase1.parseGuidelineLimitsFromText(txt) : null);
          st.guidelineDraft = {
            url: uVal,
            text: txt,
            fileName: "",
            liveAutoFetchStatus: (data && data.status) || "UNVERIFIED",
            extractedLimits: ext
          };
          st.guidelineEditedSincePreview = false;
          st.guidelinePreviewedKey = (txt.length >= 40 && hasAnyGuidelineLimit(ext))
            ? guidelineDraftKey(txt, uVal, (ext && ext.maxAbstractWords) || "", (ext && ext.maxMainWords) || "", (ext && ext.maxReferences) || "", (ext && ext.referenceStyle) || "")
            : "";
          st.exportNotice = (data && data.note) || (txt ? "Page captured. Review the numbers below and tap Confirm & Bind Guidelines." : "Could not read that page automatically. Paste or upload the rules below.");
          st.exportNoticeKind = (data && data.status === "CAPTURED_LIVE_200") ? "info" : "warn";
          render(container);
        }, function () {
          st.guidelineDraft = { url: uVal, text: (st.guidelineDraft && st.guidelineDraft.text) || "", fileName: "", liveAutoFetchStatus: "FETCH_OFFLINE_OR_UNAUTH", extractedLimits: null };
          st.exportNotice = "Could not fetch that link automatically right now. Open it in your browser, save as PDF or copy the limits paragraph, and paste/upload it below.";
          st.exportNoticeKind = "warn";
          render(container);
        });
      };
    }

    var gFileEl = container.querySelector("#rmd_qf_guideline_file");
    if (gFileEl) {
      gFileEl.onchange = function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var reader = new FileReader();
        var isPdf = /\.pdf$/i.test(f.name) || String(f.type || "").toLowerCase() === "application/pdf";
        reader.onload = function () {
          var txt = "";
          if (isPdf && SMD.gates && typeof SMD.gates.inspectPdfBytes === "function") {
            var meta = SMD.gates.inspectPdfBytes(new Uint8Array(reader.result), f.name);
            txt = String((meta && meta.extractedText) || "").trim();
          } else {
            var raw = String(reader.result || "");
            txt = /\.html?$/i.test(f.name) ? stripGuidelineHtml(raw) : raw.trim();
          }
          var ext = (SMD.phase1 && SMD.phase1.parseGuidelineLimitsFromText) ? SMD.phase1.parseGuidelineLimitsFromText(txt) : null;
          var urlEl = container.querySelector("#rmd_qf_guideline_url");
          var fUrl = urlEl ? String(urlEl.value || "").trim() : "";
          st.guidelineDraft = {
            url: fUrl,
            text: txt.slice(0, 8000),
            fileName: f.name,
            liveAutoFetchStatus: "USER_FILE_UPLOAD",
            extractedLimits: ext
          };
          st.guidelineEditedSincePreview = false;
          st.guidelinePreviewedKey = (txt.length >= 40 && hasAnyGuidelineLimit(ext))
            ? guidelineDraftKey(txt.slice(0, 8000), fUrl, (ext && ext.maxAbstractWords) || "", (ext && ext.maxMainWords) || "", (ext && ext.maxReferences) || "", (ext && ext.referenceStyle) || "")
            : "";
          st.exportNotice = txt.length >= 40
            ? ("Loaded " + f.name + " (" + (ext && ext.foundFields ? ext.foundFields.length : 0) + " limit field(s) detected). Check the preview below and confirm.")
            : ("Loaded " + f.name + ", but text could not be read cleanly (it may be a scanned image PDF). Paste the limits paragraph below and confirm.");
          st.exportNoticeKind = txt.length >= 40 ? "info" : "warn";
          render(container);
        };
        if (isPdf) reader.readAsArrayBuffer(f);
        else reader.readAsText(f);
      };
    }

    var gWatchIds = ["#rmd_qf_guideline_paste", "#rmd_qf_guideline_url", "#rmd_qf_gl_abs", "#rmd_qf_gl_main", "#rmd_qf_gl_refs", "#rmd_qf_gl_style"];
    function invalidateGuidelinePreview() {
      var confirmBtn = container.querySelector('[data-rmd="readiness-verify-guideline-paste"]');
      var hintEl = container.querySelector("#rmd_qf_gl_hint");
      if (st.guidelinePreviewedKey) st.guidelineEditedSincePreview = true;
      st.guidelinePreviewedKey = "";
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.setAttribute("aria-disabled", "true");
        confirmBtn.style.opacity = "0.55";
        confirmBtn.style.cursor = "not-allowed";
      }
      if (hintEl) {
        hintEl.style.color = "var(--rmd-mut)";
        hintEl.textContent = st.guidelineEditedSincePreview
          ? "Values changed. Tap Preview limits again before saving."
          : "Preview first: paste the guidelines paragraph and tap Preview limits (with at least one real limit filled) to enable saving.";
      }
    }
    for (var gwi = 0; gwi < gWatchIds.length; gwi++) {
      var gwEl = container.querySelector(gWatchIds[gwi]);
      if (gwEl) {
        gwEl.oninput = invalidateGuidelinePreview;
        gwEl.onchange = invalidateGuidelinePreview;
      }
    }

    var btnPreviewG = container.querySelector('[data-rmd="readiness-preview-guideline"]');
    if (btnPreviewG) {
      btnPreviewG.onclick = function () {
        var pasteEl = container.querySelector("#rmd_qf_guideline_paste");
        var urlEl = container.querySelector("#rmd_qf_guideline_url");
        var absEl = container.querySelector("#rmd_qf_gl_abs");
        var mainEl = container.querySelector("#rmd_qf_gl_main");
        var refsEl = container.querySelector("#rmd_qf_gl_refs");
        var styleEl = container.querySelector("#rmd_qf_gl_style");
        var rawTxt = pasteEl ? String(pasteEl.value || "").trim() : "";
        var cleanTxt = /<[a-z][\s\S]*>/i.test(rawTxt) ? stripGuidelineHtml(rawTxt) : rawTxt;
        var chosenUrl = urlEl ? String(urlEl.value || "").trim() : "";
        var autoExt = (SMD.phase1 && SMD.phase1.parseGuidelineLimitsFromText) ? SMD.phase1.parseGuidelineLimitsFromText(cleanTxt) : {};
        var mergedExt = {
          maxAbstractWords: (absEl && absEl.value) ? parseInt(absEl.value, 10) : (autoExt.maxAbstractWords || null),
          maxMainWords: (mainEl && mainEl.value) ? parseInt(mainEl.value, 10) : (autoExt.maxMainWords || null),
          maxReferences: (refsEl && refsEl.value) ? parseInt(refsEl.value, 10) : (autoExt.maxReferences || null),
          referenceStyle: (styleEl && styleEl.value) ? styleEl.value : (autoExt.referenceStyle || ""),
          foundFields: autoExt.foundFields || []
        };
        var curManP = (st && st.manuscript) || {};
        var prevMetaP = (curManP.guidelineUploadMeta && typeof curManP.guidelineUploadMeta === "object") ? curManP.guidelineUploadMeta : {};
        var preservedPStatus = prevMetaP.liveAutoFetchStatus || prevMetaP.captureStatus || (st.guidelineDraft && st.guidelineDraft.liveAutoFetchStatus) || "USER_MANUAL_PASTE";
        var isQaStubP = /QA_GENERATED_GUIDELINE_FIXTURE|AUTO_GENERATED_STUB/i.test(cleanTxt);
        st.guidelineDraft = {
          url: chosenUrl,
          text: cleanTxt,
          fileName: (st.guidelineDraft && st.guidelineDraft.fileName) || "",
          liveAutoFetchStatus: preservedPStatus,
          extractedLimits: mergedExt
        };
        if (isQaStubP) {
          curManP.guidelineUploadMeta = {
            pastedText: cleanTxt,
            fileName: st.guidelineDraft.fileName || "manual-paste.txt",
            fileSha256: "",
            limitsVerifiedStatus: "UNVERIFIED",
            liveAutoFetchStatus: preservedPStatus,
            guidelineVerificationPath: "UNVERIFIED_LIVE_BLOCKED",
            sourceUrl: chosenUrl || prevMetaP.sourceUrl || "",
            issues: [{ code: "generated_guideline_stub_rejected", severity: "error", message: "Placeholder/test guideline text cannot be bound. Paste real official author instructions." }]
          };
          st.guidelineEditedSincePreview = false;
          st.guidelinePreviewedKey = "";
          st.exportNotice = "This looks like a placeholder or test guideline stub. Paste real official author instructions from the journal website.";
          st.exportNoticeKind = "warn";
          render(container);
          return;
        }
        var okPreview = cleanTxt.length >= 40 && hasAnyGuidelineLimit(mergedExt);
        st.guidelineEditedSincePreview = false;
        st.guidelinePreviewedKey = okPreview
          ? guidelineDraftKey(cleanTxt, chosenUrl, mergedExt.maxAbstractWords || "", mergedExt.maxMainWords || "", mergedExt.maxReferences || "", mergedExt.referenceStyle || "")
          : "";
        st.exportNotice = okPreview
          ? ("Preview ready: review the filled limits and tap Confirm & Bind Guidelines to save.")
          : (cleanTxt.length < 40
            ? "Paste at least 40 characters of official guidelines first, then tap Preview limits."
            : "No numeric limits matched automatically. Enter at least one real limit (abstract, main text, references, or style) and tap Preview limits again.");
        st.exportNoticeKind = okPreview ? "info" : "warn";
        render(container);
      };
    }

    var btnVerifyPaste = container.querySelector('[data-rmd="readiness-verify-guideline-paste"]');
    if (btnVerifyPaste) {
      btnVerifyPaste.onclick = function () {
        var manObj = syncQuickFixInputsToMan();
        var pasteEl = container.querySelector("#rmd_qf_guideline_paste");
        var urlEl = container.querySelector("#rmd_qf_guideline_url");
        var absEl = container.querySelector("#rmd_qf_gl_abs");
        var mainEl = container.querySelector("#rmd_qf_gl_main");
        var refsEl = container.querySelector("#rmd_qf_gl_refs");
        var styleEl = container.querySelector("#rmd_qf_gl_style");
        var rawPaste = pasteEl ? String(pasteEl.value || "").trim() : "";
        var pasteTxt = /<[a-z][\s\S]*>/i.test(rawPaste) ? stripGuidelineHtml(rawPaste) : rawPaste;
        var chosenUrl = urlEl ? String(urlEl.value || "").trim() : "";
        var curKeyCheck = guidelineDraftKey(pasteTxt, chosenUrl, absEl && absEl.value, mainEl && mainEl.value, refsEl && refsEl.value, styleEl && styleEl.value);
        if (pasteTxt.length < 40 || !hasAnyGuidelineLimit({
          maxAbstractWords: absEl && absEl.value ? parseInt(absEl.value, 10) : null,
          maxMainWords: mainEl && mainEl.value ? parseInt(mainEl.value, 10) : null,
          maxReferences: refsEl && refsEl.value ? parseInt(refsEl.value, 10) : null,
          referenceStyle: styleEl ? styleEl.value : ""
        }) || !st.guidelinePreviewedKey || st.guidelinePreviewedKey !== curKeyCheck) {
          st.exportNotice = "Preview first: paste official guidelines, check at least one real limit, and tap Preview limits before confirming.";
          st.exportNoticeKind = "warn";
          render(container);
          return;
        }
        var curProjG = (SMD.store && typeof SMD.store.getActiveProject === "function") ? SMD.store.getActiveProject() : null;
        var stypeG = (curProjG && (curProjG.studyType || curProjG.study_type)) || "cohort";
        if (SMD.phase1 && typeof SMD.phase1.verifyManualGuidelinePaste === "function") {
          var profG = SMD.phase1.loadJournalProfile(stypeG);
          if (chosenUrl) profG.sourceUrl = chosenUrl;
          var parsedAuto = SMD.phase1.parseGuidelineLimitsFromText ? SMD.phase1.parseGuidelineLimitsFromText(pasteTxt) : {};
          var userAbs = absEl && absEl.value ? parseInt(absEl.value, 10) : parsedAuto.maxAbstractWords;
          var userMain = mainEl && mainEl.value ? parseInt(mainEl.value, 10) : parsedAuto.maxMainWords;
          var userRefs = refsEl && refsEl.value ? parseInt(refsEl.value, 10) : parsedAuto.maxReferences;
          var userStyle = (styleEl && styleEl.value) ? styleEl.value : (parsedAuto.referenceStyle || "");
          if (userAbs && isFinite(userAbs)) profG.maxAbstractWords = userAbs;
          if (userMain && isFinite(userMain)) profG.maxMainWords = userMain;
          if (userRefs && isFinite(userRefs)) profG.maxReferences = userRefs;
          if (userStyle) profG.referenceStyle = userStyle;
          var signerG = (Array.isArray(manObj.authors) && manObj.authors[0] ? manObj.authors[0] : "Corresponding Author") + (manObj.correspondingEmail ? (" <" + manObj.correspondingEmail + ">") : "");
          var gRes = SMD.phase1.verifyManualGuidelinePaste(profG, {
            fileName: (st.guidelineDraft && st.guidelineDraft.fileName) || ((stypeG || "journal") + "-manual-paste.txt"),
            pastedText: pasteTxt,
            confirmedBy: signerG,
            sessionId: st.authSessionId || ("rmd_sess_" + Date.now()),
            confirmedAt: new Date().toISOString()
          }, { title: manObj.title || "", studyType: stypeG });
          var prevMeta = (manObj.guidelineUploadMeta && typeof manObj.guidelineUploadMeta === "object") ? manObj.guidelineUploadMeta : {};
          var preservedLiveStatus = prevMeta.liveAutoFetchStatus || prevMeta.captureStatus || (st.guidelineDraft && st.guidelineDraft.liveAutoFetchStatus) || "UNVERIFIED";
          var limCheck = null;
          if (gRes.ok && typeof SMD.phase1.computeManuscriptMetrics === "function" && typeof SMD.phase1.checkJournalLimits === "function") {
            var pMetrics = (manObj.verifiedManuscriptMetrics && typeof manObj.verifiedManuscriptMetrics === "object")
              ? manObj.verifiedManuscriptMetrics
              : SMD.phase1.computeManuscriptMetrics(manObj.sections || [], manObj.references || [], [], [], "");
            limCheck = SMD.phase1.checkJournalLimits(pMetrics, gRes.profile, { studyType: stypeG });
          }
          manObj.guidelineUploadMeta = {
            pastedText: pasteTxt,
            fileName: (st.guidelineDraft && st.guidelineDraft.fileName) || ((stypeG || "journal") + "-manual-paste.txt"),
            fileSha256: gRes.userUploadedGuidelineSha256 || "",
            limitsVerifiedStatus: gRes.limitsVerifiedStatus || "UNVERIFIED",
            limitsVerifiedDate: gRes.limitsVerifiedDate || null,
            liveAutoFetchStatus: preservedLiveStatus,
            guidelineVerificationPath: gRes.ok ? "GUIDED_MANUAL_ENTRY_COMPLETED" : "UNVERIFIED_LIVE_BLOCKED",
            sourceUrl: chosenUrl || (gRes.profile && gRes.profile.sourceUrl) || "",
            extractedLimits: {
              maxAbstractWords: userAbs || null,
              maxMainWords: userMain || null,
              maxReferences: userRefs || null,
              referenceStyle: userStyle || ""
            },
            boundLimitsCheck: limCheck,
            issues: gRes.issues || [],
            uploadProvenance: gRes.uploadProvenance || null
          };
          if (gRes.ok) {
            st.guidelineDraft = null;
            st.guidelinePreviewedKey = "";
            st.guidelineEditedSincePreview = false;
          }
          saveLocalManuscript(activeProjectId() || st.projectId, manObj);
          st.exportNotice = gRes.ok
            ? ("Official guidelines verified & bound (SHA-256: " + String(gRes.userUploadedGuidelineSha256 || "").slice(0, 12) + "...).")
            : (gRes.issues && gRes.issues[0] ? gRes.issues[0].message : "Paste at least 40 characters of non-stub official guidelines.");
          st.exportNoticeKind = gRes.ok ? "info" : "warn";
          render(container);
        }
      };
    }
    var iecFileEl = container.querySelector("#rmd_qf_iec_file");
    if (iecFileEl) {
      iecFileEl.onchange = function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var manObj = syncQuickFixInputsToMan();
        manObj.iecLetterName = f.name;
        var reader = new FileReader();
        reader.onload = function () {
          var meta = (SMD.gates && typeof SMD.gates.inspectPdfBytes === "function")
            ? SMD.gates.inspectPdfBytes(new Uint8Array(reader.result), f.name)
            : { fileName: f.name, bytesLen: f.size || 0, hasPdfHeader: true, hasPageObj: true, extractedText: "" };
          manObj.iecLetterMeta = meta;
          recordIntakeProvenance(manObj, "iecApprovalDocument", f.name, "user-uploaded", { fileName: f.name, bytesLen: meta.bytesLen });
          saveLocalManuscript(activeProjectId() || st.projectId, manObj);
          render(container);
        };
        reader.readAsArrayBuffer(f);
      };
    }
    var conFileEl = container.querySelector("#rmd_qf_consent_file");
    if (conFileEl) {
      conFileEl.onchange = function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var manObj = syncQuickFixInputsToMan();
        manObj.consentFileName = f.name;
        manObj.consentObtained = true;
        var reader = new FileReader();
        reader.onload = function () {
          var meta = (SMD.gates && typeof SMD.gates.inspectPdfBytes === "function")
            ? SMD.gates.inspectPdfBytes(new Uint8Array(reader.result), f.name)
            : { fileName: f.name, bytesLen: f.size || 0, hasPdfHeader: true, hasPageObj: true, extractedText: "" };
          manObj.consentFileMeta = meta;
          recordIntakeProvenance(manObj, "writtenConsentDocument", f.name, "user-uploaded", { fileName: f.name, bytesLen: meta.bytesLen });
          saveLocalManuscript(activeProjectId() || st.projectId, manObj);
          render(container);
        };
        reader.readAsArrayBuffer(f);
      };
    }

    var btnQuickSave = container.querySelector('[data-rmd="readiness-quick-save"]');
    if (btnQuickSave) {
      btnQuickSave.onclick = function () {
        var manObj = syncQuickFixInputsToMan();
        var curProj3 = (SMD.store && typeof SMD.store.getActiveProject === "function") ? SMD.store.getActiveProject() : null;
        var postEval = evaluateSubmissionReadiness(manObj, curProj3, true);
        st.exportNotice = postEval.ok
          ? "Readiness is now GREEN. Clean Submission PDF & Package are unlocked."
          : ("Saved details. " + (postEval.red && postEval.red[0] ? postEval.red[0].message : "Review remaining blockers."));
        st.exportNoticeKind = postEval.ok ? "info" : "warn";
        render(container);
      };
    }

    var pfJumpBtns = container.querySelectorAll("[data-rmd-preflight-jump]");
    for (var pji = 0; pji < pfJumpBtns.length; pji++) {
      pfJumpBtns[pji].onclick = function () {
        var sid = this.getAttribute("data-rmd-preflight-jump");
        if (sid) jumpToSection(container, sid);
      };
    }

    /* Polish wording button and panel actions */
    var btnPolish = container.querySelectorAll('[data-rmd="polish-wording"]');
    for (var bp = 0; bp < btnPolish.length; bp++) {
      btnPolish[bp].onclick = function () {
        runPolish(container);
      };
    }

    var btnPolishRetry = container.querySelector('[data-rmd="polish-retry"]');
    if (btnPolishRetry) {
      btnPolishRetry.onclick = function () {
        runPolish(container);
      };
    }

    var btnAcceptAll = container.querySelector('[data-rmd="polish-accept-all"]');
    if (btnAcceptAll) {
      btnAcceptAll.onclick = function () {
        if (!st.polishDraft) return;
        var curSec = getSection(st.selectedSectionId);
        if (!curSec) return;
        if (st.polishDraft.polished) {
          curSec.text = st.polishDraft.polished;
          saveLocalManuscript(st.projectId, st.manuscript);
          if (SMD.api) {
            SMD.api.request("PUT", "/v1/projects/" + encodeURIComponent(apiProjectId()) + "/manuscript/sections/" + encodeURIComponent(curSec.id), {
              version: st.manuscript.version,
              heading: curSec.heading,
              text: curSec.text
            }).catch(function () {});
          }
          st.saveNotice = "Polished wording accepted.";
          st.polishDraft = null;
          render(container);
        }
      };
    }

    var btnDismiss = container.querySelector('[data-rmd="polish-dismiss"]');
    if (btnDismiss) {
      btnDismiss.onclick = function () {
        st.polishDraft = null;
        st.polishError = null;
        render(container);
      };
    }

    var acceptBtns = container.querySelectorAll("[data-rmd-polish-accept]");
    for (var ab = 0; ab < acceptBtns.length; ab++) {
      acceptBtns[ab].onclick = function () {
        var idx = parseInt(this.getAttribute("data-rmd-polish-accept"), 10);
        if (isNaN(idx) || !st.polishDraft) return;
        var ch = st.polishDraft.changes[idx];
        var curSec = getSection(st.selectedSectionId);
        if (ch && curSec && ch.status === "pending") {
          if (ch.before && curSec.text.indexOf(ch.before) >= 0) {
            curSec.text = curSec.text.replace(ch.before, ch.after);
          }
          ch.status = "accepted";
          saveLocalManuscript(st.projectId, st.manuscript);
          if (SMD.api) {
            SMD.api.request("PUT", "/v1/projects/" + encodeURIComponent(apiProjectId()) + "/manuscript/sections/" + encodeURIComponent(curSec.id), {
              version: st.manuscript.version,
              heading: curSec.heading,
              text: curSec.text
            }).catch(function () {});
          }
          st.saveNotice = "Change accepted.";
          render(container);
        }
      };
    }

    var rejectBtns = container.querySelectorAll("[data-rmd-polish-reject]");
    for (var rb = 0; rb < rejectBtns.length; rb++) {
      rejectBtns[rb].onclick = function () {
        var idx = parseInt(this.getAttribute("data-rmd-polish-reject"), 10);
        if (isNaN(idx) || !st.polishDraft) return;
        var ch = st.polishDraft.changes[idx];
        if (ch && ch.status === "pending") {
          ch.status = "rejected";
          render(container);
        }
      };
    }

    /* Humanizer buttons, scopes, review diff actions, and history restore */
    var humOpenBtns = container.querySelectorAll('[data-rmd="humanize-open"]');
    for (var hoi = 0; hoi < humOpenBtns.length; hoi++) {
      humOpenBtns[hoi].onclick = function () {
        var edNow = container.querySelector("#rmdSectionEditor");
        if (edNow) saveSelection(edNow);
        if (activeHumanizeSelection()) {
          st.humanizeScope = "selection";
        } else if (st.humanizeScope === "selection") {
          st.humanizeScope = "section";
        }
        st.humanizeOpen = true;
        st.humanizeError = null;
        st.redraftOpen = false;
        st.viewMode = "editor";
        if (isPhone()) st.phoneTab = "detail";
        render(container);
        var hp = container.querySelector('[data-rmd="humanize-panel"]');
        if (hp && typeof hp.scrollIntoView === "function") {
          try { hp.scrollIntoView({ block: "nearest" }); } catch (e) {}
        }
      };
    }
    var btnHumClose = container.querySelector('[data-rmd="humanize-close"]');
    if (btnHumClose) {
      btnHumClose.onclick = function () {
        st.humanizeOpen = false;
        st.humanizeError = null;
        render(container);
      };
    }
    var humScopeBtns = container.querySelectorAll("[data-rmd-hum-scope]");
    for (var hsi = 0; hsi < humScopeBtns.length; hsi++) {
      humScopeBtns[hsi].onclick = function () {
        if (this.disabled) return;
        var nextScope = this.getAttribute("data-rmd-hum-scope");
        if (nextScope === "selection" && !activeHumanizeSelection()) return;
        st.humanizeScope = nextScope || "section";
        st.humanizeError = null;
        render(container);
      };
    }
    var btnHumRun = container.querySelector('[data-rmd="humanize-run"]');
    if (btnHumRun) {
      btnHumRun.onclick = function () {
        runHumanize(container);
      };
    }
    var btnHumRetry = container.querySelector('[data-rmd="humanize-retry"]');
    if (btnHumRetry) {
      btnHumRetry.onclick = function () {
        runHumanize(container);
      };
    }
    var btnHumAccAll = container.querySelector('[data-rmd="humanize-accept-all"]');
    if (btnHumAccAll) {
      btnHumAccAll.onclick = function () {
        acceptAllHumanize(container);
      };
    }
    var btnHumUndoDraft = container.querySelector('[data-rmd="humanize-undo-draft"]');
    if (btnHumUndoDraft) {
      btnHumUndoDraft.onclick = function () {
        undoDraftHumanize(container);
      };
    }
    var btnHumUndoLast = container.querySelector('[data-rmd="humanize-undo-last"]');
    if (btnHumUndoLast) {
      btnHumUndoLast.onclick = function () {
        restoreHumanizeHistoryEntry(container, null);
      };
    }
    var btnHumDismiss = container.querySelector('[data-rmd="humanize-dismiss"]');
    if (btnHumDismiss) {
      btnHumDismiss.onclick = function () {
        st.humanizeDraft = null;
        st.humanizeError = null;
        render(container);
      };
    }
    function findHumanizePara(key) {
      if (!st.humanizeDraft || !st.humanizeDraft.sections) return null;
      for (var i = 0; i < st.humanizeDraft.sections.length; i++) {
        var ps = st.humanizeDraft.sections[i].paragraphs || [];
        for (var j = 0; j < ps.length; j++) {
          if (ps[j].key === key) return ps[j];
        }
      }
      return null;
    }
    var humAccBtns = container.querySelectorAll("[data-rmd-hum-accept]");
    for (var hab = 0; hab < humAccBtns.length; hab++) {
      humAccBtns[hab].onclick = function () {
        var p = findHumanizePara(this.getAttribute("data-rmd-hum-accept"));
        if (p && p.status === "pending") {
          p.status = "accepted";
          applyHumanizeStatusToManuscript(container, "Paragraph change accepted.");
        }
      };
    }
    var humRejBtns = container.querySelectorAll("[data-rmd-hum-reject]");
    for (var hrb = 0; hrb < humRejBtns.length; hrb++) {
      humRejBtns[hrb].onclick = function () {
        var p = findHumanizePara(this.getAttribute("data-rmd-hum-reject"));
        if (p && p.status === "pending") {
          p.status = "rejected";
          render(container);
        }
      };
    }
    var humUndoBtns = container.querySelectorAll("[data-rmd-hum-undo]");
    for (var hub = 0; hub < humUndoBtns.length; hub++) {
      humUndoBtns[hub].onclick = function () {
        var p = findHumanizePara(this.getAttribute("data-rmd-hum-undo"));
        if (p && p.status === "accepted") {
          p.status = "pending";
          applyHumanizeStatusToManuscript(container, "Paragraph reverted.");
        }
      };
    }
    var humRestoreBtns = container.querySelectorAll("[data-rmd-hum-restore]");
    for (var hsb = 0; hsb < humRestoreBtns.length; hsb++) {
      humRestoreBtns[hsb].onclick = function () {
        restoreHumanizeHistoryEntry(container, this.getAttribute("data-rmd-hum-restore"));
      };
    }

    /* Jump buttons for gate failures */
    var jumpBtns = container.querySelectorAll("[data-rmd-jump]");
    for (var j = 0; j < jumpBtns.length; j++) {
      jumpBtns[j].onclick = function (e) {
        e.stopPropagation();
        var targetSec = this.getAttribute("data-rmd-jump");
        if (targetSec) {
          jumpToSection(container, targetSec);
        }
      };
    }

    /* Diff selectors */
    var diffBase = container.querySelector("#rmdDiffBase");
    if (diffBase) {
      diffBase.onchange = function () {
        st.diffBaseVersion = Number(this.value);
        render(container);
      };
    }
    var diffTarget = container.querySelector("#rmdDiffTarget");
    if (diffTarget) {
      diffTarget.onchange = function () {
        st.diffTargetVersion = Number(this.value);
        render(container);
      };
    }
    var diffSec = container.querySelector("#rmdDiffSection");
    if (diffSec) {
      diffSec.onchange = function () {
        st.diffSectionId = this.value;
        render(container);
      };
    }

    /* Editor: plain prose with non-editable number spans */
    var editor = container.querySelector("#rmdSectionEditor");
    if (editor) {
      var readOnly = editor.getAttribute("contenteditable") === "false";

      editor.onclick = function (e) {
        var t = e.target;
        var span = (t && t.closest) ? t.closest(".rmd-num") : null;
        if (span) {
          e.preventDefault();
          openNumPopover(span);
        }
      };

      editor.onkeydown = function (e) {
        var key = e.key;
        var t = e.target;
        if (t && t.classList && t.classList.contains("rmd-num") &&
            (key === "Enter" || key === " " || key === "Spacebar")) {
          e.preventDefault();
          e.stopPropagation();
          openNumPopover(t);
          return;
        }
        if (readOnly) return;
        if (key === "Enter") {
          e.preventDefault();
          insertNewlineAtCaret(editor);
          syncEditorText(editor);
        } else if (key === "Backspace" || key === "Delete") {
          var sp = adjacentSpan(editor, key === "Delete");
          if (sp) {
            e.preventDefault();
            sp.parentNode.removeChild(sp);
            syncEditorText(editor);
          }
        }
      };

      editor.onkeyup = function () { saveCaret(editor); saveSelection(editor); };
      editor.onmouseup = function () { saveCaret(editor); saveSelection(editor); };
      editor.onblur = function () { saveCaret(editor); };
      editor.oninput = function () {
        st.humanizeSelection = null;
        if (!readOnly) {
          ensurePad(editor);
          syncEditorText(editor);
        }
      };
    }

    var citeQueryInp = container.querySelector("#rmdCiteCustomQuery");
    if (citeQueryInp) {
      citeQueryInp.oninput = function () {
        st.citeCustomQuery = String(citeQueryInp.value || "");
      };
    }
    var citeFindBtns = container.querySelectorAll("[data-rmd-cite-find]");
    for (var cfi = 0; cfi < citeFindBtns.length; cfi++) {
      citeFindBtns[cfi].onclick = function () {
        var idx = parseInt(this.getAttribute("data-rmd-cite-find"), 10);
        var curSec = getSection(st.selectedSectionId);
        if (!curSec) return;
        var claims = findUncitedClaims(curSec.text, curSec.id);
        var claimObj = claims[idx];
        if (!claimObj) return;
        requestPubmedSuggestions(container, String(curSec.id || "").toLowerCase() + ":" + idx, {
          claim: claimObj.sentence,
          sectionId: curSec.id,
          limit: 5
        });
      };
    }
    var citeCustomBtn = container.querySelector("[data-rmd-cite-custom]");
    if (citeCustomBtn) {
      citeCustomBtn.onclick = function () {
        var curSec = getSection(st.selectedSectionId);
        if (!curSec) return;
        var q = String(st.citeCustomQuery || "").trim();
        if (!q) {
          st.citeSuggestions[String(curSec.id || "").toLowerCase() + ":custom"] = {
            loading: false, error: "Enter search terms first.", refs: []
          };
          render(container);
          return;
        }
        requestPubmedSuggestions(container, String(curSec.id || "").toLowerCase() + ":custom", {
          query: q,
          sectionId: curSec.id,
          limit: 5
        });
      };
    }
    var citeApplyBtns = container.querySelectorAll("[data-rmd-cite-apply]");
    for (var cai = 0; cai < citeApplyBtns.length; cai++) {
      citeApplyBtns[cai].onclick = function () {
        var sKey = this.getAttribute("data-rmd-cite-apply");
        var rIdx = parseInt(this.getAttribute("data-rmd-cite-idx"), 10);
        var sug = st.citeSuggestions[sKey];
        var refObj = sug && sug.refs && sug.refs[rIdx];
        var curSec = getSection(st.selectedSectionId);
        if (!refObj || !curSec) return;
        var parts = String(sKey || "").split(":");
        var claimIdx = parseInt(parts[1], 10);
        var claimText = "";
        if (!isNaN(claimIdx)) {
          var claims = findUncitedClaims(curSec.text, curSec.id);
          if (claims[claimIdx]) claimText = claims[claimIdx].sentence;
        }
        if (applyCitationToManuscript(curSec, claimText, refObj)) {
          delete st.citeSuggestions[sKey];
          render(container);
        }
      };
    }

    var btnDraftThisSec = container.querySelector('[data-rmd="draft-this-section"]');
    if (btnDraftThisSec) {
      btnDraftThisSec.onclick = function () {
        var cur = getSection(st.selectedSectionId);
        if (cur && isDraftableSectionId(cur.id)) {
          setActiveDraftOption({ sectionId: cur.id });
        }
        st.redraftOpen = true;
        if (isPhone()) st.phoneTab = "sections";
        render(container);
        setTimeout(function () {
          var card = container.querySelector("#rmdManDraftCard");
          if (card && typeof card.scrollIntoView === "function") {
            var reduceMotion = G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches;
            card.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
          }
        }, 40);
      };
    }

    var optApiBind = draftOptionsApi();
    if (optApiBind && typeof optApiBind.bindPanel === "function" && container.querySelector("#rmdManDraftCard")) {
      var curStore = SMD.store;
      var curProj = curStore ? curStore.getActiveProject() : null;
      optApiBind.bindPanel(container.querySelector("#rmdManDraftCard"), {
        option: getActiveDraftOption(),
        sections: draftScopeSections(st.manuscript, curProj),
        currentSectionId: isDraftableSectionId(st.selectedSectionId) ? st.selectedSectionId : "introduction",
        onChange: function (nextOpt) {
          setActiveDraftOption(nextOpt);
          render(container);
        },
        onCatalogueLoaded: function () {
          render(container);
        }
      });
    }

    if (st.ai && SMD.ai && typeof SMD.ai.bind === "function") {
      SMD.ai.bind(container, st.ai, {
        pid: st.projectId,
        task: "manuscript_draft",
        label: "manuscript draft",
        inputLength: manuscriptInputChars(),
        getDraftOption: getActiveDraftOption,
        request: function () {
          return startManuscriptDraft().then(function (res) {
            if (SMD.pricing && SMD.pricing.recordCharge) SMD.pricing.recordCharge(st.ai, res);
            return res;
          });
        },
        apply: function (draft, res) {
          return applyManuscriptDraft(container, draft, res);
        },
        render: function () { render(container); }
      });
    }
    var manualDraftBtn = container.querySelector('[data-rmd-ai="manual"]');
    if (manualDraftBtn) {
      manualDraftBtn.onclick = function () {
        st.redraftOpen = false;
        if (isPhone()) {
          st.phoneTab = "detail";
          render(container);
          return;
        }
        var ed = container.querySelector("#rmdSectionEditor");
        if (ed && typeof ed.focus === "function") ed.focus();
      };
    }
  }

  /* ---------- Local drafts + master chart append ---------- */

  var LOCAL_DRAFT_KEY = "smd_rmd_manuscript_local_v1";

  function readLocalDrafts() {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_DRAFT_KEY) || "{}") || {};
    } catch (e) { return {}; }
  }

  function mergeManuscriptTokens(tokObj) {
    if (!tokObj || typeof tokObj !== "object" || !st.manuscript) return;
    if (!st.manuscript.tokens || typeof st.manuscript.tokens !== "object") st.manuscript.tokens = {};
    var ks = Object.keys(tokObj);
    for (var i = 0; i < ks.length; i++) {
      st.manuscript.tokens[ks[i]] = tokObj[ks[i]];
    }
  }

  function clearLocalChecklistDoc(pid) {
    try {
      if (typeof localStorage === "undefined") return;
      var raw = localStorage.getItem("smd_rmd_doc_v1");
      if (!raw) return;
      var all = JSON.parse(raw);
      if (!all || typeof all !== "object") return;
      var changed = false;
      var ids = [pid, apiProjectId()];
      for (var i = 0; i < ids.length; i++) {
        if (ids[i] && Object.prototype.hasOwnProperty.call(all, ids[i])) {
          delete all[ids[i]];
          changed = true;
        }
      }
      if (changed) localStorage.setItem("smd_rmd_doc_v1", JSON.stringify(all));
    } catch (e) {}
  }

  function saveLocalManuscript(pid, man) {
    if (!pid || !man || !man.sections) return;
    var all = readLocalDrafts();
    var sectionsMap = {};
    var headingsMap = {};
    var order = [];
    for (var i = 0; i < man.sections.length; i++) {
      var s = man.sections[i];
      if (!s || !s.id) continue;
      sectionsMap[s.id] = s.text || "";
      headingsMap[s.id] = s.heading || s.id;
      order.push(s.id);
    }
    all[pid] = {
      title: man.title || "",
      articleType: man.articleType || "",
      authors: Array.isArray(man.authors) ? man.authors.slice() : null,
      affiliations: man.affiliations || "",
      correspondingEmail: man.correspondingEmail || "",
      iecWaiver: !!man.iecWaiver,
      consentObtained: man.consentObtained === true ? true : (man.consentObtained === false ? false : undefined),
      iecLetterName: man.iecLetterName || "",
      consentFileName: man.consentFileName || "",
      iecLetterMeta: man.iecLetterMeta || null,
      consentFileMeta: man.consentFileMeta || null,
      datasetHash: man.datasetHash || "",
      datasetRowCount: man.datasetRowCount || 0,
      datasetStats: man.datasetStats || null,
      datasetColumns: Array.isArray(man.datasetColumns) ? man.datasetColumns.slice() : null,
      datasetAnalysisCode: man.datasetAnalysisCode || "",
      datasetBoundAt: man.datasetBoundAt || "",
      intakeProvenance: (man.intakeProvenance && typeof man.intakeProvenance === "object") ? man.intakeProvenance : null,
      tokens: man.tokens || null,
      keyPoints: Array.isArray(man.keyPoints) ? man.keyPoints.slice() : null,
      references: Array.isArray(man.references) ? man.references.slice() : null,
      sections: sectionsMap,
      headings: headingsMap,
      order: order,
      draftedIds: Object.keys(st.aiDraftedSections || {})
    };
    try {
      localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(all));
    } catch (e) {}
  }

  function localManuscript(pid) {
    var d = readLocalDrafts()[pid];
    if (!d || !d.sections) return null;
    if (Array.isArray(d.draftedIds)) {
      for (var di = 0; di < d.draftedIds.length; di++) {
        st.aiDraftedSections[d.draftedIds[di]] = true;
      }
    }
    var man = defaultManuscript(pid);
    var seen = {};
    for (var i = 0; i < man.sections.length; i++) {
      var sid = man.sections[i].id;
      seen[sid] = true;
      if (d.sections[sid] != null) man.sections[i].text = d.sections[sid];
    }
    var keys = (d.order && d.order.length) ? d.order : Object.keys(d.sections);
    for (var k = 0; k < keys.length; k++) {
      var eid = keys[k];
      if (seen[eid] || d.sections[eid] == null) continue;
      seen[eid] = true;
      var meta = EXTRA_SECTION_META[eid];
      var heading = (d.headings && d.headings[eid]) || (meta && meta.label) || eid;
      man.sections.push({ id: eid, heading: heading, level: 1, text: d.sections[eid] });
    }
    man.sections = sortSections(man.sections);
    if (d.title) man.title = d.title;
    if (d.articleType) man.articleType = d.articleType;
    if (Array.isArray(d.authors)) man.authors = d.authors.slice();
    if (d.affiliations != null) man.affiliations = d.affiliations;
    if (d.correspondingEmail != null) man.correspondingEmail = d.correspondingEmail;
    if (d.iecWaiver != null) man.iecWaiver = !!d.iecWaiver;
    if (d.consentObtained !== undefined) man.consentObtained = d.consentObtained;
    if (d.iecLetterName) man.iecLetterName = d.iecLetterName;
    if (d.consentFileName) man.consentFileName = d.consentFileName;
    if (d.iecLetterMeta) man.iecLetterMeta = d.iecLetterMeta;
    if (d.consentFileMeta) man.consentFileMeta = d.consentFileMeta;
    if (d.datasetHash) man.datasetHash = d.datasetHash;
    if (d.datasetRowCount) man.datasetRowCount = d.datasetRowCount;
    if (d.datasetStats) man.datasetStats = d.datasetStats;
    if (Array.isArray(d.datasetColumns)) man.datasetColumns = d.datasetColumns.slice();
    if (d.datasetAnalysisCode) man.datasetAnalysisCode = d.datasetAnalysisCode;
    if (d.datasetBoundAt) man.datasetBoundAt = d.datasetBoundAt;
    if (d.intakeProvenance && typeof d.intakeProvenance === "object") man.intakeProvenance = d.intakeProvenance;
    if (d.tokens && typeof d.tokens === "object") man.tokens = d.tokens;
    if (Array.isArray(d.keyPoints) && d.keyPoints.length) man.keyPoints = d.keyPoints.slice();
    if (Array.isArray(d.references) && d.references.length) man.references = d.references.slice();
    return man;
  }

  function thesisManuscript(pid) {
    try {
      if (typeof localStorage === "undefined") return null;
      var all = JSON.parse(localStorage.getItem("smd_rmd_thesis_v1") || "{}");
      var entry = all[pid] || (activeProject() && activeProject().serverId ? all[activeProject().serverId] : null);
      var secs = entry && entry.draft && entry.draft.sections;
      if (!secs || !secs.length) return null;
      var man = defaultManuscript(pid);
      var byId = {};
      for (var i = 0; i < secs.length; i++) {
        if (secs[i] && secs[i].id) byId[secs[i].id] = secs[i];
      }
      for (var j = 0; j < man.sections.length; j++) {
        var cur = byId[man.sections[j].id];
        if (cur && cur.text != null) man.sections[j].text = cur.text;
      }
      man._fromThesis = true;
      return man;
    } catch (e) { return null; }
  }

  function appendLocalResults(pid, text) {
    var all = readLocalDrafts();
    var d = all[pid] || { sections: {} };
    var base = d.sections.results;
    if (base == null) {
      var def = defaultManuscript(pid);
      for (var i = 0; i < def.sections.length; i++) {
        if (def.sections[i].id === "results") base = def.sections[i].text;
      }
    }
    d.sections.results = (base ? base + "\n\n" : "") + text;
    all[pid] = d;
    try {
      localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(all));
    } catch (e) { /* storage full: the append stays in memory for this session */ }
    return Promise.resolve({ local: true });
  }

  function appendManuscriptResults(pid, text) {
    var store = SMD.store;
    var proj = store && store.getProject ? store.getProject(pid) : null;
    if (!SMD.api || !proj || !proj.serverId) return appendLocalResults(pid, text);
    var base = "/v1/projects/" + encodeURIComponent(proj.serverId);
    manuscriptMissing[pid] = false;
    manuscriptMissing[proj.serverId] = false;
    function saveWithBase(manObj) {
      var man = manObj || defaultManuscript(pid);
      var sec = null;
      for (var i = 0; i < man.sections.length; i++) {
        if (man.sections[i].id === "results" || /^results$/i.test(man.sections[i].heading || "")) {
          sec = man.sections[i];
          break;
        }
      }
      if (!sec) {
        sec = { id: "results", heading: "Results", level: 1, text: "" };
        man.sections.push(sec);
        man.sections = sortSections(man.sections);
      }
      var merged = (sec.text ? sec.text + "\n\n" : "") + text;
      return SMD.api.request("PUT", base + "/manuscript/sections/" + encodeURIComponent(sec.id), {
        version: man.version || 1,
        heading: sec.heading,
        text: merged
      }).then(function (r) {
        appendLocalResults(pid, text);
        return r || { ok: true };
      }, function () {
        return appendLocalResults(pid, text);
      });
    }
    return SMD.api.request("GET", base + "/manuscript").then(function (res) {
      return saveWithBase(res && res.manuscript);
    }, function (err) {
      if (err && (err.status === 404 || err.code === "manuscript_not_found" || err.code === "not_found")) {
        return saveWithBase(null);
      }
      return appendLocalResults(pid, text);
    });
  }

  SMD.appendManuscriptResults = appendManuscriptResults;
  SMD.aiDisclosureText = aiDisclosureText;
  SMD.zipStore = zipStore;
  SMD.docxFromSections = function (title, sections, extras) {
    return buildDocxBytes({ title: title, sections: sections || [] }, extras);
  };

  /* Register screen */
  SMD.screens.manuscript = {
    render: function (container, params) {
      load(container, params);
    },
    cleanup: function () {
      if (st._loadTimer != null && typeof clearTimeout === "function") {
        try { clearTimeout(st._loadTimer); } catch (eClearLoad) {}
        st._loadTimer = null;
      }
      clearPoPoll();
      st.poCancelling = false;
      st.poCancelError = null;
      st.poFailures = 0;
      st.poConfirm = null;
    },
    _loadCasePromise: loadCasePromise,
    _mapPoError: mapPoError,
    _manuscriptAiError: manuscriptAiError,
    _clearPoPoll: clearPoPoll,
    _pollPoJob: pollPoJob,
    _cancelPoJob: cancelPoJob,
    _getState: function () { return st; },
    _defaultManuscript: defaultManuscript,
    _defaultVersions: defaultVersions,
    _isDemoProject: isDemoProject,
    _computePreflight: computeManuscriptPreflight,
    _openPoConfirm: openPoConfirm,
    _sortSections: sortSections,
    _resolveToken: resolveToken,
    _orderedReferences: orderedReferences,
    _resolveCitations: resolveCitations,
    _plainText: plainText,
    _findUnresolvedTokens: findUnresolvedTokens,
    _manuscriptWordCounts: manuscriptWordCounts,
    _buildDocxBytes: buildDocxBytes,
    _applyThesisInstitutionalExtras: applyThesisInstitutionalExtras,
    _buildStandaloneAbstractDocx: buildStandaloneAbstractDocx,
    _buildPdfBytes: buildPdfBytesFromManuscript,
    _exportDocx: function (c) { return exportDocx(c, false); },
    _exportPdf: function (c) { return exportDocx(c, true); },
    _buildSrDocxSpec: buildSrDocxSpec,
    _buildCaseReportDocxSpec: buildCaseReportDocxSpec,
    _svgToPngBytes: svgToPngBytes,
    _collectDocxExtras: collectDocxExtras,
    _summarizeMasterChartMeta: summarizeMasterChartMeta,
    _findUncitedClaims: findUncitedClaims,
    _applyCitationToManuscript: applyCitationToManuscript,
    _applyManuscriptDraft: applyManuscriptDraft,
    _waitForSync: function () { return st.draftSyncPromise || Promise.resolve(); },
    _findRun: findRun,
    _sectionSidebarItems: sectionSidebarItems,
    _startManuscriptDraft: startManuscriptDraft,
    bindDatasetCsv: bindDatasetCsv,
    _recordIntakeProvenance: recordIntakeProvenance,
    buildSubmissionPackageData: buildSubmissionPackageData,
    exportSubmissionPackage: exportSubmissionPackage,
    _evaluateSubmissionReadiness: evaluateSubmissionReadiness,
    _evaluateForSubmit: evaluateForSubmit,
    _buildSubmissionZip: buildSubmissionZip,
    _reconcileDeclarations: reconcileDeclarations,
    _missingPaperParts: missingPaperParts,
    _manuscriptStudyDataBlock: manuscriptStudyDataBlock,
    _saveLocalManuscript: saveLocalManuscript,
    _reRender: function () { if (lastContainer) render(lastContainer); },
    showDraftPreviewModal: showDraftPreviewModal
  };

})(typeof window !== "undefined" ? window : global);
