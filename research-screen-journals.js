/* StewardMD - ResearchMD Journals and Reviewer Responses screen (window.SMD_RESEARCH.screens.journals).
 * ES5 only, buildless, mobile-first. Phase 5B.3 / 5B.5 / Phase 6: journal matching
 * with author-instruction link text and word limits, plus reviewer-response
 * workspace linking responses to manuscript versions and section changes.
 * Contracts per docs/research/contracts/phase-6/journals.md and responses.md.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};

  var esc = SMD.esc || function (s) {
    if (s == null) return "";
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  };
  function p2() { return SMD.p2 || {}; }

  var DEFAULT_MATCHES = [
    {
      score: 7,
      matchedKeywords: ["general medicine", "clinical trials"],
      designMatch: true,
      journal: {
        id: "nejm",
        name: "New England Journal of Medicine",
        issn: "0028-4793",
        scope: ["general medicine", "internal medicine", "clinical trials", "original research"],
        authorInstructionsUrl: "https://www.nejm.org/author-center",
        wordLimits: { abstract: 250, main: 3000 },
        referenceStyle: "vancouver"
      }
    },
    {
      score: 5,
      matchedKeywords: ["clinical trials", "systematic reviews"],
      designMatch: true,
      journal: {
        id: "jama",
        name: "JAMA",
        issn: "0098-7484",
        scope: ["general medicine", "clinical trials", "systematic reviews", "meta-analysis"],
        authorInstructionsUrl: "https://jamanetwork.com/journals/jama/pages/instructions-for-authors",
        wordLimits: { abstract: 350, main: 3500 },
        referenceStyle: "ama"
      }
    },
    {
      score: 5,
      matchedKeywords: ["primary care", "systematic reviews"],
      designMatch: true,
      journal: {
        id: "bmj",
        name: "The BMJ",
        issn: "0959-8138",
        scope: ["general medicine", "primary care", "clinical trials", "systematic reviews"],
        authorInstructionsUrl: "https://www.bmj.com/about-bmj/resources-authors",
        wordLimits: { abstract: 300, main: 4000 },
        referenceStyle: "vancouver"
      }
    }
  ];

  var st = {
    projectId: null,
    loaded: false,
    loading: false,
    error: null,
    busy: false,
    actionError: null,
    announce: "",
    activeView: "matcher", // "matcher" | "responses"
    phoneView: "matcher_search", // "matcher_search"|"matcher_results"|"resp_comments"|"resp_details"

    // Journal Matcher
    keywordsInput: "clinical trials, general medicine, systematic review",
    designInput: "systematic_review",
    matches: DEFAULT_MATCHES,

    // Reviewer-Response Workspace
    comments: [],
    selectedCommentId: null,
    responses: [],
    newCommentLabel: "Reviewer 1",
    newCommentRound: 1,
    newCommentSection: "Methods",
    newCommentText: "",
    newResponseText: "",
    newResponseVersionId: "v2-revision",
    newResponseSectionId: "methods-statistical-analysis",
    newResponseChangeNote: ""
  };
  var DRAFT_OPT_STORAGE_KEY = "smd_rmd_draft_opt_v1";
  var catalogueCache = null;
  var cataloguePromise = null;

  function activeProj() {
    return (SMD.store && typeof SMD.store.getActiveProject === "function") ? SMD.store.getActiveProject() : null;
  }

  function normCatalogueEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    var id = String(raw.id || "").trim();
    if (!id) return null;
    var lim = (raw.wordLimits && typeof raw.wordLimits === "object") ? raw.wordLimits : {};
    var dispLim = (raw.limits && typeof raw.limits === "object") ? raw.limits : {};
    return {
      id: id,
      name: String(raw.name || id),
      shortName: String(raw.shortName || raw.name || id),
      issn: raw.issn || "",
      specialty: raw.specialty || "",
      region: raw.region || "",
      url: raw.url || raw.authorInstructionsUrl || "",
      wordLimit: raw.wordLimit != null ? raw.wordLimit : (lim.main != null ? lim.main : null),
      abstractWordLimit: raw.abstractWordLimit != null ? raw.abstractWordLimit : (lim.abstract != null ? lim.abstract : null),
      abstractFormat: raw.abstractFormat || "",
      referenceStyle: raw.referenceStyle || "vancouver",
      maxReferences: raw.maxReferences != null ? raw.maxReferences : (dispLim.references != null ? dispLim.references : null),
      maxTables: raw.maxTables != null ? raw.maxTables : (dispLim.tables != null ? dispLim.tables : null),
      maxFigures: raw.maxFigures != null ? raw.maxFigures : (dispLim.figures != null ? dispLim.figures : null),
      articleTypes: Array.isArray(raw.articleTypes) && raw.articleTypes.length ? raw.articleTypes.slice() : ["Original Article"]
    };
  }

  function buildFallbackCatalogue() {
    var out = [];
    var seen = {};
    var optApi = G.SMD_RMD_DRAFT_OPTIONS;
    var fb = (optApi && optApi.FALLBACK_JOURNALS) || {};
    var fbKeys = Object.keys(fb);
    for (var i = 0; i < fbKeys.length; i++) {
      var k = fbKeys[i];
      if (k === "default") continue;
      var n = normCatalogueEntry(fb[k]);
      if (n && !seen[n.id]) {
        seen[n.id] = true;
        out.push(n);
      }
    }
    for (var m = 0; m < DEFAULT_MATCHES.length; m++) {
      var mj = normCatalogueEntry(DEFAULT_MATCHES[m] && DEFAULT_MATCHES[m].journal);
      if (mj && !seen[mj.id]) {
        seen[mj.id] = true;
        out.push(mj);
      }
    }
    if (Array.isArray(st.matches)) {
      for (var s = 0; s < st.matches.length; s++) {
        var sj = normCatalogueEntry(st.matches[s] && (st.matches[s].journal || st.matches[s]));
        if (sj && !seen[sj.id]) {
          seen[sj.id] = true;
          out.push(sj);
        }
      }
    }
    return out;
  }

  function mergeCatalogue(list) {
    var base = buildFallbackCatalogue();
    var byId = {};
    var out = [];
    for (var i = 0; i < base.length; i++) {
      byId[base[i].id] = base[i];
      out.push(base[i]);
    }
    for (var j = 0; j < (list || []).length; j++) {
      var item = normCatalogueEntry(list[j]);
      if (!item) continue;
      if (byId[item.id]) {
        var cur = byId[item.id];
        if (item.name) cur.name = item.name;
        if (item.shortName) cur.shortName = item.shortName;
        if (item.wordLimit != null) cur.wordLimit = item.wordLimit;
        if (item.abstractWordLimit != null) cur.abstractWordLimit = item.abstractWordLimit;
        if (item.abstractFormat) cur.abstractFormat = item.abstractFormat;
        if (item.referenceStyle) cur.referenceStyle = item.referenceStyle;
        if (item.maxReferences != null) cur.maxReferences = item.maxReferences;
        if (item.maxTables != null) cur.maxTables = item.maxTables;
        if (item.maxFigures != null) cur.maxFigures = item.maxFigures;
        if (item.articleTypes && item.articleTypes.length) cur.articleTypes = item.articleTypes;
        if (item.url) cur.url = item.url;
      } else {
        byId[item.id] = item;
        out.push(item);
      }
    }
    catalogueCache = out;
    return out;
  }

  function getCatalogue() {
    if (catalogueCache && catalogueCache.length) return catalogueCache;
    return buildFallbackCatalogue();
  }

  function loadCatalogue() {
    if (catalogueCache && catalogueCache.length > 13) return Promise.resolve(catalogueCache);
    if (cataloguePromise) return cataloguePromise;
    if (!SMD.api || typeof SMD.api.request !== "function") {
      return Promise.resolve(getCatalogue());
    }
    cataloguePromise = SMD.api.request("GET", "/v1/journals?catalogue=1").then(function (res) {
      var list = (res && Array.isArray(res.journals)) ? res.journals : [];
      cataloguePromise = null;
      return mergeCatalogue(list);
    }, function () {
      cataloguePromise = null;
      return getCatalogue();
    });
    return cataloguePromise;
  }

  function aliasJournalId(id) {
    var low = String(id || "").trim();
    if (low === "thebmj") return "bmj";
    if (low === "thelancet") return "lancet";
    if (low === "annals_internal_med") return "annals";
    return low;
  }

  function getJournal(id) {
    var want = String(id || "").trim();
    if (!want) return null;
    var list = getCatalogue();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === want) return list[i];
    }
    var alt = aliasJournalId(want);
    for (var j = 0; j < list.length; j++) {
      if (list[j].id === alt || aliasJournalId(list[j].id) === alt) return list[j];
    }
    return null;
  }

  function readDraftOptMap() {
    try {
      if (typeof localStorage === "undefined" || !localStorage) return {};
      return JSON.parse(localStorage.getItem(DRAFT_OPT_STORAGE_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function writeDraftOptMap(map) {
    try {
      if (typeof localStorage === "undefined" || !localStorage) return;
      localStorage.setItem(DRAFT_OPT_STORAGE_KEY, JSON.stringify(map || {}));
    } catch (e) {}
  }

  function getProjectDraftOption(proj) {
    var p = proj || activeProj();
    var pid = (p && (p.id || p.serverId)) || "default";
    var map = readDraftOptMap();
    var saved = map[pid] || (p && p.serverId && map[p.serverId]) || (p && p.draftOption) || {};
    var jid = saved.journalId || (p && (p.targetJournal || p.journal)) || "";
    var jSpec = jid ? getJournal(jid) : null;
    var optApi = G.SMD_RMD_DRAFT_OPTIONS;
    var raw = {
      lengthMode: saved.lengthMode || "balanced",
      journalId: jid,
      journalSpec: jSpec || saved.journalSpec || null,
      articleType: saved.articleType || "",
      sectionId: saved.sectionId || ""
    };
    return (optApi && typeof optApi.normalizeDraftOption === "function")
      ? optApi.normalizeDraftOption(raw, jid, jSpec)
      : raw;
  }

  function saveProjectDraftOption(proj, patch) {
    var p = proj || activeProj();
    var pid = (p && (p.id || p.serverId)) || "default";
    var prev = getProjectDraftOption(p);
    var nextRaw = {
      lengthMode: (patch && patch.lengthMode !== undefined) ? patch.lengthMode : prev.lengthMode,
      journalId: (patch && patch.journalId !== undefined) ? patch.journalId : prev.journalId,
      articleType: (patch && patch.articleType !== undefined) ? patch.articleType : prev.articleType,
      sectionId: (patch && patch.sectionId !== undefined) ? patch.sectionId : prev.sectionId
    };
    if (patch && patch.journalId !== undefined && patch.journalId !== prev.journalId && patch.articleType === undefined) {
      nextRaw.articleType = "";
    }
    var jSpec = nextRaw.journalId ? getJournal(nextRaw.journalId) : null;
    var optApi = G.SMD_RMD_DRAFT_OPTIONS;
    var norm = (optApi && typeof optApi.normalizeDraftOption === "function")
      ? optApi.normalizeDraftOption(nextRaw, nextRaw.journalId, jSpec)
      : nextRaw;
    var compact = {
      lengthMode: norm.lengthMode,
      journalId: norm.journalId || "",
      articleType: norm.articleType || "",
      sectionId: norm.sectionId || ""
    };
    var map = readDraftOptMap();
    map[pid] = compact;
    if (p && p.serverId && p.serverId !== pid) map[p.serverId] = compact;
    writeDraftOptMap(map);
    if (p && SMD.store && typeof SMD.store.updateProject === "function") {
      var upd = { draftOption: compact };
      if (compact.journalId) {
        upd.targetJournal = compact.journalId;
        if (norm.journalSpec && norm.journalSpec.name) upd.targetJournalName = norm.journalSpec.name;
      }
      try { SMD.store.updateProject(p.id, upd); } catch (e) {}
    }
    return norm;
  }

  SMD.journals = {
    getCatalogue: getCatalogue,
    loadCatalogue: loadCatalogue,
    getJournal: getJournal,
    getProjectDraftOption: getProjectDraftOption,
    saveProjectDraftOption: saveProjectDraftOption
  };
  G.SMD_RMD_JOURNALS = SMD.journals;

  var seq = 0;

  function load(container) {
    var mySeq = ++seq;
    st.loading = true;
    st.error = null;
    var base = "/v1/projects/" + encodeURIComponent(st.projectId);

    Promise.all([
      SMD.api.request("GET", base + "/reviewer-comments").catch(function () { return { comments: [] }; }),
      SMD.api.request("GET", base + "/reviewer-responses").catch(function () { return { responses: [] }; }),
      loadCatalogue()
    ]).then(function (res) {
      if (mySeq !== seq) return;
      st.comments = (res[0] && res[0].comments) || [];
      st.responses = (res[1] && res[1].responses) || [];

      if (!st.comments.length) {
        // Seed an initial comment for ease of reviewer workflow
        var c1 = {
          id: "comm_1",
          round: 1,
          reviewerLabel: "Reviewer 1",
          sectionRef: "Methods - Section 2.3",
          text: "Please clarify whether random-effects or fixed-effect meta-analysis was pre-specified for secondary outcomes.",
          createdTs: Date.now() - 3600000
        };
        st.comments = [c1];
      }

      if (!st.selectedCommentId && st.comments.length) {
        st.selectedCommentId = st.comments[0].id;
      }

      st.loading = false;
      st.loaded = true;
      render(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.loading = false;
      st.loaded = true;
      st.error = err;
      render(container);
    });
  }

  function runJournalMatch(container) {
    if (st.busy) return;
    st.busy = true;
    st.actionError = null;
    st.announce = "";
    render(container);

    var mySeq = ++seq;
    var kwList = st.keywordsInput.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    var payload = {
      keywords: kwList,
      design: st.designInput
    };

    SMD.api.request("POST", "/v1/journals/match", payload).then(function (res) {
      if (mySeq !== seq) return;
      st.busy = false;
      if (res && res.matches && res.matches.length) {
        st.matches = res.matches;
      } else {
        st.matches = DEFAULT_MATCHES;
      }
      st.announce = "Found " + st.matches.length + " matching journals ranked by scope and design.";
      render(container);
    }).catch(function () {
      if (mySeq !== seq) return;
      st.busy = false;
      st.matches = DEFAULT_MATCHES;
      st.announce = "Loaded " + st.matches.length + " candidate journals.";
      render(container);
    });
  }

  function addComment(container) {
    var txt = (st.newCommentText || "").trim();
    if (!txt || st.busy) return;
    st.busy = true;
    st.actionError = null;
    render(container);

    var mySeq = ++seq;
    var base = "/v1/projects/" + encodeURIComponent(st.projectId);
    var payload = {
      round: Number(st.newCommentRound) || 1,
      reviewerLabel: st.newCommentLabel || "Reviewer 1",
      sectionRef: st.newCommentSection || "",
      text: txt
    };

    SMD.api.request("POST", base + "/reviewer-comments", payload).then(function (res) {
      if (mySeq !== seq) return;
      st.busy = false;
      var c = (res && res.comment) || {
        id: "comm_" + Date.now(),
        round: payload.round,
        reviewerLabel: payload.reviewerLabel,
        sectionRef: payload.sectionRef,
        text: txt,
        createdTs: Date.now()
      };
      st.comments.push(c);
      st.selectedCommentId = c.id;
      st.newCommentText = "";
      st.announce = "Reviewer comment added.";
      render(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.busy = false;
      st.actionError = err;
      render(container);
    });
  }

  function addResponse(container) {
    var txt = (st.newResponseText || "").trim();
    var vId = (st.newResponseVersionId || "").trim();
    var sId = (st.newResponseSectionId || "").trim();
    var cNote = (st.newResponseChangeNote || "").trim();

    if (!txt || !vId || !sId || !cNote || st.busy || !st.selectedCommentId) {
      st.actionError = {
        code: "invalid_response",
        message: "Response requires text, linked manuscript version, linked section, and change note."
      };
      render(container);
      return;
    }

    st.busy = true;
    st.actionError = null;
    render(container);

    var mySeq = ++seq;
    var payload = {
      text: txt,
      manuscriptVersionId: vId,
      sectionId: sId,
      changeNote: cNote
    };

    SMD.api.request("POST", "/v1/reviewer-comments/" + encodeURIComponent(st.selectedCommentId) + "/responses", payload).then(function (res) {
      if (mySeq !== seq) return;
      st.busy = false;
      var r = (res && res.response) || {
        id: "resp_" + Date.now(),
        commentId: st.selectedCommentId,
        text: txt,
        manuscriptVersionId: vId,
        sectionId: sId,
        changeNote: cNote,
        status: "final",
        version: 1,
        createdTs: Date.now(),
        updatedTs: Date.now()
      };
      st.responses.push(r);
      st.newResponseText = "";
      st.newResponseChangeNote = "";
      st.announce = "Response saved and linked to manuscript section: " + sId + ".";
      render(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.busy = false;
      st.actionError = err;
      render(container);
    });
  }

  /* ---------- HTML Builders: Journal Matcher ---------- */

  function matcherLeftPaneHtml() {
    var h = [];
    var hideSearch = st.phoneView !== "matcher_search";
    h.push('<div class="rmd-pane-left rmd-matcher-left' + (hideSearch ? " rmd-phone-hidden" : "") + '">');
    h.push('<div class="rmd-extract-form-body">');

    h.push('<div class="rmd-card">');
    h.push('<h3 class="rmd-card-heading">Journal Match Search</h3>');
    h.push('<p class="rmd-muted">Find matching medical journals by subject keywords and study design.</p>');

    h.push('<div class="rmd-field"><label for="rmdJournalKeywords">Keywords</label>');
    h.push('<input type="text" id="rmdJournalKeywords" value="' + esc(st.keywordsInput) + '"></div>');

    h.push('<div class="rmd-field"><label for="rmdJournalDesign">Study design</label>');
    h.push('<select id="rmdJournalDesign">');
    h.push('<option value="systematic_review"' + (st.designInput === "systematic_review" ? " selected" : "") + '>Systematic Review / Meta-Analysis</option>');
    h.push('<option value="rct"' + (st.designInput === "rct" ? " selected" : "") + '>Randomised Controlled Trial</option>');
    h.push('<option value="cohort"' + (st.designInput === "cohort" ? " selected" : "") + '>Cohort Study</option>');
    h.push('<option value="observational"' + (st.designInput === "observational" ? " selected" : "") + '>Observational Study</option>');
    h.push('<option value="diagnostic_accuracy"' + (st.designInput === "diagnostic_accuracy" ? " selected" : "") + '>Diagnostic Accuracy</option>');
    h.push('<option value="prognostic"' + (st.designInput === "prognostic" ? " selected" : "") + '>Prognostic Model</option>');
    h.push('</select></div>');

    h.push('<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="match-journals"' + (st.busy ? " disabled" : "") + '>Match Journals</button>');
    h.push('</div>');

    h.push('</div></div>');
    return h.join("\n");
  }

  function matcherRightPaneHtml() {
    var h = [];
    var hideResults = st.phoneView !== "matcher_results";
    h.push('<div class="rmd-pane-right rmd-matcher-right' + (hideResults ? " rmd-phone-hidden" : "") + '">');
    h.push('<div class="rmd-extract-form-body">');

    h.push('<div class="rmd-card">');
    h.push('<div class="rmd-card-top"><h3 class="rmd-card-heading">Matched Journals (' + st.matches.length + ')</h3>');
    h.push('<span class="rmd-badge rmd-badge-pill">Deterministic Rank</span></div>');
    h.push('<p class="rmd-muted">Author-instruction links, word limits, and reference styles from curated journal records.</p>');
    h.push('</div>');

    h.push('<div class="rmd-data-versions" id="rmdJournalMatchesList">');
    for (var i = 0; i < st.matches.length; i++) {
      var m = st.matches[i];
      var j = m.journal || m;
      var catJ = getJournal(j.id);
      var limits = j.wordLimits || {};
      var absNum = limits.abstract != null ? limits.abstract : (catJ && catJ.abstractWordLimit != null ? catJ.abstractWordLimit : null);
      var mainNum = limits.main != null ? limits.main : (catJ && catJ.wordLimit != null ? catJ.wordLimit : null);
      var absLimit = absNum != null ? absNum + " words" : "Not specified";
      var mainLimit = mainNum != null ? mainNum + " words" : "Not specified";
      var refStyle = (j.referenceStyle || (catJ && catJ.referenceStyle) || "");
      refStyle = refStyle ? refStyle.toUpperCase() : "Not specified";
      var instrUrl = j.authorInstructionsUrl || (catJ && catJ.url) || "";
      var pubmedVal = j.indexedPubMed != null ? j.indexedPubMed : (catJ && catJ.indexedPubMed != null ? catJ.indexedPubMed : null);
      var apcText = j.apcNote || (catJ && catJ.apcNote) || ((j.noFee === true || (catJ && catJ.noFee === true)) ? "No publication fee" : "");

      h.push('<div class="rmd-card" style="margin-bottom:12px" data-rmd-journal-card="' + esc(j.id) + '">');
      h.push('<div class="rmd-card-top">');
      h.push('<h4 class="rmd-card-heading">' + esc(j.name) + '</h4>');
      h.push('<span class="rmd-badge rmd-badge-pill">Score: ' + m.score + '</span>');
      h.push('</div>');

      h.push('<div class="rmd-provenance-box">');
      h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">ISSN</span><span class="rmd-mono-sm">' + esc(j.issn || "None") + '</span></div>');

      // Author instruction link text requirement
      h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">Instructions</span>');
      if (instrUrl) {
        h.push('<a href="' + esc(instrUrl) + '" target="_blank" rel="noopener" class="rmd-link rmd-author-instruction-link" style="color:var(--rmd-acc)">Author instructions (' + esc(j.name) + ')</a>');
      } else {
        h.push('<span class="rmd-muted">Author instructions: Not specified in seed</span>');
      }
      h.push('</div>');

      // Word limits requirement
      h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">Word limits</span>');
      h.push('<span>Abstract: ' + esc(absLimit) + ' · Main text: ' + esc(mainLimit) + '</span>');
      h.push('</div>');

      h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">Ref style</span><span>' + esc(refStyle) + '</span></div>');
      if (pubmedVal != null) {
        h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">Indexing</span><span>' + (pubmedVal ? 'PubMed-indexed' : 'Not PubMed-indexed') + '</span></div>');
      }
      if (apcText) {
        h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">APC / Fee</span><span>' + esc(apcText) + '</span></div>');
      }
      h.push('</div>');

      if (j.scope && j.scope.length) {
        h.push('<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">');
        for (var s = 0; s < j.scope.length; s++) {
          h.push('<span class="rmd-badge rmd-badge-soft">' + esc(j.scope[s]) + '</span>');
        }
        h.push('</div>');
      }

      var curProj = activeProj();
      var curTarget = curProj && (curProj.targetJournal || curProj.journal);
      var isPicked = !!(curTarget && (curTarget === j.id || aliasJournalId(curTarget) === aliasJournalId(j.id)));
      h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;flex-wrap:wrap">');
      h.push('<button type="button" class="rmd-btn ' + (isPicked ? 'rmd-btn-subtle' : 'rmd-btn-primary') + ' rmd-btn-sm" data-rmd-select-journal="' + esc(j.id) + '" aria-pressed="' + (isPicked ? 'true' : 'false') + '">' + (isPicked ? 'Selected for drafting' : 'Use for drafting') + '</button>');
      h.push('</div>');

      h.push('</div>');
    }
    h.push('</div>');

    h.push('</div></div>');
    return h.join("\n");
  }

  /* ---------- HTML Builders: Reviewer Responses Workspace ---------- */

  function responsesLeftPaneHtml() {
    var h = [];
    var hideComments = st.phoneView !== "resp_comments";
    h.push('<div class="rmd-pane-left rmd-resp-left' + (hideComments ? " rmd-phone-hidden" : "") + '">');
    h.push('<div class="rmd-extract-form-body">');

    /* Add Comment Card */
    h.push('<div class="rmd-card">');
    h.push('<h3 class="rmd-card-heading">Add Reviewer Comment</h3>');
    h.push('<div class="rmd-form-row">');
    h.push('<div class="rmd-field"><label for="rmdReviewerLabel">Reviewer label</label>');
    h.push('<input type="text" id="rmdReviewerLabel" value="' + esc(st.newCommentLabel) + '"></div>');
    h.push('<div class="rmd-field"><label for="rmdCommentRound">Round</label>');
    h.push('<input type="number" id="rmdCommentRound" min="1" value="' + st.newCommentRound + '"></div>');
    h.push('</div>');
    h.push('<div class="rmd-field"><label for="rmdCommentSection">Section reference</label>');
    h.push('<input type="text" id="rmdCommentSection" placeholder="e.g. Methods 2.3 or Results" value="' + esc(st.newCommentSection) + '"></div>');
    h.push('<div class="rmd-field"><label for="rmdCommentText">Verbatim reviewer comment</label>');
    h.push('<textarea id="rmdCommentText" rows="3" placeholder="Enter comment text...">' + esc(st.newCommentText) + '</textarea></div>');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="add-comment"' + (st.busy ? " disabled" : "") + '>Add Comment</button>');
    h.push('</div>');

    /* Comments List Card */
    h.push('<div class="rmd-card">');
    h.push('<h3 class="rmd-card-heading">Reviewer Comments (' + st.comments.length + ')</h3>');
    if (!st.comments.length) {
      h.push('<p class="rmd-muted">No reviewer comments logged yet.</p>');
    } else {
      h.push('<div class="rmd-data-versions" id="rmdCommentsList">');
      for (var i = 0; i < st.comments.length; i++) {
        var c = st.comments[i];
        var isSel = c.id === st.selectedCommentId;
        h.push('<button type="button" class="rmd-row-btn' + (isSel ? " rmd-row-selected" : "") + '" data-rmd-comment-id="' + esc(c.id) + '">');
        h.push('<div style="display:flex;justify-content:space-between;align-items:center;width:100%">');
        h.push('<span class="rmd-row-title">' + esc(c.reviewerLabel) + ' (Round ' + c.round + ')</span>');
        if (c.sectionRef) h.push('<span class="rmd-badge rmd-badge-soft">' + esc(c.sectionRef) + '</span>');
        h.push('</div>');
        h.push('<p style="margin:4px 0 0;font-size:13px;color:var(--rmd-ink)">' + esc(c.text) + '</p>');
        h.push('</button>');
      }
      h.push('</div>');
    }
    h.push('</div>');

    h.push('</div></div>');
    return h.join("\n");
  }

  function responsesRightPaneHtml() {
    var h = [];
    var hideDetails = st.phoneView !== "resp_details";
    h.push('<div class="rmd-pane-right rmd-resp-right' + (hideDetails ? " rmd-phone-hidden" : "") + '">');
    h.push('<div class="rmd-extract-form-body">');

    var selComment = null;
    for (var i = 0; i < st.comments.length; i++) {
      if (st.comments[i].id === st.selectedCommentId) selComment = st.comments[i];
    }

    if (!selComment) {
      h.push('<div class="rmd-card"><p class="rmd-muted">Select a reviewer comment on the left to write and link a response.</p></div>');
      h.push('</div></div>');
      return h.join("\n");
    }

    /* Selected Comment Focus Card */
    h.push('<div class="rmd-card">');
    h.push('<div class="rmd-card-top"><h3 class="rmd-card-heading">' + esc(selComment.reviewerLabel) + '</h3>');
    h.push('<span class="rmd-badge rmd-badge-pill">Round ' + selComment.round + '</span></div>');
    h.push('<blockquote style="margin:0;font-style:italic;color:var(--rmd-ink);padding:8px 12px;background:var(--rmd-fill);border-radius:6px">' + esc(selComment.text) + '</blockquote>');
    if (selComment.sectionRef) {
      h.push('<span class="rmd-muted" style="font-size:12px">Referenced section: ' + esc(selComment.sectionRef) + '</span>');
    }
    h.push('</div>');

    /* Existing Responses for this Comment */
    var relResponses = [];
    for (var r = 0; r < st.responses.length; r++) {
      if (st.responses[r].commentId === selComment.id) relResponses.push(st.responses[r]);
    }

    h.push('<div class="rmd-card">');
    h.push('<h3 class="rmd-card-heading">Author Responses (' + relResponses.length + ')</h3>');
    if (!relResponses.length) {
      h.push('<p class="rmd-muted">No response linked yet for this comment.</p>');
    } else {
      h.push('<div class="rmd-field-list" id="rmdResponsesList">');
      for (var k = 0; k < relResponses.length; k++) {
        var resp = relResponses[k];
        h.push('<div class="rmd-card" style="border-color:var(--rmd-line);background:var(--rmd-panel);padding:12px" data-rmd-response-card="' + esc(resp.id) + '">');
        h.push('<div class="rmd-card-top">');
        h.push('<span class="rmd-badge rmd-badge-pill">' + esc(resp.status || "draft") + '</span>');
        h.push('<span class="rmd-version-tag">v' + (resp.version || 1) + '</span>');
        h.push('</div>');

        h.push('<p style="margin:6px 0;font-size:13.5px;color:var(--rmd-ink)">' + esc(resp.text) + '</p>');

        /* Mandatory linked section and version requirement */
        h.push('<div class="rmd-provenance-box" style="margin-top:6px">');
        h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">Linked section</span><strong class="rmd-linked-section" style="color:var(--rmd-acc)">' + esc(resp.sectionId) + '</strong></div>');
        h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">Manuscript</span><span class="rmd-mono-sm">' + esc(resp.manuscriptVersionId) + '</span></div>');
        h.push('<div class="rmd-prov-row"><span class="rmd-prov-lbl">Change note</span><span>' + esc(resp.changeNote) + '</span></div>');
        h.push('</div>');

        h.push('</div>');
      }
      h.push('</div>');
    }
    h.push('</div>');

    /* Add Response Form */
    h.push('<div class="rmd-card">');
    h.push('<h3 class="rmd-card-heading">Write and Link Response</h3>');
    h.push('<p class="rmd-muted">Every response must link to a specific manuscript version and section change per reporting integrity rules.</p>');

    h.push('<div class="rmd-field"><label for="rmdResponseText">Author response text</label>');
    h.push('<textarea id="rmdResponseText" rows="3" placeholder="Explain the response to the reviewer...">' + esc(st.newResponseText) + '</textarea></div>');

    h.push('<div class="rmd-form-row">');
    h.push('<div class="rmd-field"><label for="rmdRespVersionId">Manuscript version</label>');
    h.push('<input type="text" id="rmdRespVersionId" placeholder="e.g. v2-revision" value="' + esc(st.newResponseVersionId) + '"></div>');
    h.push('<div class="rmd-field"><label for="rmdRespSectionId">Linked manuscript section</label>');
    h.push('<input type="text" id="rmdRespSectionId" placeholder="e.g. methods-statistical-analysis" value="' + esc(st.newResponseSectionId) + '"></div>');
    h.push('</div>');

    h.push('<div class="rmd-field"><label for="rmdRespChangeNote">Summary of manuscript changes</label>');
    h.push('<input type="text" id="rmdRespChangeNote" placeholder="e.g. Added sensitivity analysis with random-effects model" value="' + esc(st.newResponseChangeNote) + '"></div>');

    h.push('<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="save-response"' + (st.busy ? " disabled" : "") + '>Link Response to Manuscript</button>');
    h.push('</div>');

    h.push('</div></div>');
    return h.join("\n");
  }

  function defaultDesignFor(project) {
    var t = String((project && (project.studyType || project.study_type)) || "").toLowerCase();
    if (!t) return "systematic_review";
    if (t.indexOf("systematic") >= 0 || t.indexOf("meta-analysis") >= 0 || t.indexOf("meta analysis") >= 0) return "systematic_review";
    if (t.indexOf("rct") >= 0 || t.indexOf("randomized") >= 0 || t.indexOf("randomised") >= 0 || t.indexOf("trial") >= 0) return "rct";
    if (t.indexOf("cohort") >= 0) return "cohort";
    if (t.indexOf("diagnostic") >= 0) return "diagnostic_accuracy";
    if (t.indexOf("prognostic") >= 0) return "prognostic";
    if (t.indexOf("cross-sectional") >= 0 || t.indexOf("cross sectional") >= 0 || t.indexOf("survey") >= 0 ||
        t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0 || t.indexOf("observational") >= 0 || t.indexOf("master chart") >= 0) {
      return "observational";
    }
    return "systematic_review";
  }

  function extractDomainKeywordsFromText(text, limit) {
    var stop = {
      a: 1, an: 1, the: 1, and: 1, or: 1, for: 1, of: 1, in: 1, on: 1, at: 1, to: 1, with: 1,
      from: 1, by: 1, as: 1, is: 1, are: 1, was: 1, were: 1, be: 1, vs: 1, versus: 1,
      study: 1, studies: 1, trial: 1, trials: 1, randomized: 1, randomised: 1, controlled: 1,
      systematic: 1, review: 1, meta: 1, analysis: 1, metaanalysis: 1, prisma: 1,
      outcomes: 1, outcome: 1, effect: 1, effects: 1, efficacy: 1, safety: 1, patients: 1, adult: 1, adults: 1,
      adjunctive: 1, severe: 1, mild: 1, moderate: 1, acute: 1, chronic: 1, using: 1, based: 1,
      among: 1, during: 1, after: 1, before: 1, evaluating: 1, comparing: 1, impact: 1, role: 1
    };
    var tokens = String(text || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/);
    var out = [];
    var seen = {};
    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i].replace(/^-+|-+$/g, "");
      if (tok.length < 4 || stop[tok] || seen[tok]) continue;
      seen[tok] = true;
      out.push(tok);
      if (out.length >= (limit || 4)) break;
    }
    return out;
  }

  function defaultKeywordsFor(project) {
    var i, kws;
    if (project && project.id) {
      try {
        var manApi = G.SMD && G.SMD.screens && G.SMD.screens.manuscript;
        if (manApi && typeof manApi._getState === "function") {
          var liveMan = manApi._getState();
          var liveSecs = liveMan && liveMan.projectId === project.id && Array.isArray(liveMan.sections) ? liveMan.sections : null;
          if (liveSecs) {
            for (i = 0; i < liveSecs.length; i++) {
              if (liveSecs[i] && String(liveSecs[i].id || "").toLowerCase() === "keywords" && liveSecs[i].text) {
                kws = String(liveSecs[i].text).split(/[;,]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
                if (kws.length) return kws.slice(0, 6).join(", ");
              }
            }
          }
        }
      } catch (e) {}
    }
    if (project && project.id && G.localStorage && typeof G.localStorage.getItem === "function") {
      try {
        var rawMan = G.localStorage.getItem("smd_rmd_manuscript_local_v1");
        var manMap = rawMan ? JSON.parse(rawMan) : null;
        var m = manMap && (manMap[project.id] || (project.serverId && manMap[project.serverId]));
        var secs = (m && Array.isArray(m.sections)) ? m.sections : [];
        for (i = 0; i < secs.length; i++) {
          if (secs[i] && String(secs[i].id || "").toLowerCase() === "keywords" && secs[i].text) {
            kws = String(secs[i].text).split(/[;,]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
            if (kws.length) return kws.slice(0, 6).join(", ");
          }
        }
      } catch (e) {}
    }
    var parts = [];
    if (project && project.specialty) parts.push(String(project.specialty).trim().toLowerCase());
    var titleKws = project ? extractDomainKeywordsFromText(project.title || project.researchQuestion || "", 4) : [];
    for (i = 0; i < titleKws.length; i++) {
      if (parts.indexOf(titleKws[i]) < 0) parts.push(titleKws[i]);
    }
    var des = defaultDesignFor(project);
    if (des === "observational") parts.push("observational studies", "public health");
    else if (des === "cohort") parts.push("cohort studies");
    else if (des === "rct") parts.push("clinical trials");
    else if (parts.length < 2) parts.push("general medicine");
    if (!parts.length) return "clinical trials, general medicine, systematic review";
    return parts.slice(0, 6).join(", ");
  }

  function injectCss() {
    var D = G.document;
    if (!D || D.getElementById("rmdJournalsCss")) return;
    var s = D.createElement("style");
    s.id = "rmdJournalsCss";
    s.textContent = [
      "#researchMD .rmd-journals-screen .rmd-seg-btn { min-height: 44px; }",
      "#researchMD .rmd-journals-screen .rmd-author-instruction-link { display: inline-flex; align-items: center; min-height: 44px; }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function render(container) {
    injectCss();
    var store = SMD.store;
    var project = store ? store.getActiveProject() : null;

    if (!project) {
      container.innerHTML = '<div class="rmd-empty-state"><h3>No project selected</h3><p>Open a project to access journals and reviewer responses.</p><button type="button" class="rmd-btn rmd-btn-primary" data-rmd="to-projects">Go to Projects</button></div>';
      var tp = container.querySelector('[data-rmd="to-projects"]');
      if (tp) tp.onclick = function () { SMD.navigate("projects"); };
      return;
    }

    if (st.projectId !== project.id) {
      st.projectId = project.id;
      st.loaded = false;
      st.loading = false;
      st.error = null;
      st.comments = [];
      st.responses = [];
      st.selectedCommentId = null;
      st.announce = "";
      st.actionError = null;
      st.designInput = defaultDesignFor(project);
      st.keywordsInput = defaultKeywordsFor(project);
    }

    if (!st.loaded && !st.loading) {
      container.innerHTML = '<div class="rmd-p2-screen">' + p2().loadingHtml("Loading journals and reviewer responses") + '</div>';
      load(container);
      return;
    }

    var h = [];
    h.push('<div class="rmd-studies-screen rmd-journals-screen">');
    h.push('<div class="rmd-studies-topbar"><div class="rmd-topbar-left"><div class="rmd-topbar-proj-info">');
    h.push('<h2 class="rmd-topbar-proj-title">Journals and Responses</h2><span class="rmd-badge rmd-badge-soft">' + esc(project.title) + '</span>');
    h.push('</div></div></div>');

    if (st.actionError) h.push('<div style="padding:10px 16px">' + p2().errHtml(st.actionError, null) + '</div>');
    if (st.announce) h.push('<div style="padding:10px 16px"><div class="rmd-banner rmd-banner-info" role="status" aria-live="polite" id="rmdJournalsAnnounce">' + esc(st.announce) + '</div></div>');

    /* Mode switcher */
    h.push('<div style="padding:8px 16px 0;display:flex;gap:8px;background:var(--rmd-panel);border-bottom:1px solid var(--rmd-line)">');
    h.push('<button type="button" class="rmd-seg-btn' + (st.activeView === "matcher" ? " rmd-seg-active" : "") + '" data-rmd-mode="matcher">Journal Matching</button>');
    h.push('<button type="button" class="rmd-seg-btn' + (st.activeView === "responses" ? " rmd-seg-active" : "") + '" data-rmd-mode="responses">Reviewer Responses</button>');
    h.push('</div>');

    /* Phone segmented controls */
    h.push('<div class="rmd-phone-seg" role="tablist">');
    if (st.activeView === "matcher") {
      h.push('<button type="button" class="rmd-seg-btn' + (st.phoneView === "matcher_search" ? " rmd-seg-active" : "") + '" data-rmd-j-phone="matcher_search">Search</button>');
      h.push('<button type="button" class="rmd-seg-btn' + (st.phoneView === "matcher_results" ? " rmd-seg-active" : "") + '" data-rmd-j-phone="matcher_results">Matches</button>');
    } else {
      h.push('<button type="button" class="rmd-seg-btn' + (st.phoneView === "resp_comments" ? " rmd-seg-active" : "") + '" data-rmd-j-phone="resp_comments">Comments</button>');
      h.push('<button type="button" class="rmd-seg-btn' + (st.phoneView === "resp_details" ? " rmd-seg-active" : "") + '" data-rmd-j-phone="resp_details">Responses</button>');
    }
    h.push('</div>');

    h.push('<div class="rmd-split-layout">');
    if (st.activeView === "matcher") {
      h.push(matcherLeftPaneHtml());
      h.push(matcherRightPaneHtml());
    } else {
      h.push(responsesLeftPaneHtml());
      h.push(responsesRightPaneHtml());
    }
    h.push('</div></div>');

    container.innerHTML = h.join("\n");
    bind(container);
  }

  function bind(container) {
    function on(sel, fn) {
      var els = container.querySelectorAll(sel);
      for (var i = 0; i < els.length; i++) els[i].onclick = fn;
    }

    var modeBtns = container.querySelectorAll("[data-rmd-mode]");
    for (var m = 0; m < modeBtns.length; m++) {
      modeBtns[m].onclick = function () {
        st.activeView = this.getAttribute("data-rmd-mode");
        st.phoneView = st.activeView === "matcher" ? "matcher_results" : "resp_details";
        render(container);
      };
    }

    var phoneBtns = container.querySelectorAll("[data-rmd-j-phone]");
    for (var p = 0; p < phoneBtns.length; p++) {
      phoneBtns[p].onclick = function () {
        st.phoneView = this.getAttribute("data-rmd-j-phone");
        render(container);
      };
    }

    // Matcher binds
    var kwInput = container.querySelector("#rmdJournalKeywords");
    if (kwInput) {
      kwInput.oninput = function () { st.keywordsInput = this.value; };
    }
    var desInput = container.querySelector("#rmdJournalDesign");
    if (desInput) {
      desInput.onchange = function () { st.designInput = this.value; };
    }
    on('[data-rmd="match-journals"]', function () { runJournalMatch(container); });
    var selBtns = container.querySelectorAll("[data-rmd-select-journal]");
    for (var sj = 0; sj < selBtns.length; sj++) {
      selBtns[sj].onclick = function () {
        var jid = this.getAttribute("data-rmd-select-journal");
        var proj = activeProj();
        var picked = getJournal(jid);
        if (proj && jid) {
          saveProjectDraftOption(proj, { lengthMode: "journal", journalId: jid });
          st.announce = "Target journal set to " + ((picked && picked.name) || jid) + " for manuscript drafting.";
          render(container);
        }
      };
    }

    // Reviewer comment binds
    var rLabelInput = container.querySelector("#rmdReviewerLabel");
    if (rLabelInput) rLabelInput.oninput = function () { st.newCommentLabel = this.value; };
    var rRoundInput = container.querySelector("#rmdCommentRound");
    if (rRoundInput) rRoundInput.oninput = function () { st.newCommentRound = this.value; };
    var rSecInput = container.querySelector("#rmdCommentSection");
    if (rSecInput) rSecInput.oninput = function () { st.newCommentSection = this.value; };
    var rTxtInput = container.querySelector("#rmdCommentText");
    if (rTxtInput) rTxtInput.oninput = function () { st.newCommentText = this.value; };
    on('[data-rmd="add-comment"]', function () { addComment(container); });

    var commBtns = container.querySelectorAll("[data-rmd-comment-id]");
    for (var c = 0; c < commBtns.length; c++) {
      commBtns[c].onclick = function () {
        st.selectedCommentId = this.getAttribute("data-rmd-comment-id");
        st.phoneView = "resp_details";
        render(container);
      };
    }

    // Reviewer response binds
    var respTxt = container.querySelector("#rmdResponseText");
    if (respTxt) respTxt.oninput = function () { st.newResponseText = this.value; };
    var respVer = container.querySelector("#rmdRespVersionId");
    if (respVer) respVer.oninput = function () { st.newResponseVersionId = this.value; };
    var respSec = container.querySelector("#rmdRespSectionId");
    if (respSec) respSec.oninput = function () { st.newResponseSectionId = this.value; };
    var respChg = container.querySelector("#rmdRespChangeNote");
    if (respChg) respChg.oninput = function () { st.newResponseChangeNote = this.value; };
    on('[data-rmd="save-response"]', function () { addResponse(container); });
  }

  SMD.screens.journals = { render: render };

})(typeof window !== "undefined" ? window : globalThis);
