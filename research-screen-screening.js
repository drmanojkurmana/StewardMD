/* StewardMD - ResearchMD Screening Screen (window.SMD_RESEARCH.screens.screening).
 * ES5 only, buildless, mobile-first. Phase 2.5: title/abstract then full-text
 * queue, include/exclude/uncertain with coded reasons, blinded dual review
 * (peer vote hidden until both decide, per contracts/phase-2/blinding.md),
 * one-hand phone flow and two-pane tablet layout.
 * Record/report list endpoints follow the Phase 1 pagination convention;
 * their response schemas are owned by the 2.5 API builder.
 */
(function (G) {
  "use strict";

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

  var st = {
    projectId: null,
    loaded: false,
    loading: false,
    error: null,
    stage: "title_abstract",
    records: [],
    reports: [],
    reasons: [],
    dupRemoved: {},
    currentId: null,
    votes: null,
    votesLoading: false,
    seen: {},
    filter: "all",
    phoneView: "current",
    reasonFor: null,
    busy: false,
    voteError: null,
    announce: "",
    ai: null,
    suggestion: null,
    localMode: false,
    localReviewerName: "",
    localSessionId: "",
    localRecords: [],
    localSearchExports: [],
    localEvents: [],
    localFlaggedIds: [],
    localIdx: 0,
    localExecutedAt: "",
    localAdjudicatorName: "",
    localProvenanceMode: "",
    localIsScriptedQa: false,
    localContainer: null,
    inviteOpen: false,
    inviteEmail: "",
    inviteRole: "reviewer",
    inviteBusy: false,
    inviteNotice: "",
    inviteNoticeKind: "info",
    inviteList: [],
    inviteLastToken: "",
    inviteRevealToken: false,
    acceptTokenInput: "",
    acceptBusy: false
  };
  var seq = 0;

  function p2() { return SMD.p2 || {}; }

  function itemKey(stage, id) { return stage + ":" + id; }

  var RESUME_STORE_KEY = "smd_rmd_screen_resume_v1";
  function readScreenResume(pid) {
    try {
      if (!pid || !G.localStorage) return null;
      var all = JSON.parse(G.localStorage.getItem(RESUME_STORE_KEY) || "{}");
      return (all && all[pid]) || null;
    } catch (e) { return null; }
  }
  function saveScreenResume() {
    try {
      if (!st.projectId || !G.localStorage) return;
      var all = JSON.parse(G.localStorage.getItem(RESUME_STORE_KEY) || "{}");
      if (!all || typeof all !== "object") all = {};
      all[st.projectId] = {
        stage: st.stage,
        currentId: st.currentId || null,
        seen: st.seen || {}
      };
      G.localStorage.setItem(RESUME_STORE_KEY, JSON.stringify(all));
    } catch (e) {}
  }

  function isDecisionDone(outcome) {
    return outcome === "include" || outcome === "exclude" || outcome === "uncertain" || outcome === "conflict";
  }

  function extractSelfDecision(data) {
    if (!data || !Array.isArray(data.votes)) return "";
    for (var i = 0; i < data.votes.length; i++) {
      var v = data.votes[i];
      if (v && v.reviewer === "self" && v.decision && v.decision !== "hidden") {
        return String(v.decision);
      }
    }
    return "";
  }

  function recordById(id) {
    for (var i = 0; i < st.records.length; i++) {
      if (st.records[i].id === id) return st.records[i];
    }
    return null;
  }

  function queueItems() {
    var items = [];
    var i;
    if (st.stage === "title_abstract") {
      for (i = 0; i < st.records.length; i++) {
        var rec = st.records[i];
        if (st.dupRemoved[rec.id]) continue;
        items.push({ id: rec.id, record: rec, report: null });
      }
    } else {
      for (i = 0; i < st.reports.length; i++) {
        var rep = st.reports[i];
        items.push({ id: rep.id, record: recordById(rep.recordId), report: rep });
      }
    }
    return items;
  }

  function filteredItems() {
    var items = queueItems();
    if (st.filter === "all") return items;
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var outcome = st.seen[itemKey(st.stage, items[i].id)];
      var done = isDecisionDone(outcome);
      if (st.filter === "done" && done) out.push(items[i]);
      if (st.filter === "todo" && !done) out.push(items[i]);
    }
    return out;
  }

  function currentItem() {
    var items = queueItems();
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === st.currentId) return items[i];
    }
    return items.length ? items[0] : null;
  }

  /* The list routes cap a page at 100. A real review can identify hundreds of
   * records, so walk every page before screening; otherwise records after the
   * first 100 can never be seen or voted on. */
  function fetchAllPages(path, key) {
    var out = [];
    var cursor = null;
    var pages = 0;
    function next() {
      var url = path + "?limit=100" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
      return SMD.api.request("GET", url).then(function (data) {
        out = out.concat((data && data[key]) || []);
        cursor = data && data.nextCursor;
        pages++;
        if (cursor && pages < 100) return next();
        return out;
      });
    }
    return next();
  }

  function load(container) {
    var mySeq = ++seq;
    st.loading = true;
    st.error = null;
    var pid = encodeURIComponent(st.projectId);
    var base = "/v1/projects/" + pid;
    Promise.all([
      fetchAllPages(base + "/records", "records"),
      fetchAllPages(base + "/reports", "reports"),
      SMD.api.request("GET", base + "/exclusion-reasons"),
      fetchAllPages(base + "/dedup-groups", "groups")
    ]).then(function (res) {
      if (mySeq !== seq) return;
      st.records = res[0] || [];
      st.reports = res[1] || [];
      st.reasons = (res[2] && res[2].reasons) || [];
      st.dupRemoved = {};
      var groups = res[3] || [];
      for (var g = 0; g < groups.length; g++) {
        var members = groups[g].memberIds || [];
        for (var m = 0; m < members.length; m++) {
          if (members[m] !== groups[g].canonicalRecordId) st.dupRemoved[members[m]] = true;
        }
      }
      st.loaded = true;
      st.loading = false;
      var saved = readScreenResume(st.projectId);
      if (saved && saved.seen && typeof saved.seen === "object") {
        for (var sk in saved.seen) {
          if (Object.prototype.hasOwnProperty.call(saved.seen, sk) && !st.seen[sk]) {
            st.seen[sk] = saved.seen[sk];
          }
        }
      }
      var items = queueItems();
      if (!st.currentId && saved && saved.currentId && saved.stage === st.stage) {
        for (var ri = 0; ri < items.length; ri++) {
          if (items[ri].id === saved.currentId) { st.currentId = saved.currentId; break; }
        }
      }
      if (!st.currentId) {
        var firstUndecided = null;
        for (var ui = 0; ui < items.length; ui++) {
          if (!isDecisionDone(st.seen[itemKey(st.stage, items[ui].id)])) { firstUndecided = items[ui].id; break; }
        }
        st.currentId = firstUndecided || (items.length ? items[0].id : null);
      }
      st.votesLoading = !!st.currentId;
      saveScreenResume();
      render(container);
      if (st.currentId) loadVotes(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.loading = false;
      st.loaded = true;
      st.error = err;
      render(container);
    });
  }

  function decisionsPath(item) {
    if (st.stage === "title_abstract") return "/v1/records/" + encodeURIComponent(item.id) + "/decisions";
    return "/v1/reports/" + encodeURIComponent(item.id) + "/decisions";
  }

  function loadVotes(container) {
    var item = currentItem();
    if (!item) { st.votes = null; return; }
    var mySeq = ++seq;
    st.votesLoading = true;
    st.votes = null;
    SMD.api.request("GET", decisionsPath(item)).then(function (data) {
      if (mySeq !== seq) return;
      st.votesLoading = false;
      st.votes = data;
      var selfDec = extractSelfDecision(data);
      var effOutcome = (data && data.outcome && data.outcome !== "pending") ? data.outcome : (selfDec || (data && data.outcome) || "");
      st.seen[itemKey(st.stage, item.id)] = effOutcome;
      saveScreenResume();
      render(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.votesLoading = false;
      st.voteError = err;
      render(container);
    });
  }

  function selectItem(container, id) {
    st.currentId = id;
    st.reasonFor = null;
    st.voteError = null;
    st.suggestion = null;
    st.phoneView = "current";
    st.votes = null;
    st.votesLoading = true;
    saveScreenResume();
    render(container);
    loadVotes(container);
  }

  function advance(container) {
    var items = filteredItems();
    var idx = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === st.currentId) { idx = i; break; }
    }
    var next = items[idx + 1];
    if (!next) {
      var all = queueItems();
      for (var j = 0; j < all.length; j++) {
        if (!st.seen[itemKey(st.stage, all[j].id)]) { next = all[j]; break; }
      }
    }
    if (next) {
      selectItem(container, next.id);
    } else {
      st.announce = "End of the queue. Every item in this stage has a vote.";
      render(container);
    }
  }

  function submitVote(container, decision, reasonCode) {
    var item = currentItem();
    if (!item || st.busy) return;
    st.busy = true;
    st.voteError = null;
    st.reasonFor = null;
    render(container);
    var mySeq = ++seq;
    var body = { decision: decision };
    if (reasonCode) body.reasonCode = reasonCode;
    var key = itemKey(st.stage, item.id);
    SMD.api.request("POST", decisionsPath(item), body).then(function (data) {
      if (mySeq !== seq) return;
      st.busy = false;
      var effective = (data && data.outcome && data.outcome !== "pending") ? data.outcome : decision;
      st.seen[key] = effective;
      saveScreenResume();
      if (data.outcome === "conflict") {
        st.announce = "Conflict opened. Both reviewers have now voted, so both votes are visible to you. An owner or editor resolves it on the Conflicts screen.";
        render(container);
        loadVotes(container);
        return;
      }
      if (data.outcome === "include" || data.outcome === "exclude") {
        st.announce = "Vote saved. Both reviewers agree: " + data.outcome + "d.";
      } else {
        st.announce = "Vote saved. Waiting for the second reviewer.";
      }
      advance(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.busy = false;
      st.voteError = err;
      render(container);
    });
  }

  function outcomeBadge(outcome) {
    if (outcome === "include") return '<span class="rmd-badge rmd-badge-pill">Included</span>';
    if (outcome === "exclude") return '<span class="rmd-badge rmd-badge-soft">Excluded</span>';
    if (outcome === "uncertain") return '<span class="rmd-badge rmd-badge-warn">Uncertain</span>';
    if (outcome === "conflict") return '<span class="rmd-badge rmd-badge-neutral">Conflict</span>';
    return "";
  }

  function voteLineHtml(v) {
    var who = v.reviewer === "self" ? "You" : "Reviewer 2";
    var h = '<div class="rmd-vote-line"><span class="rmd-vote-who">' + who + '</span>';
    if (v.decision === "hidden" || v.visible === false) {
      h += '<span class="rmd-peer-hidden">Hidden until both reviewers decide</span>';
    } else {
      h += '<span class="rmd-decision-' + esc(v.decision) + '">' + esc(v.decision) + '</span>';
      if (v.reasonCode) h += '<span class="rmd-muted">' + esc(p2().reasonLabel(v.reasonCode, st.reasons)) + '</span>';
      if (v.createdTs) h += '<span class="rmd-muted">' + esc(p2().fmtTs(v.createdTs)) + '</span>';
    }
    h += '</div>';
    return h;
  }

  function renderVotesBox() {
    var h = [];
    h.push('<div class="rmd-section-block"><h4 class="rmd-section-label">Blinded Votes</h4>');
    if (st.votesLoading) {
      h.push(p2().loadingHtml("Loading votes"));
    } else if (st.votes) {
      h.push('<div class="rmd-votes-box" aria-live="polite">');
      var votes = st.votes.votes || [];
      var selfSeen = false;
      var peerSeen = false;
      for (var i = 0; i < votes.length; i++) {
        h.push(voteLineHtml(votes[i]));
        if (votes[i].reviewer === "self") selfSeen = true;
        if (votes[i].reviewer === "peer") peerSeen = true;
      }
      if (!selfSeen) h.push('<div class="rmd-vote-line"><span class="rmd-vote-who">You</span><span class="rmd-muted">No vote yet</span></div>');
      /* One-person reviews decide alone; there is no second reviewer to wait for. */
      if (!peerSeen && !st.votes.solo) h.push('<div class="rmd-vote-line"><span class="rmd-vote-who">Reviewer 2</span><span class="rmd-peer-hidden">Hidden until both reviewers decide</span></div>');
      h.push('</div>');
      if (st.votes.outcome) {
        h.push('<p class="rmd-muted">Outcome: <strong>' + esc(st.votes.outcome) + '</strong>' + (st.votes.outcome === "pending" ? (st.votes.solo ? " (your vote decides)" : " (waiting for both reviewers)") : "") + '</p>');
      }
    }
    h.push('</div>');
    return h.join("\n");
  }

  function suggestionHtml() {
    var sug = st.suggestion;
    if (!sug) return "";
    var h = [];
    h.push('<div class="rmd-section-block rmd-ai-suggestion">');
    h.push('<h4 class="rmd-section-label">MaiK suggestion</h4>');
    h.push(SMD.ai.noteHtml(st.ai, "suggestion"));
    h.push('<p class="rmd-muted">Suggested decision: <strong>' + esc(sug.decision || "") + '</strong>' + (sug.reasonCode ? ' &middot; ' + esc(p2().reasonLabel(sug.reasonCode, st.reasons)) : '') + '</p>');
    if (sug.rationale) h.push('<p class="rmd-muted">' + esc(sug.rationale) + '</p>');
    h.push('<p class="rmd-muted">This is a draft. Record your own vote below.</p>');
    h.push('</div>');
    return h.join("\n");
  }

  function renderItemDetail(item, role) {
    var rec = item.record || {};
    var rep = item.report;
    var canVote = role === "owner" || role === "editor" || role === "analyst" || role === "reviewer";
    var notRetrieved = rep && rep.status === "not_retrieved";
    var authors = rec.authors || [];
    var abstract = rec.abstract || (rec.metadata && rec.metadata.abstract) || "";
    var h = [];
    h.push('<div class="rmd-card">');
    h.push('<div class="rmd-item-meta">');
    h.push('<span class="rmd-badge rmd-badge-soft">' + esc(rec.source || "record") + '</span>');
    if (rec.year) h.push('<span>' + rec.year + '</span>');
    if (rep) h.push('<span class="rmd-badge rmd-badge-neutral">' + esc(rep.status) + '</span>');
    h.push(outcomeBadge(st.seen[itemKey(st.stage, item.id)]));
    h.push('</div>');
    h.push('<h3 class="rmd-item-title">' + esc(rec.title || "Untitled record") + '</h3>');
    if (authors.length) h.push('<p class="rmd-muted">' + esc(authors.join(", ")) + '</p>');
    var ids = [];
    if (rec.externalId) ids.push(rec.externalId);
    if (rec.doi) ids.push("DOI " + rec.doi);
    if (ids.length) h.push('<p class="rmd-mono-sm rmd-muted" translate="no">' + esc(ids.join(" · ")) + '</p>');

    if (st.stage === "title_abstract") {
      if (abstract) {
        h.push('<div class="rmd-abstract-box">' + esc(abstract) + '</div>');
      } else {
        h.push('<p class="rmd-muted">No abstract stored for this record. Screen on the title, or seek the full text before deciding.</p>');
      }
    } else if (notRetrieved) {
      h.push('<div class="rmd-banner rmd-banner-warn">Full text was not retrieved. This report counts under PRISMA "reports not retrieved" and cannot be assessed until retrieval.</div>');
    } else {
      h.push('<p class="rmd-muted">Full-text stage: assess eligibility against the locked protocol. Read the full paper, then record your vote here.</p>');
    }

    h.push(renderVotesBox());

    if (st.voteError) {
      h.push(p2().errHtml(st.voteError, null));
      if (st.voteError.code === "conflict_open") {
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="to-conflicts">Open Conflicts</button>');
      }
    }
    if (st.announce) h.push('<div class="rmd-banner rmd-banner-info" aria-live="polite">' + esc(st.announce) + '</div>');

    if (canVote && !notRetrieved) {
      if (st.reasonFor === "exclude") {
        h.push('<div class="rmd-section-block"><h4 class="rmd-section-label">Exclusion Reason (required)</h4>');
        h.push('<div class="rmd-reason-grid">');
        for (var r = 0; r < st.reasons.length; r++) {
          h.push('<button type="button" class="rmd-reason-chip" data-rmd-reason="' + esc(st.reasons[r].code) + '">' + esc(st.reasons[r].label || st.reasons[r].code) + '</button>');
        }
        h.push('</div>');
        if (!st.reasons.length) h.push('<p class="rmd-muted">No exclusion codes loaded. Retry the screen to load reasons.</p>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="vote-cancel-reason">Cancel</button>');
        h.push('</div>');
      } else {
        if (!st.ai) st.ai = SMD.ai.state();
        h.push(SMD.ai.barHtml(st.ai, { task: "screening", label: "screening suggestion" }));
        if (st.suggestion) h.push(suggestionHtml());
        h.push('<div class="rmd-vote-bar">');
        h.push('<button type="button" class="rmd-vote-btn rmd-vote-include" data-rmd-vote="include"' + (st.busy ? " disabled" : "") + '>Include</button>');
        h.push('<button type="button" class="rmd-vote-btn rmd-vote-uncertain" data-rmd-vote="uncertain"' + (st.busy ? " disabled" : "") + '>Uncertain</button>');
        h.push('<button type="button" class="rmd-vote-btn rmd-vote-exclude" data-rmd-vote="exclude"' + (st.busy ? " disabled" : "") + '>Exclude</button>');
        h.push('</div>');
        if (!(st.votes && st.votes.solo)) h.push('<p class="rmd-muted">Your vote is independent. The other reviewer cannot see it until you both decide.</p>');
      }
    } else if (!canVote) {
      h.push('<p class="rmd-muted">Viewers see outcomes only, not votes.</p>');
    }

    h.push('<div class="rmd-card-actions">');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="screen-skip">Skip to Next</button>');
    h.push('</div>');
    h.push('</div>');
    return h.join("\n");
  }

  function render(container) {
    var store = SMD.store;
    var project = store ? store.getActiveProject() : null;
    if (!project) {
      container.innerHTML = '<div class="rmd-empty-state"><h3>No project selected</h3><p>Open a project to screen its records.</p><button type="button" class="rmd-btn rmd-btn-primary" data-rmd="to-projects">Go to Projects</button></div>';
      var toP = container.querySelector('[data-rmd="to-projects"]');
      if (toP) toP.onclick = function () { SMD.navigate("projects"); };
      return;
    }
    if (st.projectId !== project.id) {
      var prevSaved = readScreenResume(project.id);
      st.projectId = project.id;
      st.loaded = false;
      st.loading = false;
      st.error = null;
      st.records = [];
      st.reports = [];
      st.reasons = [];
      st.dupRemoved = {};
      st.currentId = (prevSaved && prevSaved.currentId) || null;
      st.stage = (prevSaved && prevSaved.stage === "full_text") ? "full_text" : "title_abstract";
      st.votes = null;
      st.seen = (prevSaved && prevSaved.seen && typeof prevSaved.seen === "object") ? prevSaved.seen : {};
      st.filter = "all";
      st.reasonFor = null;
      st.voteError = null;
      st.announce = "";
    }
    if (!st.loaded && !st.loading) {
      container.innerHTML = '<div class="rmd-p2-screen">' + p2().loadingHtml("Loading screening queue") + '</div>';
      load(container);
      return;
    }

    var role = project.role || "owner";
    var items = filteredItems();
    var allItems = queueItems();
    var item = currentItem();
    var idx = -1;
    for (var i = 0; i < allItems.length; i++) {
      if (item && allItems[i].id === item.id) { idx = i; break; }
    }
    var todoCount = 0;
    var incCount = 0;
    var excCount = 0;
    var uncCount = 0;
    for (var t = 0; t < allItems.length; t++) {
      var oc = st.seen[itemKey(st.stage, allItems[t].id)];
      if (!isDecisionDone(oc)) todoCount++;
      if (oc === "include") incCount++;
      else if (oc === "exclude") excCount++;
      else if (oc === "uncertain") uncCount++;
    }

    var h = [];
    h.push('<div class="rmd-studies-screen">');
    h.push('<div class="rmd-studies-topbar">');
    h.push('<div class="rmd-topbar-left"><div class="rmd-topbar-proj-info">');
    h.push('<h2 class="rmd-topbar-proj-title">Screening</h2>');
    h.push('<span class="rmd-badge rmd-badge-soft">' + esc(project.title) + '</span>');
    h.push('</div></div>');
    h.push('<div class="rmd-topbar-actions">');
    h.push('<button type="button" class="rmd-chip' + (st.stage === "title_abstract" ? " rmd-chip-active" : "") + '" data-rmd-stage="title_abstract">Title &amp; Abstract</button>');
    h.push('<button type="button" class="rmd-chip' + (st.stage === "full_text" ? " rmd-chip-active" : "") + '" data-rmd-stage="full_text">Full Text</button>');
    h.push('</div></div>');

    if (st.error) h.push('<div style="padding:12px 16px">' + p2().errHtml(st.error, "screen-retry") + '</div>');

    h.push('<div class="rmd-phone-seg" role="tablist">');
    h.push('<button type="button" class="rmd-seg-btn' + (st.phoneView === "queue" ? " rmd-seg-active" : "") + '" data-rmd-screen-view="queue">Queue (' + allItems.length + ')</button>');
    h.push('<button type="button" class="rmd-seg-btn' + (st.phoneView === "current" ? " rmd-seg-active" : "") + '" data-rmd-screen-view="current">Screen Item</button>');
    h.push('</div>');

    h.push('<div class="rmd-split-layout">');

    // Queue pane
    h.push('<div class="rmd-pane-left' + (st.phoneView !== "queue" ? " rmd-phone-hidden" : "") + '">');
    h.push('<div class="rmd-pane-header"><div class="rmd-filter-tabs">');
    h.push('<button type="button" class="rmd-chip' + (st.filter === "all" ? " rmd-chip-active" : "") + '" data-rmd-screen-filter="all">All (' + allItems.length + ')</button>');
    h.push('<button type="button" class="rmd-chip' + (st.filter === "todo" ? " rmd-chip-active" : "") + '" data-rmd-screen-filter="todo">To Do (' + todoCount + ')</button>');
    h.push('<button type="button" class="rmd-chip' + (st.filter === "done" ? " rmd-chip-active" : "") + '" data-rmd-screen-filter="done">Decided (' + (allItems.length - todoCount) + ')</button>');
    h.push('</div></div>');
    if (st.loading) h.push(p2().loadingHtml("Loading screening queue"));
    if (!items.length && st.loaded && !st.loading) {
      h.push('<div class="rmd-empty-state"><h3>' + (allItems.length ? "Nothing matches this filter" : "Queue is empty") + '</h3>');
      h.push('<p>' + (allItems.length ? "Switch the filter to see the rest of the queue." : (st.stage === "title_abstract" ? "Run a search or import references first." : "No reports sought yet. Include records at title/abstract to seek their full text.")) + '</p>');
      if (allItems.length) {
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-screen-filter="all">Show all items</button>');
      } else if (st.stage === "title_abstract") {
        h.push('<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="to-search">Go to Search</button>');
      } else {
        h.push('<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="to-ta-stage">Back to Title &amp; Abstract</button>');
      }
      h.push('</div>');
    }
    if (allItems.length > 0 && todoCount === 0 && st.loaded && !st.loading) {
      var isAllExcluded = incCount === 0 && uncCount === 0 && excCount === allItems.length;
      h.push('<div class="rmd-banner ' + (isAllExcluded ? 'rmd-banner-warn' : 'rmd-banner-info') + '" style="margin:8px 12px;" data-rmd="screen-complete-summary" role="status">');
      if (isAllExcluded) {
        h.push('<strong>All ' + allItems.length + ' records excluded.</strong> Review your criteria or broaden your search before moving on.');
        h.push('<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;"><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="to-search">Go to Search</button><button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-screen-filter="all">Review decisions</button></div>');
      } else {
        h.push('<strong>All ' + allItems.length + ' items decided</strong> (' + incCount + ' included, ' + excCount + ' excluded' + (uncCount ? ', ' + uncCount + ' uncertain' : '') + ').');
        if (st.stage === "title_abstract" && incCount > 0) {
          h.push('<div style="margin-top:6px;"><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="to-ft-stage">Open Full Text</button></div>');
        }
      }
      h.push('</div>');
    }
    h.push('<div role="list">');
    for (var q = 0; q < items.length; q++) {
      var it = items[q];
      var rec = it.record || {};
      var sel = item && it.id === item.id;
      var outcome = st.seen[itemKey(st.stage, it.id)];
      h.push('<button type="button" class="rmd-row-btn' + (sel ? " rmd-row-selected" : "") + '" data-rmd-item="' + esc(it.id) + '" role="listitem">');
      h.push('<span class="rmd-row-title">' + esc(rec.title || "Untitled record") + '</span>');
      h.push('<span class="rmd-row-meta">' + (rec.year ? rec.year + " · " : "") + esc(rec.source || "") + (it.report ? " · " + esc(it.report.status) : "") + " " + outcomeBadge(outcome) + '</span>');
      h.push('</button>');
    }
    h.push('</div></div>');

    // Detail pane
    h.push('<div class="rmd-pane-right' + (st.phoneView !== "current" ? " rmd-phone-hidden" : "") + '">');
    if (item) {
      h.push('<p class="rmd-progress-line"><span>Item ' + (idx + 1) + ' of ' + allItems.length + '</span><span>' + (st.stage === "title_abstract" ? "Title &amp; abstract stage" : "Full-text stage") + '</span></p>');
      h.push(renderItemDetail(item, role));
    } else if (st.loaded && !st.loading) {
      h.push('    <div class="rmd-empty-state" data-rmd="screen-empty-detail"><h3>Nothing to screen</h3>');
      h.push('      <p>' + (st.stage === "title_abstract" ? "Run a search or import references to start screening." : "No full-text reports are ready yet. Include records at Title &amp; Abstract first.") + '</p>');
      h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="' + (st.stage === "title_abstract" ? "to-search" : "to-ta-stage") + '">' + (st.stage === "title_abstract" ? "Go to Search" : "Back to Title &amp; Abstract") + '</button>');
      h.push('    </div>');
    }
    h.push('</div>');

    h.push('</div>');
    h.push(renderTeamInviteCard(project, role));
    h.push('</div>');
    container.innerHTML = h.join("\n");
    if (typeof SMD.setStepBannerGateLock === "function") {
      if (!items.length && st.loaded && !st.loading && !allItems.length) {
        SMD.setStepBannerGateLock("screening", {
          blocked: true,
          text: st.stage === "title_abstract" ? "Run a search or import references before screening" : "Include records at Title & Abstract before full-text screening",
          ctaLabel: st.stage === "title_abstract" ? "Fix: Go to Search" : "Fix: Title & Abstract",
          targetTab: st.stage === "title_abstract" ? "search" : "screening",
          fixSel: st.stage === "title_abstract" ? "" : '[data-rmd-stage="title_abstract"]'
        });
      } else {
        SMD.setStepBannerGateLock("screening", { blocked: false });
      }
    }
    bindEvents(container, project);
  }

  function renderTeamInviteCard(project, role) {
    var canInvite = role === "owner" || role === "editor";
    var h = [];
    h.push('<details class="rmd-card" data-rmd="sr-team-invites"' + (st.inviteOpen ? ' open' : '') + ' style="margin:12px 16px 20px;padding:12px;">');
    h.push('  <summary style="cursor:pointer;font-weight:700;font-size:13.5px;color:var(--rmd-ink);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">');
    h.push('    <span>Team &amp; dual-screening invites</span>');
    h.push('    <span class="rmd-badge rmd-badge-soft">Blinded dual review</span>');
    h.push('  </summary>');
    h.push('  <div style="margin-top:10px;display:grid;gap:10px;font-size:12.5px;">');
    h.push('    <p class="rmd-muted" style="margin:0;">Invite a second clinician (reviewer) or adjudicator (editor) so both votes stay blinded until both decide.</p>');
    if (st.inviteNotice) {
      h.push('    <div class="rmd-banner ' + (st.inviteNoticeKind === "warn" ? 'rmd-banner-warn' : 'rmd-banner-info') + '" role="status">' + esc(st.inviteNotice) + '</div>');
    }
    if (canInvite && project && project.id) {
      h.push('    <div style="display:grid;gap:6px;">');
      h.push('      <label style="font-weight:600;color:var(--rmd-ink);">Colleague email<input type="email" id="rmd_sr_inv_email" class="rmd-input" placeholder="colleague@hospital.org" value="' + esc(st.inviteEmail) + '" style="width:100%;margin-top:3px;min-height:40px;"></label>');
      h.push('      <div style="display:grid;gap:8px;">');
      h.push('        <select id="rmd_sr_inv_role" class="rmd-input" aria-label="Invite role" style="width:100%;min-height:42px;">');
      h.push('          <option value="reviewer"' + (st.inviteRole === "reviewer" ? ' selected' : '') + '>Reviewer (dual screen)</option>');
      h.push('          <option value="editor"' + (st.inviteRole === "editor" ? ' selected' : '') + '>Editor (adjudicator)</option>');
      h.push('          <option value="analyst"' + (st.inviteRole === "analyst" ? ' selected' : '') + '>Analyst</option>');
      h.push('          <option value="viewer"' + (st.inviteRole === "viewer" ? ' selected' : '') + '>Viewer (read-only)</option>');
      h.push('        </select>');
      h.push('        <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="sr-create-invite"' + (st.inviteBusy ? ' disabled' : '') + ' style="width:100%;min-height:42px;">' + (st.inviteBusy ? 'Creating...' : 'Create invite') + '</button>');
      h.push('      </div>');
      if (st.inviteLastToken) {
        var shownTok = st.inviteRevealToken ? st.inviteLastToken : (st.inviteLastToken.slice(0, 6) + "••••••••[hidden]");
        h.push('      <div style="padding:8px 10px;border:1px solid var(--rmd-line);border-radius:8px;background:var(--rmd-bg,#f7f4ec);display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;">');
        h.push('        <span style="font-family:monospace;font-size:11.5px;overflow-wrap:anywhere;">Token: ' + esc(shownTok) + '</span>');
        h.push('        <span style="display:flex;gap:6px;">');
        h.push('          <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sr-toggle-token">' + (st.inviteRevealToken ? 'Hide' : 'Reveal') + '</button>');
        h.push('          <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sr-copy-token">Copy</button>');
        h.push('        </span>');
        h.push('      </div>');
      }
      h.push('    </div>');
      h.push('    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">');
      h.push('      <span class="rmd-muted">' + (st.inviteList.length ? (st.inviteList.length + ' invite(s) listed') : 'Load sent invites to check status.') + '</span>');
      h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sr-refresh-invites">Refresh list</button>');
      h.push('    </div>');
      if (st.inviteList.length) {
        h.push('    <div style="display:grid;gap:4px;">');
        for (var ii = 0; ii < Math.min(5, st.inviteList.length); ii++) {
          var iv = st.inviteList[ii];
          h.push('      <div style="display:flex;justify-content:space-between;gap:8px;padding:6px 8px;border:1px solid var(--rmd-line);border-radius:6px;background:#fff;font-size:11.5px;flex-wrap:wrap;">');
          h.push('        <span style="overflow-wrap:anywhere;"><strong>' + esc(iv.email || "colleague") + '</strong> (' + esc(iv.role || "reviewer") + ')</span>');
          h.push('        <span class="rmd-badge rmd-badge-neutral">' + esc(iv.status || "pending") + '</span>');
          h.push('      </div>');
        }
        h.push('    </div>');
      }
    }
    h.push('    <div style="border-top:1px solid var(--rmd-line);padding-top:8px;display:grid;gap:6px;">');
    h.push('      <label style="font-weight:600;color:var(--rmd-ink);">Have an invite token? Join a review<input type="password" id="rmd_sr_accept_token" class="rmd-input" placeholder="Paste invite token" value="' + esc(st.acceptTokenInput) + '" style="width:100%;margin-top:3px;min-height:40px;" autocomplete="off"></label>');
    h.push('      <div><button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sr-accept-invite"' + (st.acceptBusy ? ' disabled' : '') + ' style="min-height:40px;">' + (st.acceptBusy ? 'Joining...' : 'Accept invite &amp; join') + '</button></div>');
    h.push('    </div>');
    h.push('  </div>');
    h.push('</details>');
    return h.join("\n");
  }

  function bindEvents(container, project) {
    function on(sel, fn) {
      var els = container.querySelectorAll(sel);
      for (var i = 0; i < els.length; i++) els[i].onclick = fn;
    }
    on('[data-rmd="to-projects"]', function () { SMD.navigate("projects"); });
    on('[data-rmd="to-search"]', function () { SMD.navigate("search", {}); });
    on('[data-rmd="to-conflicts"]', function () { SMD.navigate("conflicts", {}); });
    on('[data-rmd="screen-retry"]', function () { st.loaded = false; render(container); });
    on('[data-rmd="to-ta-stage"]', function () {
      st.stage = "title_abstract";
      st.currentId = null;
      st.reasonFor = null;
      st.voteError = null;
      st.announce = "";
      var taItems = queueItems();
      st.currentId = taItems.length ? taItems[0].id : null;
      saveScreenResume();
      render(container);
      if (st.currentId) loadVotes(container);
    });
    on('[data-rmd="to-ft-stage"]', function () {
      st.stage = "full_text";
      st.currentId = null;
      st.reasonFor = null;
      st.voteError = null;
      st.announce = "";
      var ftItems = queueItems();
      st.currentId = ftItems.length ? ftItems[0].id : null;
      saveScreenResume();
      render(container);
      if (st.currentId) loadVotes(container);
    });
    on('[data-rmd="screen-skip"]', function () { advance(container); });
    on('[data-rmd="vote-cancel-reason"]', function () { st.reasonFor = null; render(container); });

    var stageBtns = container.querySelectorAll("[data-rmd-stage]");
    for (var s = 0; s < stageBtns.length; s++) {
      stageBtns[s].onclick = function () {
        var stage = this.getAttribute("data-rmd-stage");
        if (stage === st.stage) return;
        st.stage = stage;
        st.currentId = null;
        st.votes = null;
        st.reasonFor = null;
        st.voteError = null;
        st.suggestion = null;
        st.announce = "";
        /* Reports are created by title and abstract votes, so fetch them now. */
        if (stage === "full_text") {
          saveScreenResume();
          load(container);
          render(container);
          return;
        }
        var items = queueItems();
        st.currentId = items.length ? items[0].id : null;
        st.votesLoading = !!st.currentId;
        saveScreenResume();
        render(container);
        if (st.currentId) loadVotes(container);
      };
    }

    var viewBtns = container.querySelectorAll("[data-rmd-screen-view]");
    for (var v = 0; v < viewBtns.length; v++) {
      viewBtns[v].onclick = function () {
        st.phoneView = this.getAttribute("data-rmd-screen-view");
        render(container);
      };
    }

    var filterBtns = container.querySelectorAll("[data-rmd-screen-filter]");
    for (var f = 0; f < filterBtns.length; f++) {
      filterBtns[f].onclick = function () {
        st.filter = this.getAttribute("data-rmd-screen-filter");
        render(container);
      };
    }

    var itemBtns = container.querySelectorAll("[data-rmd-item]");
    for (var i = 0; i < itemBtns.length; i++) {
      itemBtns[i].onclick = function () {
        st.announce = "";
        selectItem(container, this.getAttribute("data-rmd-item"));
      };
    }

    var voteBtns = container.querySelectorAll("[data-rmd-vote]");
    for (var b = 0; b < voteBtns.length; b++) {
      voteBtns[b].onclick = function () {
        var decision = this.getAttribute("data-rmd-vote");
        if (decision === "exclude") {
          st.reasonFor = "exclude";
          render(container);
        } else {
          submitVote(container, decision, null);
        }
      };
    }

    var reasonBtns = container.querySelectorAll("[data-rmd-reason]");
    for (var r = 0; r < reasonBtns.length; r++) {
      reasonBtns[r].onclick = function () {
        submitVote(container, "exclude", this.getAttribute("data-rmd-reason"));
      };
    }

    if (st.ai) {
      SMD.ai.bind(container, st.ai, {
        pid: project.id, task: "screening", label: "screening suggestion",
        request: function () {
          var it = currentItem();
          var rid = (it && it.record && it.record.id) || (it && it.id) || "";
          return SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(project.id) + "/records/" + encodeURIComponent(rid) + "/screening-suggestions", {});
        },
        apply: function (draft) {
          var sug = (draft && draft.suggestion) || draft;
          if (sug && sug.decision) { st.suggestion = sug; return ["suggestion"]; }
          return [];
        },
        render: function () { render(container); }
      });
    }

    var invDetails = container.querySelector('[data-rmd="sr-team-invites"]');
    if (invDetails) {
      invDetails.ontoggle = function () { st.inviteOpen = !!this.open; };
    }
    on('[data-rmd="sr-create-invite"]', function () {
      var emEl = container.querySelector("#rmd_sr_inv_email");
      var rlEl = container.querySelector("#rmd_sr_inv_role");
      st.inviteEmail = emEl ? String(emEl.value || "").trim() : "";
      st.inviteRole = rlEl ? String(rlEl.value || "reviewer") : "reviewer";
      st.inviteOpen = true;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(st.inviteEmail)) {
        st.inviteNotice = "Enter a valid colleague email address first.";
        st.inviteNoticeKind = "warn";
        render(container);
        return;
      }
      st.inviteBusy = true;
      st.inviteNotice = "";
      render(container);
      SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(project.id) + "/invitations", {
        email: st.inviteEmail, role: st.inviteRole, expiresInDays: 14
      }).then(function (data) {
        st.inviteBusy = false;
        st.inviteLastToken = (data && data.token) || "";
        st.inviteRevealToken = false;
        if (data && data.invitation) st.inviteList = [data.invitation].concat(st.inviteList);
        st.inviteNotice = "Invite created (token hidden for privacy). Tap Copy and share it directly with your colleague.";
        st.inviteNoticeKind = "info";
        render(container);
      }, function () {
        st.inviteBusy = false;
        st.inviteNotice = "Could not create the invite right now. Check your connection and sign in, then try again.";
        st.inviteNoticeKind = "warn";
        render(container);
      });
    });
    on('[data-rmd="sr-toggle-token"]', function () {
      st.inviteOpen = true;
      st.inviteRevealToken = !st.inviteRevealToken;
      render(container);
    });
    on('[data-rmd="sr-copy-token"]', function () {
      st.inviteOpen = true;
      if (st.inviteLastToken && G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText) {
        G.navigator.clipboard.writeText(st.inviteLastToken).catch(function () {});
      }
      st.inviteNotice = "Token copied to clipboard (kept hidden on screen).";
      st.inviteNoticeKind = "info";
      render(container);
    });
    on('[data-rmd="sr-refresh-invites"]', function () {
      st.inviteOpen = true;
      SMD.api.request("GET", "/v1/projects/" + encodeURIComponent(project.id) + "/invitations").then(function (data) {
        st.inviteList = (data && data.invitations) || [];
        st.inviteNotice = st.inviteList.length ? ("Loaded " + st.inviteList.length + " invite(s).") : "No invitations sent yet for this project.";
        st.inviteNoticeKind = "info";
        render(container);
      }, function () {
        st.inviteNotice = "Could not load invitations right now. Check your connection and retry.";
        st.inviteNoticeKind = "warn";
        render(container);
      });
    });
    on('[data-rmd="sr-accept-invite"]', function () {
      var tokEl = container.querySelector("#rmd_sr_accept_token");
      st.acceptTokenInput = tokEl ? String(tokEl.value || "").trim() : "";
      st.inviteOpen = true;
      if (st.acceptTokenInput.length < 32) {
        st.inviteNotice = "Paste the full invite token sent by your review owner (at least 32 characters).";
        st.inviteNoticeKind = "warn";
        render(container);
        return;
      }
      st.acceptBusy = true;
      render(container);
      SMD.api.request("POST", "/v1/invitations/accept", { token: st.acceptTokenInput }).then(function (data) {
        st.acceptBusy = false;
        st.acceptTokenInput = "";
        var roleGot = (data && data.membership && data.membership.role) || "reviewer";
        st.inviteNotice = "Joined review as " + roleGot + ". Reloading your blinded queue.";
        st.inviteNoticeKind = "info";
        st.loaded = false;
        render(container);
      }, function () {
        st.acceptBusy = false;
        st.inviteNotice = "That invite token could not be accepted (it may be expired, used, or invalid). Ask the owner for a fresh invite.";
        st.inviteNoticeKind = "warn";
        render(container);
      });
    });
  }

  SMD.screens.screening = {
    render: render,
    invalidate: function (pid) {
      if (!pid || st.projectId === pid) {
        st.loaded = false;
        st.loading = false;
      }
    },
    fetchAllPages: fetchAllPages,
    initLocalWizard: function (records, opts) {
      var o = opts || {};
      st.localMode = true;
      st.localReviewerName = String(o.reviewerName || "Clinician Reviewer").trim();
      st.localReviewer1Email = String(o.reviewer1Email || o.reviewerEmail || "").trim();
      st.localReviewer2Name = String(o.reviewer2Name || "").trim();
      st.localReviewer2Email = String(o.reviewer2Email || "").trim();
      st.localAdjudicatorName = String(o.adjudicatorName || "").trim();
      st.localAdjudicatorEmail = String(o.adjudicatorEmail || "").trim();
      st.localScreeningMode = String(o.screeningMode || (st.localReviewer2Name ? "dual_human_reviewer_with_third_adjudicator" : "single_reviewer_wizard_events_with_automated_ta_prefilter")).trim();
      st.localIsAutomatedLoadTest = Boolean(o.isAutomatedLoadTestProof);
      st.localIsScriptedQa = Boolean(o.isScriptedQaRun || st.localIsAutomatedLoadTest || G.__RMD_QA_E2E_MODE);
      st.localIncludeAllDual = Boolean(o.includeAllRecordsForDualScreening);
      st.localProvenanceMode = String(o.provenanceMode || (st.localIsScriptedQa ? "QA_SIMULATED_AUTHENTICATED_SESSION" : "AUTHENTICATED_CLINICIAN_SESSION"));
      st.localSessionId = String(o.sessionId || ("rmd_scr_sess_" + Date.now()));
      st.localExecutedAt = String(o.executedAt || "").trim();
      st.localSearchExports = Array.isArray(o.searchExports) ? o.searchExports.slice() : [];
      st.localRecords = Array.isArray(records) ? records.map(function (r) { return extendCopy(r); }) : [];
      st.localEvents = [];
      st.localFlaggedIds = [];
      for (var i = 0; i < st.localRecords.length; i++) {
        var row = st.localRecords[i] || {};
        var cs = String(row.consensus_stage || "").toLowerCase();
        var dis = String(row.disagreement || "").toLowerCase() === "yes";
        if (st.localIncludeAllDual || cs === "fulltext_excluded" || cs === "excluded_fulltext" || cs === "included" || dis) {
          st.localFlaggedIds.push(String(row.record_id || row.id || ("REC_" + i)));
        }
      }
      st.localIdx = 0;
      if (st.localContainer) renderLocalWizard(st.localContainer);
      return getLocalWizardSnapshot();
    },
    recordDualHumanScreeningDecision: function (recordId, reviewer1Decision, reviewer2Decision, opts) {
      var o = opts || {};
      var nowIso = new Date().toISOString();
      var ts1 = String(o.reviewer1Timestamp || nowIso).trim();
      var ts2 = String(o.reviewer2Timestamp || nowIso).trim();
      var tsAdj = String(o.adjudicatorTimestamp || o.eventTimestamp || ts2 || ts1).trim();
      var evTs = String(o.eventTimestamp || ts1).trim();
      var r1Name = String(o.reviewer1Name || st.localReviewerName || "Clinician Reviewer 1").trim();
      var r2Name = String(o.reviewer2Name || st.localReviewer2Name || "Clinician Reviewer 2").trim();
      var adjName = String(o.adjudicatorName || st.localAdjudicatorName || "").trim();
      var r1Clean = r1Name.replace(/^Dr\.?\s+/i, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      var r2Clean = r2Name.replace(/^Dr\.?\s+/i, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      var adjClean = adjName.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      var r1Id = String(o.reviewer1Id || ("R1:" + (r1Clean || "Clinician1")));
      var r2Id = String(o.reviewer2Id || ("R2:" + (r2Clean || "Clinician2")));
      var adjId = adjName ? String(o.adjudicatorId || ("Adj:" + adjClean)) : "";
      var normR1 = r1Name.toLowerCase().replace(/\b(dr|prof|mr|ms)\.?\s*/g, "").replace(/[^a-z0-9]/g, "");
      var normR2 = r2Name.toLowerCase().replace(/\b(dr|prof|mr|ms)\.?\s*/g, "").replace(/[^a-z0-9]/g, "");
      var normAdj = adjName.toLowerCase().replace(/\b(dr|prof|mr|ms)\.?\s*/g, "").replace(/[^a-z0-9]/g, "");
      var distinctAdj = Boolean(adjId && normAdj && normAdj !== normR1 && normAdj !== normR2);
      st.localReviewer2Name = r2Name;
      if (o.reviewer2Email) st.localReviewer2Email = String(o.reviewer2Email).trim();
      if (adjName) st.localAdjudicatorName = adjName;
      if (o.adjudicatorEmail) st.localAdjudicatorEmail = String(o.adjudicatorEmail).trim();
      st.localScreeningMode = "dual_human_reviewer_with_third_adjudicator";
      for (var i = 0; i < st.localRecords.length; i++) {
        var row = st.localRecords[i];
        if (String(row.record_id || row.id) !== String(recordId)) continue;
        var d1 = String(reviewer1Decision || row.consensus_stage || "").toLowerCase();
        var d2 = String(reviewer2Decision || row.consensus_stage || "").toLowerCase();
        var isDis = Boolean(String(row.disagreement || "").toLowerCase() === "yes" || (d1 && d2 && d1 !== d2));
        row.disagreement = isDis ? "yes" : "no";
        row.reviewer1_decision = d1;
        row.reviewer2_decision = d2;
        row.reviewer1_id = r1Id;
        row.reviewer2_id = r2Id;
        row.reviewer1_timestamp = ts1;
        row.reviewer2_timestamp = ts2;
        if (o.reason) row.exclusion_reason = String(o.reason);
        row.adjudicator_id = isDis ? adjId : "";
        row.adjudicator_timestamp = (isDis && distinctAdj) ? tsAdj : "";
        if (o.resolutionNote) {
          row.resolution_note = String(o.resolutionNote);
        } else if (isDis && distinctAdj) {
          row.resolution_note = adjName + " (third adjudicator) resolved R1 vs R2 disagreement -> " + String(row.consensus_stage || d1);
        } else if (!isDis) {
          row.resolution_note = "Dual human agreement (" + r1Id + " & " + r2Id + ") -> " + String(row.consensus_stage || d1);
        }
        row.screening_mode = "dual_human_reviewer_with_third_adjudicator";
        st.localEvents.push({
          record_id: String(recordId),
          action: (row.consensus_stage || d1) === "included" ? "include" : ((row.consensus_stage || d1) === "fulltext_excluded" || (row.consensus_stage || d1) === "excluded_fulltext" ? "exclude_ft" : "exclude_ta"),
          consensus_stage: row.consensus_stage || d1,
          reviewer1_id: r1Id,
          reviewer1_decision: d1,
          reviewer1_timestamp: ts1,
          reviewer2_id: r2Id,
          reviewer2_decision: d2,
          reviewer2_timestamp: ts2,
          disagreementAdjudicated: isDis,
          adjudicator_id: isDis ? adjId : "",
          adjudicator_timestamp: (isDis && distinctAdj) ? tsAdj : "",
          timestamp: evTs
        });
        break;
      }
      if (st.localIdx + 1 < st.localFlaggedIds.length) st.localIdx++;
      if (st.localContainer) renderLocalWizard(st.localContainer);
      return getLocalWizardSnapshot();
    },
    recordLocalDecision: function (recordId, decision, reasonStr) {
      var ts = new Date().toISOString();
      var revClean = String(st.localReviewerName || "Clinician Reviewer").trim().replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      var adjClean = String(st.localAdjudicatorName || "").trim().replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      var hasDistinctAdj = Boolean(adjClean && adjClean !== revClean);
      var revId = "R1:Single_Reviewer_" + (revClean || "Clinician");
      for (var i = 0; i < st.localRecords.length; i++) {
        var row = st.localRecords[i];
        if (String(row.record_id || row.id) !== String(recordId)) continue;
        var decNorm = String(decision || row.consensus_stage || "").toLowerCase();
        var isDis = String(row.disagreement || "").toLowerCase() === "yes";
        row.reviewer1_decision = decNorm;
        row.reviewer1_id = revId;
        row.reviewer1_timestamp = ts;
        if (reasonStr) row.exclusion_reason = String(reasonStr);
        row.adjudicator_id = (isDis && hasDistinctAdj) ? ("Adj:" + adjClean) : "";
        if (isDis && !hasDistinctAdj) {
          row.single_reviewer_resolution = true;
        }
        row.screening_mode = "single_reviewer_wizard_events_with_automated_ta_prefilter";
        st.localEvents.push({
          record_id: String(recordId),
          action: decNorm === "included" ? "include" : (decNorm === "fulltext_excluded" ? "exclude_ft" : "exclude_ta"),
          consensus_stage: row.consensus_stage || decNorm,
          disagreementAdjudicated: isDis,
          timestamp: ts
        });
        break;
      }
      if (st.localIdx + 1 < st.localFlaggedIds.length) st.localIdx++;
      if (st.localContainer) renderLocalWizard(st.localContainer);
      return getLocalWizardSnapshot();
    },
    getLocalWizardState: function () {
      return getLocalWizardSnapshot();
    },
    saveLocalWizardProgress: function (storageKey) {
      var key = String(storageKey || "rmd_local_screening_progress_v1");
      var decisionsById = {};
      for (var i = 0; i < st.localRecords.length; i++) {
        var r = st.localRecords[i] || {};
        var rid = String(r.record_id || r.id || "");
        if (rid && (r.reviewer1_timestamp || r.reviewer2_timestamp)) {
          decisionsById[rid] = {
            reviewer1_decision: r.reviewer1_decision || "",
            reviewer2_decision: r.reviewer2_decision || "",
            reviewer1_id: r.reviewer1_id || "",
            reviewer2_id: r.reviewer2_id || "",
            reviewer1_timestamp: r.reviewer1_timestamp || "",
            reviewer2_timestamp: r.reviewer2_timestamp || "",
            adjudicator_id: r.adjudicator_id || "",
            adjudicator_timestamp: r.adjudicator_timestamp || "",
            disagreement: r.disagreement || "no",
            resolution_note: r.resolution_note || "",
            screening_mode: r.screening_mode || ""
          };
        }
      }
      var payload = {
        idx: st.localIdx || 0,
        events: st.localEvents.slice(),
        decisionsById: decisionsById,
        savedAt: new Date().toISOString()
      };
      try {
        if (G && G.localStorage && typeof G.localStorage.setItem === "function") {
          G.localStorage.setItem(key, JSON.stringify(payload));
        }
      } catch (e) {}
      st.localSavedNotice = "Saved progress (" + st.localEvents.length + " reviewed)";
      if (st.localContainer) renderLocalWizard(st.localContainer);
      return payload;
    },
    restoreLocalWizardProgress: function (storageKey) {
      var key = String(storageKey || "rmd_local_screening_progress_v1");
      var raw = null;
      try {
        if (G && G.localStorage && typeof G.localStorage.getItem === "function") {
          raw = G.localStorage.getItem(key);
        }
      } catch (e) { raw = null; }
      if (!raw) return null;
      try {
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        var map = (parsed.decisionsById && typeof parsed.decisionsById === "object") ? parsed.decisionsById : {};
        for (var i = 0; i < st.localRecords.length; i++) {
          var row = st.localRecords[i];
          var rid = String((row && (row.record_id || row.id)) || "");
          if (rid && map[rid]) {
            var d = map[rid];
            row.reviewer1_decision = d.reviewer1_decision;
            row.reviewer2_decision = d.reviewer2_decision;
            row.reviewer1_id = d.reviewer1_id;
            row.reviewer2_id = d.reviewer2_id;
            row.reviewer1_timestamp = d.reviewer1_timestamp;
            row.reviewer2_timestamp = d.reviewer2_timestamp;
            row.adjudicator_id = d.adjudicator_id;
            row.adjudicator_timestamp = d.adjudicator_timestamp;
            row.disagreement = d.disagreement;
            row.resolution_note = d.resolution_note;
            row.screening_mode = d.screening_mode;
          }
        }
        st.localEvents = Array.isArray(parsed.events) ? parsed.events.slice() : [];
        st.localIdx = Math.max(0, Math.min(Number(parsed.idx) || 0, Math.max(0, st.localFlaggedIds.length - 1)));
        st.localSavedNotice = "Restored " + st.localEvents.length + " saved decisions";
        if (st.localContainer) renderLocalWizard(st.localContainer);
        return getLocalWizardSnapshot();
      } catch (eParse) {
        return null;
      }
    },
    mountLocalWizard: function (container, records, opts) {
      st.localContainer = container;
      return SMD.screens.screening.initLocalWizard(records, opts);
    }
  };

  function extendCopy(obj) {
    var out = {};
    var k;
    for (k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k];
    }
    return out;
  }

  function getLocalWizardSnapshot() {
    var taCount = 0;
    var clinTaCount = 0;
    var ftCount = 0;
    var disCount = 0;
    var dualHumanCompletedCount = 0;
    var evById = {};
    var ei;
    for (ei = 0; ei < st.localEvents.length; ei++) evById[st.localEvents[ei].record_id] = true;
    for (var i = 0; i < st.localRecords.length; i++) {
      var r = st.localRecords[i] || {};
      var stg = String(r.consensus_stage || "").toLowerCase();
      var isClin = !!evById[String(r.record_id || r.id)];
      var r1Human = Boolean(r.reviewer1_id && !/automated|prefilter|rule/i.test(String(r.reviewer1_id)) && r.reviewer1_timestamp);
      var r2Human = Boolean(r.reviewer2_id && !/automated|prefilter|rule/i.test(String(r.reviewer2_id)) && r.reviewer2_timestamp);
      if (r1Human && r2Human) dualHumanCompletedCount++;
      if (stg === "title_abstract_excluded" || stg === "excluded_title_abstract") {
        if (isClin) clinTaCount++;
        else taCount++;
      } else if (stg === "fulltext_excluded" || stg === "excluded_fulltext" || stg === "included") {
        ftCount++;
      }
      if (String(r.disagreement || "").toLowerCase() === "yes") disCount++;
    }
    var revCleanSnap = String(st.localReviewerName || "Clinician Reviewer").trim().replace(/^Dr\.?\s+/i, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    var rev2CleanSnap = String(st.localReviewer2Name || "").trim().replace(/^Dr\.?\s+/i, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    var adjCleanSnap = String(st.localAdjudicatorName || "").trim().replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    var normR1Snap = String(st.localReviewerName || "").toLowerCase().replace(/\b(dr|prof|mr|ms)\.?\s*/g, "").replace(/[^a-z0-9]/g, "");
    var normR2Snap = String(st.localReviewer2Name || "").toLowerCase().replace(/\b(dr|prof|mr|ms)\.?\s*/g, "").replace(/[^a-z0-9]/g, "");
    var normAdjSnap = String(st.localAdjudicatorName || "").toLowerCase().replace(/\b(dr|prof|mr|ms)\.?\s*/g, "").replace(/[^a-z0-9]/g, "");
    var hasDualHuman = Boolean(st.localScreeningMode === "dual_human_reviewer_with_third_adjudicator" && rev2CleanSnap && normR2Snap !== normR1Snap);
    var distinctAdj = Boolean(adjCleanSnap && normAdjSnap && normAdjSnap !== normR1Snap && (!hasDualHuman || normAdjSnap !== normR2Snap));
    var adjLabelSnap = distinctAdj ? ("Adj:" + adjCleanSnap) : "";
    var isQaRun = !!st.localIsScriptedQa;
    var revRole = hasDualHuman
      ? ((isQaRun ? "QA-Simulated Independent Reviewer 1" : "Authenticated Independent Reviewer 1") + " (" + st.localEvents.length + " Flagged Decisions: " + ftCount + " Full-Text + " + clinTaCount + " TA)")
      : (isQaRun
        ? ("QA-Simulated Single Reviewer (" + st.localEvents.length + " Decisions Exercised: " + ftCount + " Full-Text + " + clinTaCount + " TA; " + disCount + " Disagreements Adjudicated)")
        : ("Authenticated Single Clinician Reviewer (" + st.localEvents.length + " Decisions Confirmed: " + ftCount + " Full-Text + " + clinTaCount + " TA; " + disCount + " Disagreements Adjudicated)"));
    var reviewersArr = hasDualHuman
      ? [
          { id: "R1:" + (revCleanSnap || "Clinician1"), name: st.localReviewerName, email: st.localReviewer1Email || "", role: revRole },
          { id: "R2:" + rev2CleanSnap, name: st.localReviewer2Name, email: st.localReviewer2Email || "", role: (isQaRun ? "QA-Simulated Independent Reviewer 2" : "Authenticated Independent Reviewer 2") + " (" + st.localEvents.length + " Flagged Decisions: " + ftCount + " Full-Text + " + clinTaCount + " TA)" },
          { id: adjLabelSnap || ("Adj:" + adjCleanSnap), name: st.localAdjudicatorName, email: st.localAdjudicatorEmail || "", role: "Distinct Third Adjudicator (" + disCount + " Disagreements Only)" },
          { id: "RuleEngine_Automated_TA_Prefilter", name: "ResearchMD Automated Title/Abstract Pre-Filter", role: "Automated Pre-Filter (" + taCount + " Straightforward Automated-Only TA Exclusions by Design)" }
        ]
      : [
          { id: "R1:Single_Reviewer_" + (revCleanSnap || "Clinician"), name: st.localReviewerName, role: revRole },
          { id: "R2:Automated_TA_Prefilter_RuleEngine", name: "ResearchMD Automated Title/Abstract Pre-Filter", role: "Automated Pre-Filter (" + taCount + " Automated-Only TA Exclusions by Design)" }
        ];
    var isAutoLoadTest = !!st.localIsAutomatedLoadTest;
    var isQaOrLoadTest = Boolean(isQaRun || isAutoLoadTest);
    var srProductLimitObj = {
      cappedRed: Boolean(taCount > 0 || isQaOrLoadTest),
      liftsSrRedCap: Boolean(!isQaOrLoadTest && taCount === 0 && st.localRecords.length > 0 && dualHumanCompletedCount === st.localRecords.length),
      automationOnlyGreenClaimAllowed: false,
      totalScreened: st.localRecords.length,
      automationOnlyTaCount: isQaOrLoadTest ? st.localRecords.length : taCount,
      dualHumanCompletedCount: isQaOrLoadTest ? 0 : dualHumanCompletedCount,
      genuineDualHumanCompletedCount: isQaOrLoadTest ? 0 : dualHumanCompletedCount,
      simulatedDualHumanCompletedCount: isQaOrLoadTest ? dualHumanCompletedCount : 0,
      simulatedAutomationOnlyTaCount: isQaOrLoadTest ? taCount : 0,
      isQaSimulated: isQaRun,
      isAutomatedLoadTestProof: isAutoLoadTest,
      capReason: isAutoLoadTest ? "automated_load_test_cannot_lift_sr_red_cap" : (isQaRun ? "qa_simulated_cannot_lift_sr_red_cap" : (taCount > 0 ? "automation_only_ta_exclusion_blocks_green" : "")),
      disclosure: "PRISMA 2020 Item 8 disclosure does not make automated-only title/abstract exclusion or automated UI load testing equivalent to independent dual human screening; SR export stays capped at RED unless all screened records complete independent dual human screening in an authenticated session with a distinct third adjudicator for disagreements."
    };
    var prov = {
      isFixtureScreening: isQaOrLoadTest ? true : false,
      isScriptedQaRun: isQaRun,
      isAutomatedLoadTestProof: isAutoLoadTest,
      provenanceMode: st.localProvenanceMode || (isQaOrLoadTest ? "QA_SIMULATED_AUTHENTICATED_SESSION" : "AUTHENTICATED_CLINICIAN_SESSION"),
      screeningModeUsed: hasDualHuman ? "dual_human_reviewer_with_third_adjudicator" : "single_reviewer_wizard_events_with_automated_ta_prefilter",
      taExclusionPolicy: "automated_only_by_design_prisma_item_8",
      requiredClinicianScope: "All " + st.localEvents.length + " flagged decisions " + (isQaOrLoadTest ? "exercised in QA/load test" : "confirmed") + " (" + ftCount + " full-text + " + clinTaCount + " TA discrepancies; " + taCount + " automated-only TA exclusions out of " + (taCount + clinTaCount) + " total TA under PRISMA 2020 Item 8)",
      adjudicatorIdentity: adjLabelSnap,
      adjudicatorEmail: distinctAdj ? (st.localAdjudicatorEmail || "") : "",
      distinctAdjudicatorUsed: distinctAdj,
      automationOnlyTaCount: srProductLimitObj.automationOnlyTaCount,
      dualHumanCompletedCount: srProductLimitObj.dualHumanCompletedCount,
      genuineDualHumanCompletedCount: srProductLimitObj.genuineDualHumanCompletedCount,
      simulatedDualHumanCompletedCount: srProductLimitObj.simulatedDualHumanCompletedCount,
      simulatedAutomationOnlyTaCount: srProductLimitObj.simulatedAutomationOnlyTaCount,
      liftsSrRedCap: srProductLimitObj.liftsSrRedCap,
      totalScreenedCount: st.localRecords.length,
      srProductLimitCappedRed: srProductLimitObj.cappedRed,
      srScreeningProductLimit: srProductLimitObj,
      authenticatedSessionId: isQaOrLoadTest ? "" : st.localSessionId,
      qaSimulatedSessionId: isQaOrLoadTest ? st.localSessionId : "",
      authenticatedUser: isQaOrLoadTest ? "" : st.localReviewerName,
      reviewers: reviewersArr,
      clinicianWizardEvents: st.localEvents.slice()
    };
    if (SMD.gates && typeof SMD.gates.deriveScreeningProvenance === "function") {
      prov.derivedProvenance = SMD.gates.deriveScreeningProvenance(st.localRecords, prov, st.localExecutedAt || null);
    }
    var derivedPrisma = (SMD.datasetEngine && typeof SMD.datasetEngine.computePrismaFromRecords === "function")
      ? SMD.datasetEngine.computePrismaFromRecords(st.localSearchExports, st.localRecords)
      : null;
    if (derivedPrisma) {
      derivedPrisma.crossSourceDuplicatesRemoved = derivedPrisma.derivedCrossSourceDuplicatesCount != null ? derivedPrisma.derivedCrossSourceDuplicatesCount : derivedPrisma.duplicatesRemoved;
      derivedPrisma.crossSourceDuplicatePairs = Array.isArray(derivedPrisma.crossSourceDuplicatePairs) ? derivedPrisma.crossSourceDuplicatePairs : [];
      derivedPrisma.databaseToRegisterOverlapCount = derivedPrisma.databaseToRegisterOverlapCount || 0;
      derivedPrisma.recordsExcludedTitleAbstract = derivedPrisma.recordsExcluded;
      derivedPrisma.automatedOnlyTaExcluded = taCount;
      derivedPrisma.clinicianTaExcluded = clinTaCount;
      derivedPrisma.equations = {
        identifiedCheck: derivedPrisma.recordsFromDatabases + " (databases) + " + derivedPrisma.recordsFromRegisters + " (registers) = " + derivedPrisma.recordsIdentified,
        dedupCheck: derivedPrisma.recordsIdentified + " (identified) - " + derivedPrisma.duplicatesRemoved + " (cross-source duplicates removed) = " + derivedPrisma.recordsScreened + " (screened)",
        taScreenCheck: derivedPrisma.recordsScreened + " (screened) - " + derivedPrisma.recordsExcluded + " (TA excluded) = " + derivedPrisma.reportsAssessed + " (full-text assessed)",
        fullTextCheck: derivedPrisma.reportsAssessed + " (full-text assessed) - " + derivedPrisma.reportsExcluded + " (full-text excluded) = " + derivedPrisma.studiesIncluded + " (studies included)"
      };
      derivedPrisma.arithmeticClosed = Boolean(
        (derivedPrisma.recordsFromDatabases + derivedPrisma.recordsFromRegisters === derivedPrisma.recordsIdentified) &&
        (derivedPrisma.recordsIdentified - derivedPrisma.duplicatesRemoved === derivedPrisma.recordsScreened) &&
        (derivedPrisma.recordsScreened - derivedPrisma.recordsExcluded === derivedPrisma.reportsAssessed) &&
        (derivedPrisma.reportsAssessed - derivedPrisma.reportsExcluded === derivedPrisma.studiesIncluded)
      );
    }
    return {
      records: st.localRecords.slice(),
      flaggedIds: st.localFlaggedIds.slice(),
      currentIndex: st.localIdx,
      eventsCount: st.localEvents.length,
      screeningProvenance: prov,
      derivedPrisma: derivedPrisma
    };
  }

  function renderLocalWizard(container) {
    if (!container) return;
    var snap = getLocalWizardSnapshot();
    var totalQueue = snap.flaggedIds.length;
    var curIdx = Math.max(0, Math.min(snap.currentIndex, Math.max(0, totalQueue - 1)));
    var curId = snap.flaggedIds[curIdx] || "";
    var curRec = null;
    for (var i = 0; i < snap.records.length; i++) {
      if (String(snap.records[i].record_id || snap.records[i].id) === String(curId)) { curRec = snap.records[i]; break; }
    }
    var doneCount = Math.min(snap.eventsCount, totalQueue);
    var pctDone = totalQueue > 0 ? Math.round((doneCount / totalQueue) * 100) : 0;
    var remaining = Math.max(0, totalQueue - doneCount);
    var isDualMode = st.localScreeningMode === "dual_human_reviewer_with_third_adjudicator";
    var h = [];
    h.push('<div class="rmd-local-scr-wizard" data-rmd-local-scr="1" style="box-sizing:border-box;width:100%;max-width:390px;padding:12px;border:1px solid var(--rmd-line,#CBD5E1);border-radius:10px;background:#FFFFFF;display:grid;gap:8px;overflow-x:hidden;">');
    h.push('  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">');
    h.push('    <span style="font:700 13.5px/1.3 sans-serif;color:#0F172A;">Screening Queue: ' + esc(doneCount) + ' / ' + esc(totalQueue) + ' (' + esc(pctDone) + '%)</span>');
    h.push('    <span style="font:600 11px/1.2 sans-serif;padding:3px 7px;border-radius:999px;background:#E0F2FE;color:#0369A1;">' + esc(isDualMode ? "Dual Human + 3rd Adj" : "Single Reviewer") + '</span>');
    h.push('  </div>');
    h.push('  <div style="width:100%;height:8px;background:#E2E8F0;border-radius:999px;overflow:hidden;"><div style="width:' + esc(pctDone) + '%;height:100%;background:#059669;"></div></div>');
    h.push('  <div style="font:500 11.5px/1.2 sans-serif;color:#475569;">' + esc(remaining) + ' remaining &middot; Item ' + esc(totalQueue ? (curIdx + 1) : 0) + ' of ' + esc(totalQueue) + (st.localSavedNotice ? (' &middot; ' + esc(st.localSavedNotice)) : '') + '</div>');
    h.push('  <label style="font:500 12px/1.3 sans-serif;box-sizing:border-box;width:100%;">Reviewer Name <input type="text" id="rmd_scr_reviewer_name" value="' + esc(st.localReviewerName) + '" style="box-sizing:border-box;width:100%;margin-top:4px;padding:8px;min-height:40px;border:1px solid #CBD5E1;border-radius:6px;"></label>');
    if (curRec && snap.eventsCount < totalQueue) {
      h.push('  <div style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;background:#F8FAFC;font-size:12.5px;overflow-wrap:anywhere;">');
      h.push('    <div><strong>Record ID:</strong> ' + esc(curRec.record_id) + (String(curRec.disagreement || "").toLowerCase() === "yes" ? ' <span style="color:#B45309;font-weight:700;">[Disagreement - 3rd Adj]</span>' : '') + '</div>');
      h.push('    <div style="margin-top:4px;">' + esc(curRec.citation || curRec.title || "") + '</div>');
      if (curRec.exclusion_reason) h.push('    <div style="margin-top:4px;color:#475569;"><strong>Note:</strong> ' + esc(curRec.exclusion_reason) + '</div>');
      h.push('  </div>');
      h.push('  <div style="display:flex;gap:6px;flex-wrap:wrap;">');
      h.push('    <button type="button" data-rmd-local-decide="included" style="box-sizing:border-box;flex:1 1 100px;min-height:46px;padding:10px 8px;border-radius:8px;background:#065F46;color:#FFF;border:0;font-weight:600;font-size:12.5px;cursor:pointer;">Include</button>');
      h.push('    <button type="button" data-rmd-local-decide="excluded_title_abstract" style="box-sizing:border-box;flex:1 1 100px;min-height:46px;padding:10px 8px;border-radius:8px;background:#B45309;color:#FFF;border:0;font-weight:600;font-size:12.5px;cursor:pointer;">Exclude (TA)</button>');
      h.push('    <button type="button" data-rmd-local-decide="fulltext_excluded" style="box-sizing:border-box;flex:1 1 100px;min-height:46px;padding:10px 8px;border-radius:8px;background:#991B1B;color:#FFF;border:0;font-weight:600;font-size:12.5px;cursor:pointer;">Exclude (FT)</button>');
      h.push('  </div>');
    } else {
      h.push('  <div style="color:#065F46;font-weight:600;font-size:13px;">All ' + esc(totalQueue) + ' records completed (' + esc(snap.eventsCount) + ' timestamped events).</div>');
    }
    h.push('  <div style="display:flex;gap:6px;flex-wrap:wrap;">');
    h.push('    <button type="button" data-rmd-local-prev="1" style="box-sizing:border-box;flex:1;min-height:46px;padding:8px 6px;border-radius:8px;background:#F1F5F9;color:#0F172A;border:1px solid #CBD5E1;font-weight:600;font-size:12px;cursor:pointer;">Prev</button>');
    h.push('    <button type="button" data-rmd-local-save="1" style="box-sizing:border-box;flex:1.4;min-height:46px;padding:8px 6px;border-radius:8px;background:#EEF2FF;color:#1D4ED8;border:1px solid #BFDBFE;font-weight:600;font-size:12px;cursor:pointer;">Save &amp; Resume Later</button>');
    h.push('    <button type="button" data-rmd-local-next="1" style="box-sizing:border-box;flex:1;min-height:46px;padding:8px 6px;border-radius:8px;background:#F1F5F9;color:#0F172A;border:1px solid #CBD5E1;font-weight:600;font-size:12px;cursor:pointer;">Next Unreviewed</button>');
    h.push('  </div>');
    h.push('</div>');
    container.innerHTML = h.join("\n");
    var revEl = container.querySelector("#rmd_scr_reviewer_name");
    if (revEl) revEl.onchange = function () { st.localReviewerName = String(this.value || "").trim() || st.localReviewerName; };
    var decBtns = container.querySelectorAll("[data-rmd-local-decide]");
    for (var bi = 0; bi < decBtns.length; bi++) {
      decBtns[bi].onclick = function () {
        var rInput = container.querySelector("#rmd_scr_reviewer_name");
        if (rInput && rInput.value.trim()) st.localReviewerName = rInput.value.trim();
        var attrDec = this.getAttribute("data-rmd-local-decide");
        if (isDualMode) {
          SMD.screens.screening.recordDualHumanScreeningDecision(curId, attrDec, attrDec, { reason: curRec && curRec.exclusion_reason });
        } else {
          SMD.screens.screening.recordLocalDecision(curId, attrDec, curRec && curRec.exclusion_reason);
        }
      };
    }
    var prevBtn = container.querySelector("[data-rmd-local-prev]");
    if (prevBtn) prevBtn.onclick = function () {
      if (st.localIdx > 0) st.localIdx--;
      renderLocalWizard(container);
    };
    var nextBtn = container.querySelector("[data-rmd-local-next]");
    if (nextBtn) nextBtn.onclick = function () {
      if (st.localIdx + 1 < st.localFlaggedIds.length) st.localIdx++;
      renderLocalWizard(container);
    };
    var saveBtn = container.querySelector("[data-rmd-local-save]");
    if (saveBtn) saveBtn.onclick = function () {
      SMD.screens.screening.saveLocalWizardProgress();
    };
  }

})(typeof window !== "undefined" ? window : globalThis);