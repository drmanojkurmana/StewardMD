/* StewardMD - ResearchMD Projects Screen (window.SMD_RESEARCH.screens.projects).
 * ES5 only, buildless, mobile-first.
 * Handles project listing, creation, selection, and deletion.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};

  var esc = (SMD.esc) || function (s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  function validateProjectTitle(title, opts) {
    var t = String(title || "").trim();
    if (!t || t.length > 180) {
      return {
        code: "blank",
        message: (opts && opts.blankMessage) || 'Please enter a project title (for example, "SGLT2 Inhibitors in Heart Failure"). You can rename it anytime.'
      };
    }
    var isJunk = t.length < 4 || /(.)\1{4,}/.test(t) || /^(.)\1{2,}$/i.test(t) || /^(test|demo|sample|example|placeholder|asdf|qwerty|abc|abcde|xyz|title|project|study|\d+)$/i.test(t);
    if (isJunk) {
      return {
        code: "junk",
        message: "This title looks like a placeholder or typo. Use your real study topic (at least a few clear words) so your checklist and manuscript match."
      };
    }
    return null;
  }

  var showCreateModal = false;
  var createBusy = false;
  var startChoice = null;
  var renamePid = "";
  var renameBusy = false;
  var startBusy = false;
  var phase1RouteResult = null;
  var phase1SelectedStudyType = "";
  var pilotInviteOpen = false;
  var pilotInviteRole = "pg_thesis_resident";
  var pilotInviteObj = null;
  var pilotInviteReveal = false;
  var pilotInviteNotice = "";

  var START_CHOICES = [
    {
      key: "topic",
      title: "Find a thesis topic",
      eg: "Answer a few short questions. Get 3 to 5 feasible topics, with real papers checked.",
      studyType: "Thesis topic search",
      defaultTitle: "My thesis project",
      firstScreen: "topic"
    },
    {
      key: "thesis",
      title: "Turn my thesis into a journal paper",
      eg: "Upload your MD/MS/DNB thesis; we shape it into a journal article.",
      studyType: "Thesis to Journal Article",
      defaultTitle: "My journal article",
      firstScreen: "thesis"
    },
    {
      key: "masterchart",
      title: "Analyse my thesis data (master chart)",
      eg: "Upload your Excel master chart; we pick the right tests and write Table 1 and the results",
      studyType: "Original Study (Master Chart)",
      defaultTitle: "My master chart study",
      firstScreen: "masterchart"
    },
    {
      key: "sr",
      title: "Combine many studies into one answer",
      eg: "A systematic review and meta-analysis. Example: does BCG prevent tuberculosis?",
      studyType: "Systematic Review & Meta-Analysis",
      defaultTitle: "My systematic review",
      firstScreen: "studies"
    },
    {
      key: "case",
      title: "Write up an interesting patient",
      eg: "A case report. Example: a rare reaction to a common drug.",
      studyType: "Case Report",
      defaultTitle: "My case report",
      firstScreen: "casefile"
    },
    {
      key: "case-series",
      title: "Case series (a few patients with the same condition)",
      eg: "A few patients with the same condition. Example: five cases of zinc phosphide poisoning.",
      studyType: "Case series",
      defaultTitle: "My case series",
      firstScreen: "casefile"
    },
    {
      key: "case-control",
      title: "Compare people with a condition and people without it",
      eg: "A case-control study. Example: diet in people who had a heart attack and people who did not.",
      studyType: "Case-control study",
      defaultTitle: "My case-control study",
      firstScreen: "plan"
    },
    {
      key: "cohort",
      title: "Follow a group of patients over time",
      eg: "A cohort study. Example: kidney function a year after a new clinic pathway.",
      studyType: "Cohort study",
      defaultTitle: "My cohort study",
      firstScreen: "plan"
    },
    {
      key: "trial",
      title: "Plan a clinical trial",
      eg: "A trial protocol. Example: testing a new dressing for burns.",
      studyType: "Randomized Controlled Trial",
      defaultTitle: "My trial protocol",
      firstScreen: "plan"
    },
    {
      key: "survey",
      title: "Run a cross-sectional survey",
      eg: "A cross-sectional prevalence or questionnaire study. Example: sleep quality and screen time among medical students.",
      studyType: "Cross-Sectional Survey",
      defaultTitle: "My cross-sectional survey",
      firstScreen: "plan"
    },
    {
      key: "diagnostic",
      title: "Check how good a test is",
      eg: "A diagnostic accuracy study (STARD). Example: serum procalcitonin vs blood culture for neonatal sepsis.",
      studyType: "Diagnostic Accuracy Study",
      defaultTitle: "My diagnostic accuracy study",
      firstScreen: "plan"
    },
    {
      key: "obs",
      title: "Study patient records or a survey",
      eg: "An observational study. Example: outcomes after a new clinic pathway.",
      studyType: "Observational Study",
      defaultTitle: "My observational study",
      firstScreen: "plan"
    }
  ];

  function createOnServer(payload, onDone, onErr) {
    if (!SMD.api) {
      onErr({ message: "The research API is not available." });
      return;
    }
    SMD.api.request("POST", "/v1/projects", payload).then(function (res) {
      var sp = res && res.project;
      if (!sp || !sp.id) {
        onErr({ message: "The server did not return a project." });
        return;
      }
      if (!sp.researchQuestion && payload && payload.researchQuestion) {
        sp.researchQuestion = String(payload.researchQuestion);
      }
      var store = SMD.store;
      var proj = store.adoptServerProject ? store.adoptServerProject(sp, payload) : sp;
      onDone(proj);
    }).catch(onErr);
  }

  function bannerHtml(err) {
    if (SMD.p2 && SMD.p2.errHtml) return SMD.p2.errHtml(err);
    var msg = (err && err.message) || "Something went wrong.";
    return '<div class="rmd-banner rmd-banner-error" role="alert"><strong>' + esc(msg) + '</strong></div>';
  }

  /* Live BUG-11: rename a project in the store. research-store.js has no
   * rename method, so update the live state object and persist through the
   * store's own save path: setSyncState re-serializes the state unchanged
   * (same value back) and notifies listeners. Only public store APIs. */
  function applyLocalRename(store, pid, title) {
    if (!store || !store.getState) return;
    var st = store.getState();
    if (!st || !Array.isArray(st.projects)) return;
    for (var i = 0; i < st.projects.length; i++) {
      if (st.projects[i] && st.projects[i].id === pid) {
        st.projects[i].title = title;
        st.projects[i].updatedAt = Date.now();
      }
    }
    if (store.setSyncState) store.setSyncState(st.syncState);
  }

  function formatDate(ts) {
    if (!ts) return "";
    try {
      var d = new Date(ts);
      return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
    } catch (e) {
      return "";
    }
  }

  function injectCss() {
    var D = G.document;
    if (!D || D.getElementById("rmdProjectsCss")) return;
    var s = D.createElement("style");
    s.id = "rmdProjectsCss";
    s.textContent = [
      "#researchMD .rmd-proj-tl { margin: 10px 0 2px; padding: 10px 12px; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-fill); }",
      "#researchMD .rmd-proj-tl-head { display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: space-between; font: 500 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-proj-tl-bar { height: 6px; background: var(--rmd-line); border-radius: 999px; overflow: hidden; margin: 8px 0 6px; }",
      "#researchMD .rmd-proj-tl-bar i { display: block; height: 100%; background: var(--rmd-acc); border-radius: 999px; }",
      "#researchMD .rmd-proj-tl-next { margin: 0; font: 400 12.5px/1.45 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-proj-tl-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }",
      "#researchMD .rmd-proj-tl-actions .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-tut-def { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 4px 2px; cursor: pointer; }",
      "#researchMD .rmd-tut-def input[type=checkbox] { width: 20px; height: 20px; accent-color: var(--rmd-acc); }",
      "@media (prefers-reduced-motion: reduce) { #researchMD .rmd-proj-tl-bar i { transition: none; } }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function timelineBlock(pid) {
    var tl = SMD.timeline;
    if (!tl) return "";
    var rec = tl.get ? tl.get(pid) : null;
    if (!rec && tl.fromTopic) rec = tl.fromTopic(pid);
    if (!rec) return "";
    var pr = tl.progress(rec);
    var next = pr.next;
    var h = [];
    h.push('<div class="rmd-proj-tl" data-rmd-proj-timeline="' + esc(pid) + '">');
    h.push('<div class="rmd-proj-tl-head"><span>Thesis timeline, ' + esc(String(rec.months)) + ' months</span><span>' + pr.done + ' of ' + pr.total + ' checkpoints</span></div>');
    h.push('<div class="rmd-proj-tl-bar" role="progressbar" aria-valuenow="' + pr.pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="Thesis timeline progress"><i style="width:' + pr.pct + '%"></i></div>');
    h.push('<p class="rmd-proj-tl-next">' + (next
      ? "Next: " + esc(next.label) + " in month " + esc(String(next.month)) + " (" + esc(tl.monthLabel(tl.parseDate(rec.startDate), next.month)) + ")."
      : "All checkpoints done. Finish the submission step.") + '</p>');
    h.push('<div class="rmd-proj-tl-actions">');
    if (tl.get && tl.get(pid)) {
      h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-timeline="' + esc(pid) + '">View timeline</button>');
    } else {
      h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-timeline-build="' + esc(pid) + '">Build my timeline</button>');
    }
    h.push('</div>');
    h.push('</div>');
    return h.join("");
  }

  function renderProjects(container) {
    injectCss();
    var store = SMD.store;
    if (!store) return;
    var projects = store.getProjects();
    var activeProj = store.getActiveProject();

    var h = [];
    h.push('<div class="rmd-projects-screen">');

    // Header & Action Bar
    h.push('  <div class="rmd-screen-header">');
    h.push('    <div class="rmd-header-titles">');
    h.push('      <h2 class="rmd-screen-title">Research projects</h2>');
    h.push('      <p class="rmd-screen-subtitle">Case reports, clinical trials, cohorts, master charts, theses, and systematic reviews</p>');
    h.push('    </div>');
    h.push('    <div class="rmd-header-actions">');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="start-guided">New here? Start guided</button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="new-project">');
    h.push('        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>');
    h.push('        <span>New project</span>');
    h.push('      </button>');
    h.push('    </div>');
    h.push('  </div>');

    // Topic discovery entry: one tap from the projects home, no blank page.
    h.push('  <div class="rmd-card" data-rmd="topic-entry" style="display:flex;flex-direction:row;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;">');
    h.push('    <div style="min-width:0;flex:1 1 220px;">');
    h.push('      <h3 style="margin:0 0 4px;">Not sure what to study?</h3>');
    h.push('      <p class="rmd-muted" style="margin:0;">Find a thesis topic. We check real papers, sample size, and your timeline.</p>');
    h.push('    </div>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="find-topic">Find a thesis topic</button>');
    h.push('  </div>');
    h.push('  <div id="rmdTopicEntryErr"></div>');

    // Phase 1 Gap Finder entry: one tap from Projects Hub before starting a Systematic Review.
    h.push('  <div class="rmd-card" data-rmd="gap-entry" style="display:flex;flex-direction:row;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;">');
    h.push('    <div style="min-width:0;flex:1 1 220px;">');
    h.push('      <h3 style="margin:0 0 4px;">Planning a systematic review?</h3>');
    h.push('      <p class="rmd-muted" style="margin:0;">Check PubMed, Europe PMC, and PROSPERO before you start.</p>');
    h.push('      <span class="rmd-badge rmd-badge-pill" style="margin-top:8px;display:inline-flex;white-space:nowrap;">0 MaiK tokens</span>');
    h.push('    </div>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="check-gap">Check gap first</button>');
    h.push('  </div>');

    // Pilot invite readiness (tokens masked by default; real human pilots remain 0/3 until external completion).
    h.push('  <details class="rmd-card" data-rmd="pilot-invite-card"' + (pilotInviteOpen ? ' open' : '') + ' style="margin-bottom:14px;">');
    h.push('    <summary class="rmd-disclosure-summary"><span>Pilot invite readiness (external doctors: 0/3)</span>' + (SMD.icon ? SMD.icon("chevron", 18).replace('aria-hidden="true"', 'class="rmd-disclosure-chev" aria-hidden="true"') : '') + '</summary>');
    h.push('    <div style="margin-top:8px;display:grid;gap:8px;font-size:12.5px;">');
    h.push('      <p class="rmd-muted" style="margin:0;">Create a one-tap pilot invite link for a colleague. Tokens stay hidden on screen unless you tap Reveal.</p>');
    h.push('      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">');
    h.push('        <select id="rmd_hub_pilot_role" class="rmd-input" aria-label="Pilot persona role" style="flex:1 1 170px;min-height:40px;">');
    h.push('          <option value="pg_thesis_resident"' + (pilotInviteRole === "pg_thesis_resident" ? ' selected' : '') + '>PG Thesis Resident</option>');
    h.push('          <option value="faculty_low_research"' + (pilotInviteRole === "faculty_low_research" ? ' selected' : '') + '>Faculty (Cohort)</option>');
    h.push('          <option value="sr_curious_no_prospero"' + (pilotInviteRole === "sr_curious_no_prospero" ? ' selected' : '') + '>SR Reviewer (no PROSPERO)</option>');
    h.push('        </select>');
    h.push('        <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="hub-create-pilot-invite" style="min-height:40px;">Create pilot invite</button>');
    h.push('      </div>');
    if (pilotInviteNotice) {
      h.push('      <div class="rmd-banner rmd-banner-info" role="status">' + esc(pilotInviteNotice) + '</div>');
    }
    if (pilotInviteObj) {
      var shownUrl = pilotInviteReveal ? pilotInviteObj.inviteUrl : (String(pilotInviteObj.inviteUrl || "").split("?")[0] + "?rmd_pilot_invite=[REDACTED]&route=" + encodeURIComponent(pilotInviteObj.routeKey || "thesis"));
      h.push('      <div style="padding:8px 10px;border:1px solid var(--rmd-line);border-radius:8px;background:var(--rmd-bg,#f7f4ec);display:grid;gap:6px;">');
      h.push('        <div style="font-family:monospace;font-size:11px;overflow-wrap:anywhere;">' + esc(shownUrl) + '</div>');
      h.push('        <div style="display:flex;gap:6px;flex-wrap:wrap;">');
      h.push('          <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="hub-toggle-pilot-invite">' + (pilotInviteReveal ? 'Hide' : 'Reveal') + '</button>');
      h.push('          <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="hub-copy-pilot-invite">Copy link</button>');
      h.push('        </div>');
      h.push('      </div>');
    }
    h.push('    </div>');
    h.push('  </details>');

    // Phase 1 Additive 5-Question Plain-English Route Recommender + Journal Limit Loader
    if (SMD.phase1 && Array.isArray(SMD.phase1.INTAKE_QUESTIONS)) {
      var p1Qs = SMD.phase1.INTAKE_QUESTIONS;
      h.push('  <details class="rmd-card" data-rmd="phase1-route-wizard"' + (phase1RouteResult ? ' open' : '') + ' style="margin-bottom:14px;">');
      h.push('    <summary class="rmd-disclosure-summary"><span>Not sure which design? Answer 5 plain questions to pick your study route &amp; journal limits</span>' + (SMD.icon ? SMD.icon("chevron", 18).replace('aria-hidden="true"', 'class="rmd-disclosure-chev" aria-hidden="true"') : '') + '</summary>');
      h.push('    <p class="rmd-muted" style="margin:6px 0 10px;font-size:13px;">' + esc(SMD.phase1.POSITIONING_PROMISE || "We catch the mistakes that get papers rejected before review.") + '</p>');
      h.push('    <div style="display:grid;gap:8px;">');
      for (var pqi = 0; pqi < p1Qs.length; pqi++) {
        var pq = p1Qs[pqi];
        h.push('      <label style="font:600 12.5px/1.3 var(--rmd-f);color:var(--rmd-ink);">' + esc(pq.prompt));
        h.push('        <select id="rmd_p1_' + esc(pq.id) + '" class="rmd-input" style="width:100%;margin-top:4px;">');
        for (var poi = 0; poi < pq.options.length; poi++) {
          var po = pq.options[poi];
          h.push('          <option value="' + esc(po.value) + '">' + esc(po.label) + '</option>');
        }
        h.push('        </select>');
        h.push('      </label>');
      }
      h.push('    </div>');
      h.push('    <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">');
      h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="phase1-recommend-route">Recommend Study Route &amp; Load Journal Limits</button>');
      if (phase1RouteResult && !phase1RouteResult.needsClarification) {
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="phase1-start-recommended">Use Recommended Route: ' + esc(phase1RouteResult.studyType) + '</button>');
      }
      h.push('    </div>');
      if (phase1RouteResult && phase1RouteResult.needsClarification) {
        h.push('    <div data-rmd="phase1-route-clarification" style="margin-top:10px;padding:10px 12px;border:1px solid rgba(185,28,28,0.35);border-radius:8px;background:rgba(254,242,242,0.8);font-size:13px;">');
        h.push('      <div><strong>Clarification needed:</strong> ' + esc(phase1RouteResult.clarificationQuestion || "") + '</div>');
        var ambCands = Array.isArray(phase1RouteResult.candidateRoutes) ? phase1RouteResult.candidateRoutes : [];
        for (var aci = 0; aci < ambCands.length; aci++) {
          h.push('      <div style="margin-top:6px;">&bull; <strong>' + esc(ambCands[aci].label) + ':</strong> ' + esc(ambCands[aci].plainEnglishWhenToPick) + '</div>');
        }
        h.push('    </div>');
      } else if (phase1RouteResult) {
        var jProf = phase1RouteResult.journalProfile || {};
        var mainLimTxt = jProf.maxMainWords ? (String(jProf.minMainWords || 0) + '-' + String(jProf.maxMainWords) + ' words') : ('min ' + String(jProf.minMainWords || 0) + ' words (no upper cap)');
        var refLimTxt = jProf.maxReferences ? (String(jProf.minReferences || 0) + '-' + String(jProf.maxReferences)) : ('min ' + String(jProf.minReferences || 0) + ' (no upper cap)');
        h.push('    <div data-rmd="phase1-route-result" style="margin-top:10px;padding:10px 12px;border:1px solid var(--rmd-line);border-radius:8px;background:var(--rmd-panel);font-size:13px;">');
        h.push('      <div><strong>Recommended Route:</strong> ' + esc(phase1RouteResult.studyType) + ' (' + esc(phase1RouteResult.reportingGuideline) + ')</div>');
        h.push('      <div style="margin-top:4px;">' + esc(phase1RouteResult.plainEnglishRationale) + '</div>');
        h.push('      <div style="margin-top:6px;"><strong>Loaded Target Journal Limits (' + esc(jProf.journalName || "") + '):</strong> Article Type = ' + esc(jProf.articleType || "") + ', Main Body = ' + esc(mainLimTxt) + ', Abstract &lt;= ' + esc(String(jProf.maxAbstractWords || "")) + ' words, References = ' + esc(refLimTxt) + ', Standard = ' + esc(jProf.checklistStandard || "") + (jProf.sourceUrl ? (' (<a href="' + esc(jProf.sourceUrl) + '" target="_blank" rel="noopener">Author Instructions</a>)') : '') + '.</div>');
        h.push('    </div>');
      }
      h.push('  </details>');
    }

    // Interactive Tutorials Hub across every study design
    var tut = SMD.tutorial;
    if (tut && tut.EXAMPLES && tut.EXAMPLES.length) {
      h.push('  <div class="rmd-tut-hub" data-rmd="tut-hub">');
      h.push('    <div class="rmd-tut-hub-head">');
      h.push('      <div>');
      h.push('        <h3 style="margin:0;font:700 18px/1.3 var(--rmd-f);color:var(--rmd-ink);">Learn by example</h3>');
      h.push('        <p class="rmd-muted" style="margin:4px 0 0;font-size:14px;line-height:1.45;">Walk through a real example step by step, or tap <strong>Do this step for me</strong>.</p>');
      h.push('      </div>');
      var globalDef = tut.isTutorialDefault ? tut.isTutorialDefault("") : true;
      h.push('      <label class="rmd-tut-def"><input type="checkbox" data-rmd-tut-global-def="1"' + (globalDef ? ' checked' : '') + '> Recommend tutorials by default</label>');
      h.push('    </div>');
      h.push('    <div class="rmd-tut-grid">');
      for (var ti = 0; ti < tut.EXAMPLES.length; ti++) {
        var ex = tut.EXAMPLES[ti];
        var done = tut.isCompleted && tut.isCompleted(ex.key);
        h.push('      <div class="rmd-tut-card">');
        h.push('        <div>');
        h.push('          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:5px;">');
        h.push('            <span class="rmd-badge rmd-badge-soft">' + esc(ex.checklistLabel) + '</span>');
        if (done) h.push('            <span class="rmd-badge rmd-badge-pill" style="background:var(--rmd-acc);color:#fff;">Published</span>');
        else if (tut.isTutorialDefault && tut.isTutorialDefault(ex.key)) h.push('            <span class="rmd-badge rmd-badge-pill">Default tutorial</span>');
        h.push('          </div>');
        h.push('          <h4 class="rmd-tut-card-title">' + esc(ex.label) + '</h4>');
        h.push('          <p class="rmd-tut-card-eg">' + esc(ex.exampleBlurb) + '</p>');
        h.push('        </div>');
        h.push('        <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-tut-launch="' + esc(ex.key) + '">' + (done ? 'Replay example' : 'Try example tutorial') + '</button>');
        h.push('      </div>');
      }
      h.push('    </div>');
      h.push('  </div>');
    }

    // Project Cards Grid
    if (!projects.length) {
      h.push('  <div class="rmd-empty-state">');
      h.push('    <div class="rmd-empty-icon"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg></div>');
      h.push('    <h3>No research projects yet</h3>');
      h.push('    <p>Pick what you want to publish and we will set up the project for you.</p>');
      h.push('    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="start-guided">Start my first project</button>');
      h.push('  </div>');
    } else {
      h.push('  <div class="rmd-project-grid">');
      for (var i = 0; i < projects.length; i++) {
        var p = projects[i];
        var studies = store.getStudies(p.id);
        var isActive = activeProj && activeProj.id === p.id;
        var verifiedCount = 0;
        for (var j = 0; j < studies.length; j++) {
          if (studies[j].verified) verifiedCount++;
        }

        h.push('    <div class="rmd-card rmd-project-card' + (isActive ? ' rmd-card-active' : '') + '" data-rmd-project-id="' + esc(p.id) + '">');
        h.push('      <div class="rmd-card-top">');
        h.push('        <div class="rmd-card-badges">');
        if (p.discipline) {
          h.push('          <span class="rmd-badge rmd-badge-pill">' + esc(p.discipline) + '</span>');
        }
        if (p.specialty) {
          h.push('          <span class="rmd-badge rmd-badge-soft">' + esc(p.specialty) + '</span>');
        }
        if (p.studyType) {
          h.push('          <span class="rmd-badge rmd-badge-soft">' + esc(p.studyType) + '</span>');
        }
        if (p.practice) {
          h.push('          <span class="rmd-badge rmd-badge-pill">Practice project (on this phone only)</span>');
        } else if (p.tutorial) {
          h.push('          <span class="rmd-badge rmd-badge-pill" style="background:var(--rmd-acc);color:#fff;">Free Interactive Tutorial</span>');
        } else if (!p.serverId) {
          h.push('          <span class="rmd-badge rmd-badge-pill">On this phone only</span>');
        }
        h.push('        </div>');
        h.push('        <span class="rmd-role-tag">' + esc(p.role || "owner") + '</span>');
        h.push('      </div>');

        h.push('      <h3 class="rmd-project-title">' + esc(p.title) + '</h3>');
        if (p.researchQuestion) {
          h.push('      <p class="rmd-project-q">' + esc(p.researchQuestion) + '</p>');
        }

        h.push('      <div class="rmd-project-meta">');
        var stLower = String(p.studyType || "").toLowerCase();
        var isPatientOrThesis = /thesis|dissertation|case report|case series|cohort|case-control|case control|cross-sectional|cross sectional|random|rct|observational/.test(stLower);
        h.push('        <div class="rmd-meta-item">');
        if (isPatientOrThesis && studies.length === 0) {
          var metaTxt = /thesis|dissertation/.test(stLower) ? "Dissertation workspace"
            : /case report/.test(stLower) ? "Single patient case"
            : "Patient dataset workspace";
          h.push('          <span class="rmd-meta-lbl">' + esc(metaTxt) + '</span>');
        } else {
          h.push('          <span class="rmd-meta-val">' + studies.length + '</span>');
          h.push('          <span class="rmd-meta-lbl">studies (' + verifiedCount + ' verified)</span>');
        }
        h.push('        </div>');
        if (p.updatedAt) {
          h.push('        <div class="rmd-meta-date">Updated ' + esc(formatDate(p.updatedAt)) + '</div>');
        }
        h.push('      </div>');

        h.push(timelineBlock(p.id));

        h.push('      <div class="rmd-card-actions">');
        h.push('        <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-open-project="' + esc(p.id) + '">Open Workspace</button>');
        h.push('        ' + (SMD.iconBtn ? SMD.iconBtn("edit", "Rename project", 'data-rmd-rename-project="' + esc(p.id) + '"', "rmd-icon-btn-quiet") : '<button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-rename-project="' + esc(p.id) + '">Rename</button>'));
        h.push('        ' + (SMD.iconBtn ? SMD.iconBtn("trash", "Delete project", 'data-rmd-delete-project="' + esc(p.id) + '"', "rmd-icon-btn-quiet rmd-icon-btn-danger") : '<button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-delete-project="' + esc(p.id) + '">Delete</button>'));
        h.push('      </div>');
        h.push('    </div>');
      }
      h.push('  </div>');
    }

    // Create Project Modal
    if (showCreateModal) {
      h.push('  <div class="rmd-modal-backdrop" id="rmdProjModal">');
      h.push('    <div class="rmd-modal-card" role="dialog" aria-modal="true" aria-labelledby="rmdNewProjTitle">');
      h.push('      <div class="rmd-modal-header">');
      h.push('        <h3 id="rmdNewProjTitle">Create New Research Project</h3>');
      h.push('        <button type="button" class="rmd-btn-close" data-rmd="create-project-cancel" aria-label="Close dialog">&times;</button>');
      h.push('      </div>');
      h.push('      <form id="rmdNewProjForm" class="rmd-form" novalidate>');
      h.push('        <div class="rmd-field">');
      h.push('          <label for="rmd_proj_title">Project Title <span class="rmd-req">*</span></label>');
      h.push('          <input type="text" id="rmd_proj_title" name="title" maxlength="180" placeholder="e.g. SGLT2 Inhibitors in Heart Failure" required autofocus autocomplete="off">');
      h.push('          <span class="rmd-field-hint">Max 180 characters. Clear, clinical title.</span>');
      h.push('        </div>');
      h.push('        <div class="rmd-form-row">');
      h.push('          <div class="rmd-field">');
      h.push('            <label for="rmd_proj_disc">Discipline</label>');
      h.push('            <select id="rmd_proj_disc" name="discipline">');
      h.push('              <option value="medicine" selected>Medicine</option>');
      h.push('              <option value="surgery">Surgery</option>');
      h.push('              <option value="pediatrics">Pediatrics</option>');
      h.push('              <option value="public_health">Public Health</option>');
      h.push('              <option value="cardiology">Cardiology</option>');
      h.push('              <option value="infectious_disease">Infectious Disease</option>');
      h.push('              <option value="other">Other</option>');
      h.push('            </select>');
      h.push('          </div>');
      h.push('          <div class="rmd-field">');
      h.push('            <label for="rmd_proj_spec">Specialty / Subspecialty</label>');
      h.push('            <input type="text" id="rmd_proj_spec" name="specialty" placeholder="e.g. Cardiology" maxlength="80">');
      h.push('          </div>');
      h.push('        </div>');
      h.push('        <div class="rmd-field">');
      h.push('          <label for="rmd_proj_type">Study Design <span class="rmd-req">*</span></label>');
      h.push('          <select id="rmd_proj_type" name="studyType" required style="min-height:48px;font-size:16px;">');
      h.push('            <option value=""' + (!phase1SelectedStudyType ? ' selected' : '') + '>Choose study design...</option>');
      h.push('            <option value="Cross-Sectional / Master Chart Study"' + (phase1SelectedStudyType === "Cross-Sectional / Master Chart Study" ? ' selected' : '') + '>Ward Excel / Master Chart (STROBE)</option>');
      h.push('            <option value="Cohort study"' + (phase1SelectedStudyType === "Cohort study" ? ' selected' : '') + '>Cohort Study (STROBE)</option>');
      h.push('            <option value="Case-Control study"' + (phase1SelectedStudyType === "Case-Control study" ? ' selected' : '') + '>Case-Control Study (STROBE)</option>');
      h.push('            <option value="Cross-Sectional Survey">Cross-Sectional Survey (STROBE)</option>');
      h.push('            <option value="Systematic Review & Meta-Analysis"' + (phase1SelectedStudyType === "Systematic Review & Meta-Analysis" ? ' selected' : '') + '>Systematic Review (PRISMA)</option>');
      h.push('            <option value="Case Report"' + (phase1SelectedStudyType === "Case Report" ? ' selected' : '') + '>Case Report (CARE)</option>');
      h.push('            <option value="Case Series"' + (phase1SelectedStudyType === "Case Series" ? ' selected' : '') + '>Case Series (CARE)</option>');
      h.push('            <option value="Randomized Controlled Trial">RCT (CONSORT)</option>');
      h.push('            <option value="Diagnostic Accuracy Study">Diagnostic Study (STARD)</option>');
      h.push('            <option value="Postgraduate Dissertation (Thesis)"' + (phase1SelectedStudyType === "Postgraduate Dissertation (Thesis)" ? ' selected' : '') + '>PG Dissertation (Thesis)</option>');
      h.push('            <option value="Thesis to Journal Article"' + (phase1SelectedStudyType === "Thesis to Journal Article" ? ' selected' : '') + '>Thesis to Journal Article</option>');
      h.push('            <option value="Randomized Controlled Trials">RCT Review</option>');
      h.push('            <option value="Observational Cohort Synthesis">Cohort Synthesis</option>');
      h.push('            <option value="Diagnostic Accuracy Review">Diagnostic Review (STARD)</option>');
      h.push('          </select>');
      h.push('          <div class="rmd-banner rmd-banner-info" id="rmd_proj_type_guide" data-rmd-design-guide="1" role="note" style="margin-top:6px;padding:8px 10px;font-size:12.5px;line-height:1.45;"><span>Have a ward Excel sheet or follow-up patients? Pick <strong>Ward Excel / Master Chart</strong> or <strong>Cohort Study</strong>. Combining published papers? Pick <strong>Systematic Review (PRISMA)</strong>. One patient? Pick <strong>Case Report</strong>.</span></div>');
      if (SMD.phase1 && Array.isArray(SMD.phase1.INTAKE_QUESTIONS)) {
        h.push('          <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="open-5q-from-modal" style="align-self:flex-start;margin-top:4px;min-height:36px;">Not sure? Answer 5 plain questions</button>');
      }
      h.push('        </div>');
      h.push('        <div class="rmd-field">');
      h.push('          <label for="rmd_proj_q">Research Question (PICO)</label>');
      h.push('          <textarea id="rmd_proj_q" name="researchQuestion" rows="4" maxlength="2000" placeholder="P: Heart failure; I: SGLT2i; C: Placebo; O: Death or hospitalization"></textarea>');
      h.push('        </div>');
      var initConfirmLabel = phase1SelectedStudyType ? esc(phase1SelectedStudyType) : "Not selected yet (tap Study Design above)";
      var initConfirmBg = phase1SelectedStudyType ? "background:#eef5fc;border:1px solid #b8d3ee;color:#1b4965;" : "background:#fff7e6;border:1px solid #f0cf85;color:#7a4f01;";
      h.push('        <div id="rmd_proj_type_confirm" data-rmd-design-confirm="1" role="status" aria-live="polite" style="font-size:13px;line-height:1.4;padding:8px 10px;border-radius:8px;margin-bottom:6px;' + initConfirmBg + '">Design to create: <strong>' + initConfirmLabel + '</strong>' + (phase1SelectedStudyType ? ' (tap Study Design above to change)' : '') + '</div>');
      h.push('        <div id="rmdProjCreateErr" data-rmd-create-err-box="1"></div>');
      h.push('        <div class="rmd-modal-footer" data-rmd-create-footer="1">');
      h.push('          <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="create-project-cancel">Cancel</button>');
      h.push('          <button type="submit" class="rmd-btn rmd-btn-primary" data-rmd="create-project-submit">Create Project</button>');
      h.push('        </div>');
      h.push('      </form>');
      h.push('    </div>');
      h.push('  </div>');
    }

    // Rename Project Modal
    if (renamePid) {
      var renameProj = store.getProject ? store.getProject(renamePid) : null;
      h.push('  <div class="rmd-modal-backdrop" id="rmdRenameModal">');
      h.push('    <div class="rmd-modal-card" role="dialog" aria-modal="true" aria-labelledby="rmdRenameTitle">');
      h.push('      <div class="rmd-modal-header">');
      h.push('        <h3 id="rmdRenameTitle">Rename Project</h3>');
      h.push('        <button type="button" class="rmd-btn-close" data-rmd="rename-cancel" aria-label="Close dialog">&times;</button>');
      h.push('      </div>');
      h.push('      <form id="rmdRenameForm" class="rmd-form" novalidate>');
      h.push('        <div class="rmd-field">');
      h.push('          <label for="rmd_rename_title">Project Title</label>');
      h.push('          <input type="text" id="rmd_rename_title" maxlength="180" required autofocus autocomplete="off" value="' + esc(renameProj ? renameProj.title : "") + '">');
      h.push('          <span class="rmd-field-hint">Max 180 characters. Clear, clinical title.</span>');
      h.push('        </div>');
      h.push('        <div id="rmdRenameErr"></div>');
      h.push('        <div class="rmd-modal-footer">');
      h.push('          <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="rename-cancel">Cancel</button>');
      h.push('          <button type="submit" class="rmd-btn rmd-btn-primary" data-rmd="rename-submit"' + (renameBusy ? ' disabled' : '') + '>' + (renameBusy ? "Saving" : "Save Name") + '</button>');
      h.push('        </div>');
      h.push('      </form>');
      h.push('    </div>');
      h.push('  </div>');
    }

    h.push('</div>');

    container.innerHTML = h.join("\n");
    bindEvents(container);
  }

  function bindEvents(container) {
    var store = SMD.store;
    if (!store) return;

    // Open "New Project" modal
    var newBtns = container.querySelectorAll('[data-rmd="new-project"]');
    for (var i = 0; i < newBtns.length; i++) {
      newBtns[i].onclick = function () {
        showCreateModal = true;
        renderProjects(container);
      };
    }

    var p1RecBtn = container.querySelector('[data-rmd="phase1-recommend-route"]');
    if (p1RecBtn && SMD.phase1 && typeof SMD.phase1.recommendStudyRoute === "function") {
      p1RecBtn.onclick = function () {
        var ans = {};
        var qs = SMD.phase1.INTAKE_QUESTIONS || [];
        for (var qi = 0; qi < qs.length; qi++) {
          var selEl = container.querySelector("#rmd_p1_" + qs[qi].id);
          if (selEl) ans[qs[qi].id] = selEl.value;
        }
        phase1RouteResult = SMD.phase1.recommendStudyRoute(ans);
        phase1SelectedStudyType = phase1RouteResult ? phase1RouteResult.studyType : "";
        renderProjects(container);
      };
    }
    var p1UseBtn = container.querySelector('[data-rmd="phase1-start-recommended"]');
    if (p1UseBtn) {
      p1UseBtn.onclick = function () {
        phase1SelectedStudyType = phase1RouteResult ? phase1RouteResult.studyType : "";
        showCreateModal = true;
        renderProjects(container);
      };
    }

    // Cancel modal
    var cancelBtns = container.querySelectorAll('[data-rmd="create-project-cancel"]');
    for (var j = 0; j < cancelBtns.length; j++) {
      cancelBtns[j].onclick = function () {
        showCreateModal = false;
        renderProjects(container);
      };
    }

    var open5qBtn = container.querySelector('[data-rmd="open-5q-from-modal"]');
    if (open5qBtn) {
      open5qBtn.onclick = function () {
        showCreateModal = false;
        renderProjects(container);
        var wiz = container.querySelector('[data-rmd="phase1-route-wizard"]');
        if (wiz) {
          wiz.open = true;
          if (wiz.scrollIntoView) wiz.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      };
    }

    function updateDesignConfirm(selEl) {
      var cEl = container.querySelector("#rmd_proj_type_confirm");
      if (!cEl || !selEl) return;
      var v = String(selEl.value || "").trim();
      if (!v) {
        cEl.style.background = "#fff7e6";
        cEl.style.borderColor = "#f0cf85";
        cEl.style.color = "#7a4f01";
        cEl.innerHTML = 'Design to create: <strong>Not selected yet (tap Study Design above)</strong>';
        return;
      }
      var opt = selEl.options && selEl.selectedIndex >= 0 ? selEl.options[selEl.selectedIndex] : null;
      var label = opt && opt.textContent ? opt.textContent.trim() : v;
      cEl.style.background = "#eef5fc";
      cEl.style.borderColor = "#b8d3ee";
      cEl.style.color = "#1b4965";
      cEl.innerHTML = 'Design to create: <strong>' + esc(label) + '</strong> (tap Study Design above to change)';
    }

    var typeSelGuide = container.querySelector("#rmd_proj_type");
    if (typeSelGuide) {
      updateDesignConfirm(typeSelGuide);
      typeSelGuide.onchange = function () {
        updateDesignConfirm(this);
        var gEl = container.querySelector("#rmd_proj_type_guide");
        if (!gEl) return;
        var v = String(this.value || "");
        if (!v) {
          gEl.innerHTML = '<span>Have a ward Excel sheet or follow-up patients? Pick <strong>Ward Excel / Master Chart</strong> or <strong>Cohort Study</strong>. Combining published papers? Pick <strong>Systematic Review (PRISMA)</strong>. One patient? Pick <strong>Case Report</strong>.</span>';
        } else if (/Master Chart|Cohort|Case-Control|Survey/i.test(v)) {
          gEl.innerHTML = '<span><strong>Good for patient Excel sheets:</strong> We will guide you through ethics, data checks (duplicates, units, identifiers), tables, and STROBE reporting.</span>';
        } else if (/Systematic Review|Synthesis|Diagnostic Accuracy Review|RCT Review/i.test(v)) {
          gEl.innerHTML = '<span><strong>Good for published papers only:</strong> Search PubMed/Europe PMC, screen studies, build a PRISMA flow diagram, and pool results. Do not pick this for a ward Excel sheet.</span>';
        } else if (/Case Report|Case Series/i.test(v)) {
          gEl.innerHTML = '<span><strong>Good for 1 to a few patients:</strong> Guided CARE checklist, consent for publication, and timeline.</span>';
        } else if (/Thesis|Dissertation/i.test(v)) {
          gEl.innerHTML = '<span><strong>Good for MD/MS/DNB thesis work:</strong> Structured dissertation or thesis-to-journal workflow.</span>';
        } else {
          gEl.innerHTML = '<span>Selected: <strong>' + esc(v) + '</strong>. You can switch later using the 5-question route picker.</span>';
        }
      };
    }

    function scrollCreateErrIntoView(formEl, errEl) {
      var card = formEl && formEl.closest ? formEl.closest(".rmd-modal-card") : null;
      var doScroll = function () {
        if (card) {
          card.scrollTop = card.scrollHeight;
        } else if (errEl && typeof errEl.scrollIntoView === "function") {
          errEl.scrollIntoView({ block: "end" });
        }
      };
      doScroll();
      if (typeof setTimeout === "function") setTimeout(doScroll, 30);
    }

    // Submit new project form
    var form = container.querySelector("#rmdNewProjForm");
    if (form) {
      form.onsubmit = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        var titleInput = form.querySelector("#rmd_proj_title");
        var discInput = form.querySelector("#rmd_proj_disc");
        var specInput = form.querySelector("#rmd_proj_spec");
        var typeInput = form.querySelector("#rmd_proj_type");
        var qInput = form.querySelector("#rmd_proj_q");

        var title = (titleInput ? titleInput.value : "").trim();
        var errBox = form.querySelector("#rmdProjCreateErr");
        if (errBox) errBox.innerHTML = "";
        var titleErr = validateProjectTitle(title);
        if (titleErr) {
          if (errBox) {
            errBox.innerHTML = '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-title-err="' + titleErr.code + '">' + esc(titleErr.message) + '</div>';
            scrollCreateErrIntoView(form, errBox);
          }
          if (titleInput && titleInput.focus && !errBox) titleInput.focus();
          return false;
        }
        var chosenType = String(typeInput ? typeInput.value : "").trim();
        if (!chosenType) {
          if (errBox) {
            errBox.innerHTML = '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-type-err="missing">Please choose a study design above (for example, Ward Excel / Master Chart or Cohort Study). Not sure? Tap "Not sure? Answer 5 plain questions".</div>';
            scrollCreateErrIntoView(form, errBox);
          }
          if (typeInput && typeInput.focus && !errBox) typeInput.focus();
          return false;
        }

        if (createBusy) return false;
        createBusy = true;
        var submitBtn = form.querySelector('[data-rmd="create-project-submit"]');
        var errBox = form.querySelector("#rmdProjCreateErr");
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Creating"; }
        if (errBox) errBox.innerHTML = "";
        createOnServer({
          title: title,
          discipline: discInput ? discInput.value : "medicine",
          specialty: specInput ? specInput.value : "",
          studyType: typeInput ? typeInput.value : "",
          researchQuestion: qInput ? qInput.value : ""
        }, function (proj) {
          createBusy = false;
          showCreateModal = false;
          var first = (SMD.journeyFor ? SMD.journeyFor(proj)[0] : "studies") || "studies";
          if (SMD.navigate) {
            SMD.navigate(first, { projectId: proj.id });
          } else {
            renderProjects(container);
          }
        }, function (err) {
          createBusy = false;
          if (errBox) errBox.innerHTML = bannerHtml(err);
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Create Project"; }
        });
        return false;
      };
    }

    var guidedBtns = container.querySelectorAll('[data-rmd="start-guided"]');
    for (var g = 0; g < guidedBtns.length; g++) {
      guidedBtns[g].onclick = function () {
        startChoice = null;
        if (SMD.navigate) SMD.navigate("start", {});
      };
    }

    var topicBtn = container.querySelector('[data-rmd="find-topic"]');
    if (topicBtn) {
      topicBtn.onclick = function () {
        if (startBusy) return;
        var errBox = container.querySelector("#rmdTopicEntryErr");
        if (errBox) errBox.innerHTML = "";
        startBusy = true;
        topicBtn.disabled = true;
        topicBtn.textContent = "Opening";
        createOnServer({
          title: "My thesis project",
          discipline: "medicine",
          specialty: "",
          studyType: "Thesis topic search",
          researchQuestion: ""
        }, function (proj) {
          startBusy = false;
          if (SMD.navigate) SMD.navigate("topic", { projectId: proj.id });
          else renderProjects(container);
        }, function (err) {
          startBusy = false;
          topicBtn.disabled = false;
          topicBtn.textContent = "Find a thesis topic";
          if (errBox) errBox.innerHTML = bannerHtml(err && err.message
            ? err : { message: "Could not open the topic finder. Check your connection and sign in, then try again." });
        });
      };
    }

    var gapBtn = container.querySelector('[data-rmd="check-gap"]');
    if (gapBtn) {
      gapBtn.onclick = function () {
        if (SMD.navigate) SMD.navigate("gap", {});
      };
    }

    var pInvDetails = container.querySelector('[data-rmd="pilot-invite-card"]');
    if (pInvDetails) {
      pInvDetails.ontoggle = function () { pilotInviteOpen = !!this.open; };
    }
    var pInvCreate = container.querySelector('[data-rmd="hub-create-pilot-invite"]');
    if (pInvCreate) {
      pInvCreate.onclick = function () {
        var rEl = container.querySelector("#rmd_hub_pilot_role");
        pilotInviteRole = rEl ? String(rEl.value || "pg_thesis_resident") : "pg_thesis_resident";
        var routeMap = { pg_thesis_resident: "thesis", faculty_low_research: "cohort", sr_curious_no_prospero: "sr" };
        pilotInviteOpen = true;
        pilotInviteReveal = false;
        if (SMD.phase1 && typeof SMD.phase1.createPilotInviteLink === "function") {
          pilotInviteObj = SMD.phase1.createPilotInviteLink({
            personaRole: pilotInviteRole,
            routeKey: routeMap[pilotInviteRole] || "thesis",
            expiresInDays: 14
          });
          pilotInviteNotice = "Pilot invite ready (readiness only; link masked on screen). Real human pilots stay 0/3 until an external doctor completes unaided.";
        } else {
          pilotInviteNotice = "Pilot invite helper is still loading. Try again in a moment.";
        }
        renderProjects(container);
      };
    }
    var pInvToggle = container.querySelector('[data-rmd="hub-toggle-pilot-invite"]');
    if (pInvToggle) {
      pInvToggle.onclick = function () {
        pilotInviteOpen = true;
        pilotInviteReveal = !pilotInviteReveal;
        renderProjects(container);
      };
    }
    var pInvCopy = container.querySelector('[data-rmd="hub-copy-pilot-invite"]');
    if (pInvCopy) {
      pInvCopy.onclick = function () {
        pilotInviteOpen = true;
        if (pilotInviteObj && pilotInviteObj.inviteUrl && G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText) {
          G.navigator.clipboard.writeText(pilotInviteObj.inviteUrl).catch(function () {});
        }
        pilotInviteNotice = "Pilot invite link copied to clipboard (masked on screen).";
        renderProjects(container);
      };
    }

    var tutLaunchBtns = container.querySelectorAll("[data-rmd-tut-launch]");
    for (var tl = 0; tl < tutLaunchBtns.length; tl++) {
      tutLaunchBtns[tl].onclick = function () {
        var key = this.getAttribute("data-rmd-tut-launch");
        if (key && SMD.tutorial && SMD.tutorial.startTutorial) {
          SMD.tutorial.startTutorial(key, { reset: true });
        }
      };
    }
    var tutGlobalChk = container.querySelector('[data-rmd-tut-global-def]');
    if (tutGlobalChk && SMD.tutorial && SMD.tutorial.setTutorialDefault) {
      tutGlobalChk.onchange = function () {
        SMD.tutorial.setTutorialDefault("", !!this.checked);
        renderProjects(container);
      };
    }

    var tlBtns = container.querySelectorAll("[data-rmd-timeline]");
    for (var tb = 0; tb < tlBtns.length; tb++) {
      tlBtns[tb].onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var pid = this.getAttribute("data-rmd-timeline");
        if (!pid) return;
        store.setActiveProject(pid);
        if (SMD.navigate) SMD.navigate("timeline", { projectId: pid });
      };
    }
    var tlBuildBtns = container.querySelectorAll("[data-rmd-timeline-build]");
    for (var tbb = 0; tbb < tlBuildBtns.length; tbb++) {
      tlBuildBtns[tbb].onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var pid = this.getAttribute("data-rmd-timeline-build");
        if (!pid || !SMD.timeline) return;
        var rec = SMD.timeline.fromTopic(pid);
        if (!rec) return;
        SMD.timeline.save(rec);
        renderProjects(container);
      };
    }

    // Open project
    var openBtns = container.querySelectorAll("[data-rmd-open-project]");
    for (var k = 0; k < openBtns.length; k++) {
      openBtns[k].onclick = function () {
        var pid = this.getAttribute("data-rmd-open-project");
        if (pid) {
          store.setActiveProject(pid);
          var openProj = store.getProject ? store.getProject(pid) : null;
          var resumeScreen = SMD.getResumeScreen ? SMD.getResumeScreen(openProj) : "";
          var firstScreen = resumeScreen || (SMD.journeyFor ? SMD.journeyFor(openProj)[0] : "studies") || "studies";
          if (SMD.navigate) SMD.navigate(firstScreen, { projectId: pid });
        }
      };
    }

    // Rename project
    var renameBtns = container.querySelectorAll("[data-rmd-rename-project]");
    for (var rn = 0; rn < renameBtns.length; rn++) {
      renameBtns[rn].onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var pid = this.getAttribute("data-rmd-rename-project");
        if (!pid) return;
        renamePid = pid;
        renameBusy = false;
        renderProjects(container);
        var titleInput = container.querySelector("#rmd_rename_title");
        if (titleInput && titleInput.focus) {
          try { titleInput.focus(); titleInput.select(); } catch (fe) {}
        }
      };
    }
    var renameCancelBtns = container.querySelectorAll('[data-rmd="rename-cancel"]');
    for (var rc = 0; rc < renameCancelBtns.length; rc++) {
      renameCancelBtns[rc].onclick = function () {
        renamePid = "";
        renameBusy = false;
        renderProjects(container);
      };
    }
    var renameForm = container.querySelector("#rmdRenameForm");
    if (renameForm) {
      renameForm.onsubmit = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        if (renameBusy || !renamePid) return false;
        var titleInput = renameForm.querySelector("#rmd_rename_title");
        var errBox = renameForm.querySelector("#rmdRenameErr");
        var submitBtn = renameForm.querySelector('[data-rmd="rename-submit"]');
        var title = (titleInput ? titleInput.value : "").trim();
        var renameErr = validateProjectTitle(title, { blankMessage: "The project title must be between 1 and 180 characters." });
        if (renameErr) {
          if (errBox) errBox.innerHTML = '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-title-err="' + renameErr.code + '">' + esc(renameErr.message) + '</div>';
          if (titleInput && titleInput.focus) titleInput.focus();
          return false;
        }
        var proj = store.getProject ? store.getProject(renamePid) : null;
        if (!proj) {
          renamePid = "";
          renderProjects(container);
          return false;
        }
        if (title === proj.title) {
          renamePid = "";
          renderProjects(container);
          return false;
        }
        renameBusy = true;
        if (errBox) errBox.innerHTML = "";
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Saving"; }
        function doneLocal() {
          renameBusy = false;
          renamePid = "";
          applyLocalRename(store, proj.id, title);
          renderProjects(container);
        }
        function failRename(err) {
          renameBusy = false;
          if (errBox) errBox.innerHTML = bannerHtml(err);
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Save Name"; }
        }
        if (proj.serverId && SMD.api && SMD.api.request) {
          SMD.api.request("PATCH", "/v1/projects/" + encodeURIComponent(proj.serverId), { title: title })
            .then(function () { doneLocal(); })
            .catch(function (err) { failRename(err); });
        } else {
          doneLocal();
        }
        return false;
      };
    }

    // Delete project
    var delBtns = container.querySelectorAll("[data-rmd-delete-project]");
    for (var m = 0; m < delBtns.length; m++) {
      delBtns[m].onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var pid = this.getAttribute("data-rmd-delete-project");
        if (pid) {
          var proj = store.getProject(pid);
          var confirmText = "Delete project '" + (proj ? proj.title : pid) + "' and all its extracted study data?";
          if (confirm(confirmText)) {
            store.deleteProject(pid);
            if (SMD.timeline && SMD.timeline.remove) SMD.timeline.remove(pid);
            renderProjects(container);
          }
        }
      };
    }
  }

  function renderStart(container, params) {
    if (params && params.studyKey) {
      for (var sk = 0; sk < START_CHOICES.length; sk++) {
        if (START_CHOICES[sk].key === params.studyKey) { startChoice = START_CHOICES[sk]; break; }
      }
    }
    var tut = SMD.tutorial;
    var h = [];
    h.push('<div class="rmd-start-screen">');
    if (!startChoice) {
      h.push('<h2>What do you want to publish?</h2>');
      h.push('<p class="rmd-screen-subtitle">Pick one. Every design includes an interactive scratch-to-published example tutorial by default, or you can skip straight to a blank project.</p>');
      for (var i = 0; i < START_CHOICES.length; i++) {
        var c = START_CHOICES[i];
        var defOn = tut && tut.isTutorialDefault ? tut.isTutorialDefault(c.key) : true;
        h.push('<button type="button" class="rmd-start-choice" data-rmd-start-choice="' + esc(c.key) + '">' + esc(c.title) + '<span>' + esc(c.eg) + (defOn ? ' (Example tutorial included)' : '') + '</span></button>');
      }
      h.push('<button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd="start-back">Back to projects</button>');
    } else {
      h.push('<h2>Name your project</h2>');
      h.push('<p class="rmd-screen-subtitle">' + esc(startChoice.title) + '</p>');
      if (tut && tut.exampleByKey) {
        var ex = tut.exampleByKey(startChoice.key);
        var isDef = tut.isTutorialDefault ? tut.isTutorialDefault(startChoice.key) : true;
        if (ex) {
          h.push('<div class="rmd-start-tut-box" data-rmd="start-tut-box">');
          h.push('  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">');
          h.push('    <strong style="font-size:15px;color:var(--rmd-ink);">Try worked example tutorial first' + (isDef ? ' (default)' : '') + '</strong>');
          h.push('    <span class="rmd-badge rmd-badge-soft">Free · Scratch to published</span>');
          h.push('  </div>');
          h.push('  <p class="rmd-muted" style="margin:0;font-size:13.5px;line-height:1.45;">Walk through a real example (' + esc(ex.shortTitle) + ') step by step to a finished paper.</p>');
          h.push('  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">');
          h.push('    <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="start-tut-launch">Try example tutorial</button>');
          h.push('    <label class="rmd-tut-def"><input type="checkbox" data-rmd="start-tut-def"' + (isDef ? ' checked' : '') + '> Default for ' + esc(ex.label) + '</label>');
          h.push('  </div>');
          h.push('</div>');
        }
      }
      h.push('<form id="rmdStartForm" class="rmd-form" novalidate>');
      h.push('  <div class="rmd-field">');
      h.push('    <label for="rmd_start_title">Or skip tutorial and name your own project</label>');
      h.push('    <input type="text" id="rmd_start_title" maxlength="180" required autocomplete="off" value="' + esc(startChoice.defaultTitle) + '">');
      h.push('  </div>');
      h.push('  <div id="rmdStartErr"></div>');
      h.push('  <div class="rmd-modal-footer">');
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="start-back">Back</button>');
      h.push('    <button type="submit" class="rmd-btn rmd-btn-primary" data-rmd="start-create">Create project and start</button>');
      h.push('  </div>');
      h.push('</form>');
    }
    h.push('</div>');
    container.innerHTML = h.join("\n");
    bindStart(container);
  }

  function bindStart(container) {
    var choices = container.querySelectorAll("[data-rmd-start-choice]");
    for (var i = 0; i < choices.length; i++) {
      choices[i].onclick = function () {
        var key = this.getAttribute("data-rmd-start-choice");
        for (var j = 0; j < START_CHOICES.length; j++) {
          if (START_CHOICES[j].key === key) { startChoice = START_CHOICES[j]; break; }
        }
        renderStart(container);
      };
    }
    var backs = container.querySelectorAll('[data-rmd="start-back"]');
    for (var b = 0; b < backs.length; b++) {
      backs[b].onclick = function () {
        if (startChoice) {
          startChoice = null;
          renderStart(container);
        } else if (SMD.navigate) {
          SMD.navigate("projects", {});
        }
      };
    }
    var tutLaunch = container.querySelector('[data-rmd="start-tut-launch"]');
    if (tutLaunch && startChoice) {
      tutLaunch.onclick = function () {
        var key = startChoice.key;
        startChoice = null;
        if (SMD.tutorial && SMD.tutorial.startTutorial) {
          SMD.tutorial.startTutorial(key, { reset: true });
        }
      };
    }
    var tutDefChk = container.querySelector('[data-rmd="start-tut-def"]');
    if (tutDefChk && startChoice && SMD.tutorial && SMD.tutorial.setTutorialDefault) {
      tutDefChk.onchange = function () {
        SMD.tutorial.setTutorialDefault(startChoice.key, !!this.checked);
      };
    }
    var form = container.querySelector("#rmdStartForm");
    if (form) {
      form.onsubmit = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        if (startBusy || !startChoice) return false;
        var input = form.querySelector("#rmd_start_title");
        var errBox = form.querySelector("#rmdStartErr");
        if (errBox) errBox.innerHTML = "";
        var title = (input ? input.value : "").trim();
        var startTitleErr = validateProjectTitle(title);
        if (startTitleErr) {
          if (errBox) errBox.innerHTML = '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-title-err="' + startTitleErr.code + '">' + esc(startTitleErr.message) + '</div>';
          if (input && input.focus) input.focus();
          return false;
        }
        startBusy = true;
        var submitBtn = form.querySelector('[data-rmd="start-create"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Creating"; }
        if (errBox) errBox.innerHTML = "";
        var choice = startChoice;
        createOnServer({
          title: title,
          discipline: "medicine",
          specialty: "",
          studyType: choice.studyType,
          researchQuestion: ""
        }, function (proj) {
          startBusy = false;
          startChoice = null;
          if (SMD.navigate) SMD.navigate(choice.firstScreen, { projectId: proj.id });
          else renderStart(container);
        }, function (err) {
          startBusy = false;
          if (errBox) errBox.innerHTML = bannerHtml(err);
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Create project and start"; }
        });
        return false;
      };
    }
  }

  SMD.screens.projects = {
    render: renderProjects
  };
  SMD.screens.start = {
    render: renderStart
  };

})(typeof window !== "undefined" ? window : globalThis);
