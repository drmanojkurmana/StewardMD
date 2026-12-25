/* StewardMD - ResearchMD Protocol Screen (window.SMD_RESEARCH.screens.protocol).
 * ES5 only, buildless, mobile-first. Phase 2.1: PICO/PECO builder, eligibility,
 * outcomes, time points, subgroups, version list, one-way lock with hash,
 * PROSPERO-field export. Contracts: docs/research/contracts/phase-2/schemas/protocol-*.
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
    protocol: null,
    versions: [],
    viewedVersion: null,
    viewedProtocol: null,
    framework: "PICO",
    draft: null,
    editing: false,
    startingNew: false,
    showLockConfirm: false,
    busy: false,
    announce: "",
    ai: null
  };
  var seq = 0;

  function p2() { return SMD.p2 || {}; }

  function isObservationalStudy(project) {
    var t = String((project && (project.studyType || project.study_type)) || "").toLowerCase();
    if (!t || t.indexOf("synthesis") >= 0 || t.indexOf("systematic review") >= 0 || t.indexOf("meta-analysis") >= 0 || t.indexOf("meta analysis") >= 0) {
      return false;
    }
    return t.indexOf("cross-sectional") >= 0 || t.indexOf("cross sectional") >= 0 || t.indexOf("survey") >= 0 ||
      t.indexOf("observational") >= 0 || t.indexOf("cohort") >= 0 || t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0 ||
      t.indexOf("master chart") >= 0 ||
      (t.indexOf("diagnostic") >= 0 && t.indexOf("review") < 0 && t.indexOf("synthesis") < 0);
  }

  function isPrimaryStudy(project) {
    var t = String((project && (project.studyType || project.study_type)) || "").toLowerCase();
    if (!t || t.indexOf("synthesis") >= 0 || t.indexOf("systematic review") >= 0 || t.indexOf("meta-analysis") >= 0 || t.indexOf("meta analysis") >= 0 || t.indexOf("diagnostic accuracy review") >= 0) {
      return false;
    }
    return isObservationalStudy(project) || t.indexOf("rct") >= 0 || t.indexOf("randomized") >= 0 || t.indexOf("randomised") >= 0 || t.indexOf("trial") >= 0;
  }

  function injectCss() {
    var D = G.document;
    if (!D || D.getElementById("rmdProtocolCss")) return;
    var s = D.createElement("style");
    s.id = "rmdProtocolCss";
    s.textContent = [
      "#researchMD .rmd-proto-screen { padding-bottom: max(28px, env(safe-area-inset-bottom, 0px)); }",
      "#researchMD .rmd-proto-screen .rmd-modal-footer { position: sticky; bottom: 0; background: var(--rmd-panel); z-index: 2; padding: 12px 0 max(20px, env(safe-area-inset-bottom, 0px)); margin-top: 8px; border-top: 1px solid var(--rmd-line); }",
      "#researchMD #rmdProtoErr { margin: 8px 0 4px; scroll-margin-bottom: 96px; }",
      "#researchMD #rmdProtoErr:empty { display: none; }",
      "#researchMD .rmd-proto-screen .rmd-chip { min-height: 44px; padding: 8px 14px; display: inline-flex; align-items: center; }",
      "#researchMD .rmd-proto-screen .rmd-btn-close, #researchMD .rmd-proto-screen .rmd-icon-btn { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; }",
      "#researchMD .rmd-proto-screen input[type=text], #researchMD .rmd-proto-screen textarea, #researchMD .rmd-proto-screen select { min-height: 44px; }",
      "#researchMD .rmd-mc-proto-wrap { display: flex; flex-direction: column; gap: 12px; margin-top: 8px; }",
      "#researchMD .rmd-mc-proto-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }",
      "#researchMD .rmd-mc-proto-actions .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-mc-proto-scroll { overflow-x: auto; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-panel); -webkit-overflow-scrolling: touch; }",
      "#researchMD .rmd-mc-proto-table { width: 100%; border-collapse: collapse; font: 400 13px/1.4 var(--rmd-f); color: var(--rmd-ink); min-width: 520px; }",
      "#researchMD .rmd-mc-proto-table th { background: var(--rmd-acc-soft); color: var(--rmd-ink); font: 700 12.5px/1.35 var(--rmd-f); text-align: left; padding: 9px 11px; border-bottom: 1.5px solid var(--rmd-line); white-space: nowrap; }",
      "#researchMD .rmd-mc-proto-table td { padding: 8px 11px; border-bottom: 1px solid var(--rmd-line); vertical-align: top; color: var(--rmd-mut); white-space: nowrap; }",
      "#researchMD .rmd-mc-proto-table td.rmd-mc-id { font-family: var(--rmd-mono); font-weight: 600; color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-proto-subhead { margin: 4px 0 0; font: 700 13px/1.35 var(--rmd-f); color: var(--rmd-ink); }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function acad() {
    if (SMD.academic) return SMD.academic;
    if (typeof require === "function") {
      try { return require("./research-academic-frontmatter.js"); } catch (e) {}
    }
    return null;
  }

  function readCoverMeta(pid) {
    var a = acad();
    if (a && typeof a.readMeta === "function") return a.readMeta(pid);
    if (!pid || typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return {};
    try {
      var m = JSON.parse(localStorage.getItem("smd_rmd_proto_cover_v1_" + pid) || "null");
      return (m && typeof m === "object") ? m : {};
    } catch (e) { return {}; }
  }

  function writeCoverMeta(pid, meta) {
    var a = acad();
    if (a && typeof a.writeMeta === "function") { a.writeMeta(pid, meta); return; }
    if (!pid || !meta || typeof localStorage === "undefined" || !localStorage || typeof localStorage.setItem !== "function") return;
    try { localStorage.setItem("smd_rmd_proto_cover_v1_" + pid, JSON.stringify(meta)); } catch (e) {}
  }

  function cleanCoverMeta(src) {
    var a = acad();
    if (a && typeof a.cleanMeta === "function") return a.cleanMeta(src);
    var m = src && typeof src === "object" ? src : {};
    return {
      candidate: String(m.candidate || "").trim(),
      guide: String(m.guide || "").trim(),
      coGuide: String(m.coGuide || "").trim(),
      department: String(m.department || "").trim(),
      institution: String(m.institution || "").trim(),
      session: String(m.session || "").trim()
    };
  }

  function emptyDraft() {
    var storedMeta = st.projectId ? readCoverMeta(st.projectId) : {};
    return {
      title: "",
      population: "",
      intervention: "",
      comparison: "",
      outcome: "",
      eligibility: [""],
      primary: "",
      secondary: [],
      timePoints: [],
      subgroups: [],
      coverMeta: cleanCoverMeta(storedMeta),
      synopsis: null
    };
  }

  function savedTopicFor(pid) {
    try {
      var d = JSON.parse(localStorage.getItem("smd_rmd_topic_v1_" + pid) || "null");
      return d && d.topic ? d : null;
    } catch (e) { return null; }
  }

  function frameworkForTopic(topic) {
    var t = String((topic && topic.design) || "").toLowerCase();
    if (topic && topic.intervention) return "PICO";
    if (t.indexOf("random") >= 0 || t.indexOf("trial") >= 0) return "PICO";
    return t ? "PECO" : "PICO";
  }

  /* Everything here is copied from the stored topic that the server scored;
   * no criterion, outcome or time point is invented. */
  function draftFromTopic(saved) {
    var d = emptyDraft();
    var t = (saved && saved.topic) || {};
    d.title = String(t.title || "");
    d.population = String(t.population || "");
    d.intervention = String(t.exposure || "");
    d.comparison = String(t.comparator || "");
    d.outcome = String(t.outcome || "");
    d.primary = String(t.primaryOutcome || t.outcome || "");
    if (t.population) d.eligibility = [String(t.population)];
    return d;
  }

  function draftFromContent(title, content) {
    var c = content || {};
    var pico = c.pico || {};
    var out = c.outcomes || {};
    var storedMeta = st.projectId ? readCoverMeta(st.projectId) : {};
    var cMeta = (c.coverMeta && typeof c.coverMeta === "object") ? c.coverMeta : {};
    return {
      title: title || (c.prospero && c.prospero.reviewTitle) || "",
      population: pico.population || "",
      intervention: pico.intervention || "",
      comparison: pico.comparison || "",
      outcome: pico.outcome || "",
      eligibility: (c.eligibility && c.eligibility.length) ? c.eligibility.slice() : [""],
      primary: out.primary || "",
      secondary: (out.secondary || []).slice(),
      timePoints: (out.timePoints || []).slice(),
      subgroups: (c.subgroups || []).slice(),
      coverMeta: cleanCoverMeta({
        candidate: cMeta.candidate || storedMeta.candidate || "",
        guide: cMeta.guide || storedMeta.guide || "",
        coGuide: cMeta.coGuide || storedMeta.coGuide || "",
        department: cMeta.department || storedMeta.department || "",
        institution: cMeta.institution || storedMeta.institution || "",
        session: cMeta.session || storedMeta.session || ""
      }),
      synopsis: (c.synopsis && typeof c.synopsis === "object") ? c.synopsis : null
    };
  }

  function cleanList(arr) {
    var out = [];
    for (var i = 0; i < (arr || []).length; i++) {
      var v = String(arr[i] == null ? "" : arr[i]).trim();
      if (v) out.push(v);
    }
    return out;
  }

  function buildContent(draft, existing) {
    var prospero = {};
    var old = (existing && existing.prospero) || {};
    for (var k in old) {
      if (k !== "framework" && Object.prototype.hasOwnProperty.call(old, k)) prospero[k] = old[k];
    }
    prospero.framework = st.framework;
    if (draft.title.trim()) prospero.reviewTitle = draft.title.trim();
    var content = {
      pico: {
        population: draft.population.trim(),
        intervention: draft.intervention.trim(),
        comparison: draft.comparison.trim(),
        outcome: draft.outcome.trim()
      },
      eligibility: cleanList(draft.eligibility),
      outcomes: {
        primary: draft.primary.trim(),
        secondary: cleanList(draft.secondary),
        timePoints: cleanList(draft.timePoints)
      },
      subgroups: cleanList(draft.subgroups),
      prospero: prospero
    };
    if (draft.coverMeta) {
      var cm = cleanCoverMeta(draft.coverMeta);
      if (cm.candidate || cm.guide || cm.coGuide || cm.department || cm.institution || cm.session) {
        content.coverMeta = cm;
      }
    }
    var syn = draft.synopsis || (existing && existing.synopsis) || null;
    if (syn && typeof syn === "object") content.synopsis = syn;
    return content;
  }

  function validateDraft(draft) {
    var missing = [];
    if (!draft.population.trim()) missing.push("Population");
    if (!draft.intervention.trim()) missing.push(st.framework === "PECO" ? "Exposure" : "Intervention");
    if (!draft.outcome.trim()) missing.push("Outcome");
    if (!draft.primary.trim()) missing.push("Primary outcome");
    if (!cleanList(draft.eligibility).length) missing.push("At least one eligibility criterion");
    return missing;
  }

  function load(container) {
    var mySeq = ++seq;
    st.loading = true;
    st.error = null;
    var pid = st.projectId;
    SMD.api.request("GET", "/v1/projects/" + encodeURIComponent(pid) + "/protocols?limit=100").then(function (data) {
      if (mySeq !== seq) return;
      var list = (data && data.protocols) || [];
      // Group versions by protocol id; work on the most recently created
      // protocol (a locked one is replaced by "Start New Protocol").
      var byId = {};
      var i;
      for (i = 0; i < list.length; i++) {
        var row = list[i];
        if (!byId[row.id]) byId[row.id] = [];
        byId[row.id].push(row);
      }
      var newestId = null;
      var newestTs = -1;
      for (var pidKey in byId) {
        if (!Object.prototype.hasOwnProperty.call(byId, pidKey)) continue;
        for (i = 0; i < byId[pidKey].length; i++) {
          if ((byId[pidKey][i].createdTs || 0) > newestTs) {
            newestTs = byId[pidKey][i].createdTs || 0;
            newestId = pidKey;
          }
        }
      }
      var group = newestId ? byId[newestId] : [];
      group.sort(function (a, b) { return (b.version || 0) - (a.version || 0); });
      st.versions = group;
      if (!group.length) {
        st.protocol = null;
        st.loaded = true;
        st.loading = false;
        render(container);
        return;
      }
      return SMD.api.request("GET", "/v1/protocols/" + encodeURIComponent(newestId)).then(function (one) {
        if (mySeq !== seq) return;
        st.protocol = (one && one.protocol) || group[0];
        st.framework = (st.protocol.content && st.protocol.content.prospero && st.protocol.content.prospero.framework) === "PECO" ? "PECO" : "PICO";
        st.loaded = true;
        st.loading = false;
        render(container);
      });
    }).catch(function (err) {
      if (mySeq !== seq) return;
      var curProj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
      var isLocalTut = curProj && (curProj.tutorial || curProj.practice || !curProj.serverId);
      var status = (err && (err.status || err.statusCode)) || 0;
      if (isLocalTut && (status === 403 || status === 404)) {
        st.protocol = null;
        st.versions = [];
        st.error = null;
        st.loading = false;
        st.loaded = true;
        render(container);
        return;
      }
      st.loading = false;
      st.loaded = true;
      st.error = err;
      render(container);
    });
  }

  function reload(container) {
    st.loaded = false;
    st.viewedVersion = null;
    st.viewedProtocol = null;
    render(container);
  }

  function render(container) {
    injectCss();
    var store = SMD.store;
    var project = store ? store.getActiveProject() : null;
    if (!project) {
      container.innerHTML = '<div class="rmd-empty-state"><h3>No project selected</h3><p>Open a project to build its protocol.</p><button type="button" class="rmd-btn rmd-btn-primary" data-rmd="to-projects">Go to Projects</button></div>';
      var toP = container.querySelector('[data-rmd="to-projects"]');
      if (toP) toP.onclick = function () { SMD.navigate("projects"); };
      return;
    }
    if (st.projectId !== project.id) {
      st.projectId = project.id;
      st.loaded = false;
      st.loading = false;
      st.error = null;
      st.protocol = null;
      st.versions = [];
      st.viewedVersion = null;
      st.viewedProtocol = null;
      st.draft = null;
      st.editing = false;
      st.startingNew = false;
      st.showLockConfirm = false;
      st.busy = false;
      st.announce = "";
      st.ai = null;
    }
    if (!st.loaded && !st.loading) {
      container.innerHTML = '<div class="rmd-p2-screen">' + p2().loadingHtml("Loading protocol") + '</div>';
      load(container);
      return;
    }

    var role = project.role || "owner";
    var canEdit = role === "owner" || role === "editor";
    var canLock = role === "owner";
    var proto = st.viewedProtocol || st.protocol;
    var isLocked = proto && proto.status === "locked";
    var h = [];

    h.push('<div class="rmd-p2-screen rmd-proto-screen">');
    h.push('<div class="rmd-screen-header">');
    h.push('<div><h2 class="rmd-screen-title">Protocol</h2>');
    h.push('<p class="rmd-screen-subtitle">' + esc(project.title) + '</p></div>');
    if (proto) {
      h.push('<div class="rmd-card-badges">');
      h.push('<span class="rmd-version-tag">v' + (proto.version || 1) + '</span>');
      h.push(isLocked
        ? '<span class="rmd-badge rmd-badge-pill">Locked</span>'
        : '<span class="rmd-badge rmd-badge-soft">Draft</span>');
      h.push('</div>');
    }
    h.push('</div>');

    if (st.announce) {
      h.push('<div class="rmd-banner rmd-banner-info" aria-live="polite">' + esc(st.announce) + '</div>');
    }
    if (st.error) h.push(p2().errHtml(st.error, st.error.code === "invalid_protocol" ? null : "proto-retry"));
    if (st.loading) h.push(p2().loadingHtml("Loading protocol"));

    if (st.viewedVersion != null && st.viewedProtocol) {
      h.push('<div class="rmd-banner rmd-banner-warn">Viewing version ' + st.viewedVersion + ' (read-only).');
      h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="proto-back-latest">Back to Latest Version</button></div>');
    }

    if (!proto && !st.editing && st.loaded) {
      var topicReady = savedTopicFor(project.id);
      var primaryProj = isPrimaryStudy(project);
      h.push('<div class="rmd-empty-state">');
      h.push('<h3>No protocol yet</h3>');
      h.push('<p>' + (primaryProj
        ? 'Define the study question, eligibility criteria and outcomes before collecting data. The protocol is locked with a timestamped hash once it is final.'
        : 'Define the question, eligibility and outcomes before any screening. The protocol is locked with a timestamped hash once it is final.') + '</p>');
      if (topicReady) h.push('<p class="rmd-muted">Your chosen topic is ready. Create Protocol fills the question and outcomes from it so you can check and edit them.</p>');
      if (canEdit) h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="proto-create">' +
        (topicReady ? "Create Protocol from your topic" : "Create Protocol") + '</button>');
      else h.push('<p class="rmd-muted">Only an owner or editor can create the protocol.</p>');
      if (!primaryProj) {
        h.push('<div class="rmd-card" style="margin-top:14px;text-align:left;" data-rmd-prospero-guide="1">');
        h.push('  <h4 style="margin:0 0 6px;">PROSPERO Registration Guide (No ID Yet?)</h4>');
        h.push('  <p class="rmd-muted" style="margin:0 0 6px;"><strong>What PROSPERO is:</strong> The international prospective register for systematic reviews (NIHR/York). Journals require registration before screening starts.</p>');
        h.push('  <ol style="margin:0 0 6px;padding-left:18px;font-size:13px;">');
        h.push('    <li>Tap <strong>Create Protocol</strong> above to draft your PICO, eligibility, and outcomes here first.</li>');
        h.push('    <li>Register free at <strong>crd.york.ac.uk/prospero</strong> and paste your real <code>CRD420...</code> ID once issued.</li>');
        h.push('    <li><strong>Never invent an ID:</strong> if you have not registered yet, leave PROSPERO blank and note it honestly in your manuscript.</li>');
        h.push('  </ol>');
        h.push('</div>');
      }
      h.push('</div>');
    }

    if (st.editing && st.draft) {
      if (!st.ai) st.ai = SMD.ai.state();
      h.push(renderForm(canEdit, project));
    } else if (proto) {
      h.push(renderView(proto, canEdit, canLock, project));
    }

    if (st.versions.length) {
      h.push(renderVersions(proto));
    }

    if (st.showLockConfirm && proto) {
      h.push(renderLockConfirm(proto));
    }

    h.push('</div>');
    container.innerHTML = h.join("\n");
    bindEvents(container, project);
  }

  function fieldListHtml(label, key, items, placeholder, max) {
    var h = [];
    h.push('<div class="rmd-field">');
    h.push('<label>' + esc(label) + '</label>');
    h.push('<div class="rmd-field-list">');
    for (var i = 0; i < items.length; i++) {
      h.push('<div class="rmd-field-list-row">');
      h.push('<input type="text" data-rmd-list="' + key + '" data-rmd-idx="' + i + '" maxlength="' + max + '" value="' + esc(items[i]) + '" placeholder="' + esc(placeholder) + '" aria-label="' + esc(label) + ' ' + (i + 1) + '" autocomplete="off">');
      h.push('<button type="button" class="rmd-icon-btn rmd-icon-danger" data-rmd-remove="' + key + '" data-rmd-idx="' + i + '" aria-label="Remove ' + esc(label) + ' ' + (i + 1) + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>');
      h.push('</div>');
    }
    h.push('</div>');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-add="' + key + '">Add</button>');
    h.push('</div>');
    return h.join("\n");
  }

  function renderForm(canEdit, project) {
    var d = st.draft;
    var peco = st.framework === "PECO";
    var primaryProj = isPrimaryStudy(project);
    var obsProj = isObservationalStudy(project);
    var h = [];
    h.push('<div class="rmd-form-card">');
    h.push('<div class="rmd-detail-header"><h3 class="rmd-detail-title">' + (st.protocol && !st.startingNew ? "Edit Protocol (saves as v" + ((st.protocol.version || 1) + 1) + ")" : "New Protocol") + '</h3>');
    h.push('<button type="button" class="rmd-btn-close" data-rmd="proto-cancel" aria-label="Cancel editing">&times;</button></div>');
    h.push('<form id="rmdProtoForm" class="rmd-form" novalidate>');

    if (canEdit && st.ai) h.push(SMD.ai.barHtml(st.ai, { task: "protocol", label: "protocol" }));

    h.push('<div class="rmd-field"><label for="rmd_proto_title">' + (primaryProj ? "Study Title" : "Review Title") + '</label>');
    h.push('<input type="text" id="rmd_proto_title" maxlength="240" value="' + esc(d.title) + '" placeholder="' + (obsProj ? "e.g. Screen time and sleep quality" : "e.g. BCG vaccine for TB prevention") + '" autocomplete="off">' + SMD.ai.noteHtml(st.ai, "title") + '</div>');

    h.push('<div class="rmd-field"><span class="rmd-section-label">Question Framework</span>');
    h.push('<div class="rmd-filter-tabs" role="group" aria-label="Question framework">');
    h.push('<button type="button" class="rmd-chip' + (!peco ? " rmd-chip-active" : "") + '" data-rmd-framework="PICO">PICO (intervention)</button>');
    h.push('<button type="button" class="rmd-chip' + (peco ? " rmd-chip-active" : "") + '" data-rmd-framework="PECO">PECO (exposure)</button>');
    h.push('</div></div>');

    h.push('<div class="rmd-form-row">');
    h.push('<div class="rmd-field"><label for="rmd_proto_pop">Population (who was studied) <span class="rmd-req">*</span></label>');
    h.push('<textarea id="rmd_proto_pop" data-rmd-pico="population" rows="2" maxlength="2000" placeholder="' + (obsProj ? "e.g. Medical students aged 18-25" : "e.g. Adults with latent TB") + '">' + esc(d.population) + '</textarea>' + SMD.ai.noteHtml(st.ai, "population") + '</div>');
    h.push('<div class="rmd-field"><label for="rmd_proto_int">' + (peco ? "Exposure (what people were exposed to)" : "Intervention (what was given or done)") + ' <span class="rmd-req">*</span></label>');
    h.push('<textarea id="rmd_proto_int" data-rmd-pico="intervention" rows="2" maxlength="2000" placeholder="' + (peco ? "e.g. Screen time >= 2 hrs/night" : "e.g. BCG vaccine at birth") + '">' + esc(d.intervention) + '</textarea>' + SMD.ai.noteHtml(st.ai, "intervention") + '</div>');
    h.push('</div>');
    h.push('<div class="rmd-form-row">');
    h.push('<div class="rmd-field"><label for="rmd_proto_cmp">' + (peco ? "Comparator (the unexposed group)" : "Comparison (what it was compared with)") + '</label>');
    h.push('<textarea id="rmd_proto_cmp" data-rmd-pico="comparison" rows="2" maxlength="2000" placeholder="' + (peco ? "e.g. Screen time < 2 hrs/night" : "e.g. No vaccine or placebo") + '">' + esc(d.comparison) + '</textarea>' + SMD.ai.noteHtml(st.ai, "comparison") + '</div>');
    h.push('<div class="rmd-field"><label for="rmd_proto_out">Outcome (what was measured) <span class="rmd-req">*</span></label>');
    h.push('<textarea id="rmd_proto_out" data-rmd-pico="outcome" rows="2" maxlength="2000" placeholder="' + (obsProj ? "e.g. Poor sleep (PSQI > 5)" : "e.g. Active TB incidence") + '">' + esc(d.outcome) + '</textarea>' + SMD.ai.noteHtml(st.ai, "outcome") + '</div>');
    h.push('</div>');

    h.push(fieldListHtml("Eligibility Criteria (who can be included) *", "eligibility", d.eligibility, primaryProj ? "e.g. Consented adult patients" : "e.g. Randomized trials only", 500));
    h.push(SMD.ai.noteHtml(st.ai, "eligibility"));

    h.push('<div class="rmd-field"><label for="rmd_proto_primary">Primary Outcome (the main result measured) <span class="rmd-req">*</span></label>');
    h.push('<input type="text" id="rmd_proto_primary" data-rmd-out="primary" maxlength="500" value="' + esc(d.primary) + '" placeholder="' + (obsProj ? "e.g. Poor sleep (PSQI > 5)" : "e.g. Confirmed TB at follow-up") + '" autocomplete="off">' + SMD.ai.noteHtml(st.ai, "primary") + '</div>');
    h.push(fieldListHtml("Secondary Outcomes (other results measured)", "secondary", d.secondary, "e.g. All-cause mortality", 500));
    h.push(SMD.ai.noteHtml(st.ai, "secondary"));
    h.push(fieldListHtml("Time Points (when outcomes were measured)", "timePoints", d.timePoints, "e.g. 12 months", 200));
    h.push(SMD.ai.noteHtml(st.ai, "timePoints"));
    h.push(fieldListHtml("Planned Subgroups (groups analysed separately)", "subgroups", d.subgroups, "e.g. Age under 5 years", 500));
    h.push(SMD.ai.noteHtml(st.ai, "subgroups"));

    var cmForm = cleanCoverMeta(d.coverMeta);
    h.push('<details class="rmd-proto-cover-form" style="margin:12px 0;padding:10px 12px;border:1px solid var(--rmd-line);border-radius:10px;background:var(--rmd-fill);"' + ((cmForm.candidate || cmForm.guide || cmForm.department || cmForm.institution) ? ' open' : '') + '>');
    h.push('  <summary style="cursor:pointer;font-weight:600;color:var(--rmd-ink);">' + (primaryProj ? "Thesis Cover Page &amp; Institutional Details (for PDF export)" : "Cover Page &amp; Institutional Details (for PDF export)") + '</summary>');
    h.push('  <div class="rmd-form-row" style="margin-top:10px;">');
    h.push('    <div class="rmd-field"><label for="rmd_proto_cand">Candidate Name</label><input type="text" id="rmd_proto_cand" data-rmd-cover="candidate" maxlength="140" value="' + esc(cmForm.candidate) + '" placeholder="e.g. Dr. A. Resident"></div>');
    h.push('    <div class="rmd-field"><label for="rmd_proto_guide">Thesis Guide / Supervisor</label><input type="text" id="rmd_proto_guide" data-rmd-cover="guide" maxlength="160" value="' + esc(cmForm.guide) + '" placeholder="e.g. Prof. B. Faculty, MD"></div>');
    h.push('  </div>');
    h.push('  <div class="rmd-form-row">');
    h.push('    <div class="rmd-field"><label for="rmd_proto_coguide">Co-Guide (optional)</label><input type="text" id="rmd_proto_coguide" data-rmd-cover="coGuide" maxlength="160" value="' + esc(cmForm.coGuide) + '" placeholder="e.g. Dr. C. Assoc. Prof."></div>');
    h.push('    <div class="rmd-field"><label for="rmd_proto_dept">Department</label><input type="text" id="rmd_proto_dept" data-rmd-cover="department" maxlength="160" value="' + esc(cmForm.department) + '" placeholder="e.g. General Medicine"></div>');
    h.push('  </div>');
    h.push('  <div class="rmd-form-row">');
    h.push('    <div class="rmd-field"><label for="rmd_proto_inst">Institution / Medical College</label><input type="text" id="rmd_proto_inst" data-rmd-cover="institution" maxlength="180" value="' + esc(cmForm.institution) + '" placeholder="e.g. Govt. Medical College"></div>');
    h.push('    <div class="rmd-field"><label for="rmd_proto_sess">Course &amp; Academic Session</label><input type="text" id="rmd_proto_sess" data-rmd-cover="session" maxlength="100" value="' + esc(cmForm.session) + '" placeholder="e.g. MD / DNB (2025-28)"></div>');
    h.push('  </div>');
    h.push('</details>');

    h.push('<div id="rmdProtoErr" data-rmd-proto-err-box="1">' + (st.error && st.error.message ? '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-proto-inline-err="1">' + esc(st.error.message) + '</div>' : '') + '</div>');
    h.push('<p class="rmd-muted" data-rmd-proto-autosave="1" style="margin:2px 0 4px;font-size:12px;">' + (st.dirty ? 'Unsaved draft autosaved on this phone. Tap Save to keep it as a version.' : 'Draft autosaves on this phone while you type.') + '</p>');
    h.push('<div class="rmd-modal-footer" data-rmd-proto-footer="1">');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-cancel">Cancel</button>');
    if (canEdit) {
      h.push('<button type="submit" class="rmd-btn rmd-btn-primary" data-rmd="proto-save"' + (st.busy ? " disabled" : "") + '>' + (st.busy ? "Saving…" : (st.protocol && !st.startingNew ? "Save as Version " + ((st.protocol.version || 1) + 1) : "Create Draft Protocol")) + '</button>');
    }
    h.push('</div>');
    h.push('</form></div>');
    return h.join("\n");
  }

  function renderView(proto, canEdit, canLock, project) {
    var c = proto.content || {};
    var pico = c.pico || {};
    var out = c.outcomes || {};
    var peco = c.prospero && c.prospero.framework === "PECO";
    var locked = proto.status === "locked";
    var primaryProj = isPrimaryStudy(project);
    var h = [];

    if (locked) {
      h.push('<div class="rmd-lock-box">');
      h.push('<strong>Locked ' + esc(p2().fmtTs(proto.lockedAt)) + '</strong>');
      h.push('<span>This version cannot be edited. Screening uses this exact content. To change anything, create a new protocol.</span>');
      h.push('<span class="rmd-lock-hash" translate="no">Hash: ' + esc(proto.lockHash || "") + '</span>');
      h.push('</div>');
    }

    h.push('<div class="rmd-card">');
    var reviewTitle = (c.prospero && c.prospero.reviewTitle) || "";
    if (reviewTitle) h.push('<h3 class="rmd-card-heading">' + esc(reviewTitle) + '</h3>');
    h.push('<dl class="rmd-proto-view">');
    h.push('<dt>Framework</dt><dd>' + (peco ? "PECO (exposure)" : "PICO (intervention)") + '</dd>');
    h.push('<dt>Population</dt><dd>' + esc(pico.population || "") + '</dd>');
    h.push('<dt>' + (peco ? "Exposure" : "Intervention") + '</dt><dd>' + esc(pico.intervention || "") + '</dd>');
    h.push('<dt>' + (peco ? "Comparator" : "Comparison") + '</dt><dd>' + esc(pico.comparison || "Not specified") + '</dd>');
    h.push('<dt>Outcome</dt><dd>' + esc(pico.outcome || "") + '</dd>');
    h.push('<dt>Eligibility</dt><dd><ul>');
    var elig = c.eligibility || [];
    for (var i = 0; i < elig.length; i++) h.push('<li>' + esc(elig[i]) + '</li>');
    h.push('</ul></dd>');
    h.push('<dt>Primary Outcome</dt><dd>' + esc(out.primary || "") + '</dd>');
    if (out.secondary && out.secondary.length) {
      h.push('<dt>Secondary Outcomes</dt><dd><ul>');
      for (var s = 0; s < out.secondary.length; s++) h.push('<li>' + esc(out.secondary[s]) + '</li>');
      h.push('</ul></dd>');
    }
    if (out.timePoints && out.timePoints.length) {
      h.push('<dt>Time Points</dt><dd>' + esc(out.timePoints.join("; ")) + '</dd>');
    }
    if (c.subgroups && c.subgroups.length) {
      h.push('<dt>Planned Subgroups</dt><dd><ul>');
      for (var g = 0; g < c.subgroups.length; g++) h.push('<li>' + esc(c.subgroups[g]) + '</li>');
      h.push('</ul></dd>');
    }
    h.push('</dl>');

    if (st.viewedVersion == null) {
      h.push('<div class="rmd-card-actions">');
      if (primaryProj) {
        h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="proto-xlsx-template">Download Excel (.xlsx)</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-docx">Download Protocol (DOCX)</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-pdf">Download Protocol (PDF)</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-csv-template">Master Chart Template (.csv)</button>');
      } else {
        h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="proto-xlsx-template">Download Excel (.xlsx)</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-prospero">Export PROSPERO Fields</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-docx">Download Protocol (DOCX)</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-pdf">Download Protocol (PDF)</button>');
      }
      if (!locked && canEdit) {
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-edit">Edit &amp; Save New Version</button>');
      }
      if (!locked && canLock) {
        h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="proto-lock">Lock Protocol</button>');
      }
      if (locked && canEdit) {
        h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="proto-create">Start New Protocol</button>');
      }
      h.push('</div>');
      if (!locked && !canEdit) {
        h.push('<p class="rmd-muted">Only an owner or editor can edit or lock the protocol.</p>');
      }
    }
    h.push('</div>');
    var viewCover = cleanCoverMeta((c && c.coverMeta) || (project && readCoverMeta(project.id)));
    var acMod = acad();
    var viewTitle = ((c.prospero && c.prospero.reviewTitle) || (project && project.title) || "Thesis Protocol").trim();
    if (acMod && typeof acMod.renderCoverSetupHtml === "function") {
      h.push(acMod.renderCoverSetupHtml(viewTitle, viewCover, { docMode: "protocol" }));
    } else {
      h.push('<div class="rmd-card" style="padding:12px 16px;">');
      h.push('  <details' + ((viewCover.candidate || viewCover.guide || viewCover.department || viewCover.institution) ? '' : ' open') + '>');
      h.push('    <summary style="cursor:pointer;font-weight:600;color:var(--rmd-ink);">Cover Page Details for Protocol PDF' + (viewCover.candidate ? (' - ' + esc(viewCover.candidate)) : ' (add Candidate &amp; Guide name before PDF download)') + '</summary>');
      h.push('    <div class="rmd-form-row" style="margin-top:10px;">');
      h.push('      <div class="rmd-field"><label for="rmd_v_cand">Candidate Name</label><input type="text" id="rmd_v_cand" data-rmd-vcover="candidate" maxlength="140" value="' + esc(viewCover.candidate) + '" placeholder="e.g. Dr. A. Resident, MD Postgraduate"></div>');
      h.push('      <div class="rmd-field"><label for="rmd_v_guide">Thesis Guide</label><input type="text" id="rmd_v_guide" data-rmd-vcover="guide" maxlength="160" value="' + esc(viewCover.guide) + '" placeholder="e.g. Prof. B. Senior Faculty, MD"></div>');
      h.push('    </div>');
      h.push('    <div class="rmd-form-row">');
      h.push('      <div class="rmd-field"><label for="rmd_v_dept">Department</label><input type="text" id="rmd_v_dept" data-rmd-vcover="department" maxlength="160" value="' + esc(viewCover.department) + '" placeholder="e.g. Department of Cardiology / Medicine"></div>');
      h.push('      <div class="rmd-field"><label for="rmd_v_inst">Institution</label><input type="text" id="rmd_v_inst" data-rmd-vcover="institution" maxlength="180" value="' + esc(viewCover.institution) + '" placeholder="e.g. Medical College & Hospital"></div>');
      h.push('    </div>');
      h.push('  </details>');
      h.push('</div>');
    }
    var fullSecs = buildCompleteProtocolSections(proto, project);
    h.push('<div class="rmd-card" data-rmd-proto-complete="1">');
    h.push('<h3 class="rmd-card-heading">Complete Thesis Protocol &amp; Synopsis (' + fullSecs.length + ' sections)</h3>');
    h.push('<div class="rmd-banner rmd-banner-info" role="status"><strong>Ethics &amp; Registration Status:</strong> Institutional Ethics Committee (IEC) approval and prospective CTRI registration are required before recruiting the first patient.</div>');
    h.push('<details style="margin-top:8px;"><summary style="cursor:pointer;font-weight:600;">Preview all ' + fullSecs.length + ' protocol sections (including CRF proforma, data dictionary template &amp; timeline)</summary>');
    for (var fsi = 0; fsi < fullSecs.length; fsi++) {
      if (String(fullSecs[fsi].heading || "").indexOf("26.") === 0) {
        h.push(renderMasterChartSectionCard(proto, project, fullSecs[fsi].heading));
      } else {
        h.push('<div class="rmd-proto-sec-card"><strong class="rmd-proto-sec-head">' + esc(fullSecs[fsi].heading) + '</strong><p class="rmd-proto-sec-body">' + esc(fullSecs[fsi].text) + '</p></div>');
      }
    }
    h.push('</details></div>');
    return h.join("\n");
  }

  function buildCompleteProtocolSections(proto, project) {
    var c = (proto && proto.content) || {};
    var pico = c.pico || {};
    var out = c.outcomes || {};
    var syn = (c.synopsis && typeof c.synopsis === "object") ? c.synopsis : {};
    var saved = savedTopicFor(project && project.id);
    var top = (saved && saved.topic) || {};
    var intake = (saved && saved.intake) || {};
    var title = ((c.prospero && c.prospero.reviewTitle) || (project && project.title) || "Thesis Protocol").trim();
    var pop = pico.population || top.population || "Eligible adult patients presenting to the study department";
    var exp = pico.intervention || top.exposure || "Primary exposure or intervention variable";
    var cmp = pico.comparison || top.comparator || "Appropriate comparator or unexposed group";
    var outc = pico.outcome || top.outcome || "Primary clinical or laboratory outcome";
    var elig = (Array.isArray(c.eligibility) && c.eligibility.length) ? c.eligibility : ["Adults meeting diagnostic inclusion criteria and providing written informed consent", "Exclude acute confounding illness or incomplete baseline records"];
    var prim = out.primary || outc;
    var secOut = (Array.isArray(out.secondary) && out.secondary.length) ? out.secondary.join("; ") : "Secondary clinical severity, lab correlates, and subgroup comparisons";
    var setting = (intake.setting ? String(intake.setting) : "Tertiary teaching hospital outpatient department and inpatient medical wards");
    var duration = (intake.months ? (intake.months + " months") : (top.durationMonths ? (top.durationMonths + " months") : "18 months"));
    var design = (project && (project.studyType || project.design)) || top.design || "Observational study";
    var synSs = (syn.sampleSize && typeof syn.sampleSize === "object") ? syn.sampleSize : null;
    var ssPara = (synSs && synSs.justification) || top.sampleSizeExplanation || top.sampleSizeNote || "Sample size estimated at two-sided alpha = 0.05 and 80% power, inflated by 10% for incomplete records or attrition.";
    if (synSs && synSs.targetN && ssPara.indexOf(String(synSs.targetN)) < 0) {
      ssPara = "Target sample size: n = " + synSs.targetN + (synSs.method ? (" (" + synSs.method + ")") : "") + ". " + ssPara;
    }
    var dataFields = (Array.isArray(syn.dataVariables) && syn.dataVariables.length)
      ? syn.dataVariables.map(function (dv) { return (dv && (dv.label || dv.key)) || ""; }).filter(Boolean)
      : ((Array.isArray(top.dataToCollect) && top.dataToCollect.length) ? top.dataToCollect : ["Patient ID (anonymised)", "Age (years)", "Sex", "Clinical duration / comorbidities", exp, outc]);
    var schema = buildMasterChartSchema(proto, project);
    var crfLines = [
      "Case Record Form (CRF) / Study Proforma Structure (strictly de-identified, coded by study_id):",
      "| # | Field / Parameter | Type / Unit | Recording Format / Allowed Coding |",
      "|---|---|---|---|"
    ];
    for (var di = 0; di < dataFields.length; di++) {
      var scMatch = schema[di + 1] || null;
      crfLines.push("| " + (di + 1) + " | " + String(dataFields[di] || "").replace(/\|/g, "/") + " | " + (scMatch ? (scMatch.type + (scMatch.unit && scMatch.unit !== "-" ? (" (" + scMatch.unit + ")") : "")) : "Clinical entry") + " | " + (scMatch ? scMatch.coding.replace(/\|/g, "/") : "__________________________") + " |");
    }
    var dictTable = [
      "De-identified Master Chart Data Dictionary (one row per participant, zero PHI):",
      "| Column | Type | Unit | Coding / Operational Definition |",
      "|---|---|---|---|"
    ];
    for (var si = 0; si < schema.length; si++) {
      var col = schema[si];
      dictTable.push("| " + col.key + " | " + col.type + " | " + (col.unit || "-") + " | " + String(col.coding ? (col.coding + "; " + col.definition) : col.definition).replace(/\|/g, "/") + " |");
    }
    var previewCols = schema.slice(0, Math.min(5, schema.length));
    if (previewCols.length >= 3) {
      dictTable.push("");
      dictTable.push("Illustrative Master Chart Dummy Layout (first " + previewCols.length + " columns; Excel .xlsx export contains all " + schema.length + " columns):");
      dictTable.push("| " + previewCols.map(function (c2) { return c2.key; }).join(" | ") + " |");
      dictTable.push("|" + previewCols.map(function () { return "---"; }).join("|") + "|");
      var r1Cells = [], r2Cells = [], r3Cells = [];
      for (var pvi = 0; pvi < previewCols.length; pvi++) {
        var pc = previewCols[pvi];
        if (pvi === 0) {
          r1Cells.push("PT_001"); r2Cells.push("PT_002"); r3Cells.push("PT_003");
        } else if (pc.key === "age_years") {
          r1Cells.push("54"); r2Cells.push("62"); r3Cells.push("47");
        } else if (pc.key === "sex") {
          r1Cells.push("1 (M)"); r2Cells.push("2 (F)"); r3Cells.push("1 (M)");
        } else if (pc.type === "number") {
          r1Cells.push(pc.sample || "1.8"); r2Cells.push("2.4"); r3Cells.push("0.9");
        } else {
          r1Cells.push(pc.sample || "Recorded"); r2Cells.push("[entry]"); r3Cells.push("[entry]");
        }
      }
      dictTable.push("| " + r1Cells.join(" | ") + " |");
      dictTable.push("| " + r2Cells.join(" | ") + " |");
      dictTable.push("| " + r3Cells.join(" | ") + " |");
    }
    var ssExtraLines = [ssPara];
    if (synSs && synSs.formula) ssExtraLines.push("**Formula Applied:** " + synSs.formula);
    if (synSs && synSs.workingExample) ssExtraLines.push("**Worked Sample Size Plug-in:** " + synSs.workingExample);
    var ssTable = [
      ssExtraLines.join("\n\n"),
      "",
      "| Parameter | Prespecified Assumption | Justification / Verification |",
      "|---|---|---|",
      "| Study Type & Design | " + String(design).replace(/\|/g, "/") + " | Matched to primary research question (" + ((c.prospero && c.prospero.framework === "PECO") ? "PECO" : "PICO") + ") |",
      "| Type I Error (two-sided alpha) | 0.05 (Z = 1.96) | Standard 95% confidence level for PG thesis inference |",
      "| Statistical Power (1 - beta) | 80% (Z = 0.84) | Standard minimum power to avoid Type II false-negative error |",
      "| Effect / Prevalence Basis | " + String(top.sampleSizeBasis || "Published regional benchmark / pilot distribution").replace(/\|/g, "/") + " | Anchored to verified literature in Section 24 |",
      "| Attrition / Incomplete Data Buffer | +10% inflation added to base n | Protects power against missing investigations or loss to follow-up |",
      "| Governance Sign-off | Pending thesis guide & biostatistician | Final n locked prior to Institutional Ethics Committee submission |"
    ].join("\n");
    var ethicsChecklist = [
      "Status: Institutional Ethics Committee (IEC) approval PENDING (must be obtained in writing prior to enrolling any participant). Prospective CTRI registration required for interventional trials and recommended for thesis transparency.",
      "",
      "| Safeguard Domain | ICMR 2017 / Institutional Requirement | Operational Protocol Measure |",
      "|---|---|---|",
      "| Ethics Clearance | Written IEC approval before first patient | Recruitment blocked until formal IEC letter is issued |",
      "| Risk-Benefit Profile | Minimal or justified clinical risk | Only clinically indicated or protocol-approved sampling performed |",
      "| Autonomy & Voluntariness | Uncoerced written informed consent | Bilingual PIS + ICF administered prior to enrolment; withdrawal anytime |",
      "| Privacy & Data Security | Coded IDs only; zero PHI in analysis | Names/MRNs isolated in offline password-protected linkage log |"
    ].join("\n");
    var ganttLines = [
      "Indicative " + duration + " postgraduate thesis execution schedule:",
      "| Research Activity / Phase | Months 1-2 | Months 3-4 | Months 5-13 | Months 14-15 | Months 16-18 |",
      "|---|---|---|---|---|---|",
      "| Topic Finalization & Literature Review | [####] | | | | |",
      "| Synopsis & CRF Pre-testing | [####] | [##] | | | |",
      "| IEC Submission & Clearance | | [####] | | | |",
      "| Participant Recruitment & Data Collection | | | [########] | | |",
      "| Master Chart Audit & Statistical Analysis | | | | [####] | |",
      "| Thesis Drafting, Plagiarism & Final Submission | | | | [##] | [####] |"
    ].join("\n");
    var refs = [];
    if (Array.isArray(syn.references) && syn.references.length) {
      for (var sri = 0; sri < syn.references.length; sri++) {
        var srp = syn.references[sri];
        if (typeof srp === "string" && srp.trim()) refs.push(srp.trim());
        else if (srp && (srp.citation || srp.pmid || srp.title)) {
          refs.push(srp.citation || ((srp.authors ? srp.authors + ". " : "") + (srp.title || "") + (srp.journal ? " " + srp.journal + "." : "") + (srp.year ? " " + srp.year + "." : "") + (srp.pmid ? " PMID: " + srp.pmid + "." : "")));
        }
      }
    }
    if (!refs.length && top && Array.isArray(top.readingList)) {
      for (var ri = 0; ri < top.readingList.length; ri++) {
        var rp = top.readingList[ri];
        if (rp && (rp.pmid || rp.title)) {
          refs.push((rp.authors ? rp.authors + ". " : "") + (rp.title || "") + (rp.journal ? " " + rp.journal + "." : "") + (rp.year ? " " + rp.year + "." : "") + (rp.pmid ? " PMID: " + rp.pmid + "." : ""));
        }
      }
    }
    if (!refs.length) refs.push("Verify and insert PubMed / Europe PMC references saved in the Literature Search tab before final submission.");

    var eligText = "";
    if (Array.isArray(syn.inclusionCriteria) && syn.inclusionCriteria.length && Array.isArray(syn.exclusionCriteria) && syn.exclusionCriteria.length) {
      eligText = "**Inclusion Criteria:**\n" +
        syn.inclusionCriteria.map(function (inc, i1) { return (i1 + 1) + ". " + inc; }).join("\n") +
        "\n\n**Exclusion Criteria:**\n" +
        syn.exclusionCriteria.map(function (exc, i2) { return (i2 + 1) + ". " + exc; }).join("\n");
    } else {
      eligText = elig.map(function (e, idx) { return (idx + 1) + ". " + e; }).join("\n");
    }

    var objText = "**Primary Objective:** " + (syn.primaryObjective || ("To evaluate " + prim + " comparing " + exp + " vs " + cmp + ".")) +
      "\n\n**Secondary Objectives:** " + ((Array.isArray(syn.secondaryObjectives) && syn.secondaryObjectives.length) ? ("\n" + syn.secondaryObjectives.map(function (so, i3) { return "- " + so; }).join("\n")) : ("To assess " + secOut + "."));

    var opDefLines = [
      "- **Exposure / Predictor:** " + exp,
      "- **Comparator:** " + cmp,
      "- **Primary Outcome:** " + prim,
      "- **Secondary Outcomes:** " + secOut,
      "- **Confounders:** " + (top.risks || "Age, sex, disease duration, comorbidities, acute intercurrent illness, concomitant medications.")
    ];
    if (Array.isArray(syn.operationalDefinitions) && syn.operationalDefinitions.length) {
      for (var odi = 0; odi < syn.operationalDefinitions.length; odi++) {
        var opd = syn.operationalDefinitions[odi];
        if (typeof opd === "string" && opd.trim()) opDefLines.push("- " + opd.trim());
        else if (opd && opd.term) opDefLines.push("- **" + opd.term + ":** " + (opd.definition || ""));
      }
    }

    var introBody = syn.introduction || syn.rationale || top.rationale || top.summary || "Routinely available clinical and laboratory markers may aid risk stratification when integrated with standardized outcome definitions.";
    var litReviewBody = "";
    if (syn.literatureReview && typeof syn.literatureReview === "object") {
      var lrParts = [];
      if (syn.literatureReview.narrative) lrParts.push(syn.literatureReview.narrative);
      if (Array.isArray(syn.literatureReview.summaryTable) && syn.literatureReview.summaryTable.length) {
        lrParts.push("**Summary of Key Evidence Reviewed**");
        lrParts.push("| Author & Year | Design & Population | Key Findings | Conclusion |");
        lrParts.push("|---|---|---|---|");
        for (var lti = 0; lti < syn.literatureReview.summaryTable.length; lti++) {
          var lrRow = syn.literatureReview.summaryTable[lti];
          lrParts.push("| " + String(lrRow.authorYear || "-").replace(/\|/g, "/") + " | " + String(lrRow.designPopulation || "-").replace(/\|/g, "/") + " | " + String(lrRow.keyFindings || "-").replace(/\|/g, "/") + " | " + String(lrRow.conclusion || "-").replace(/\|/g, "/") + " |");
        }
      }
      litReviewBody = lrParts.join("\n\n");
    }
    if (!litReviewBody) {
      litReviewBody = top.evidenceSummary || (refs.length && refs[0].indexOf("Verify and insert") < 0 ? ("Published literature retrieved from PubMed / Europe PMC anchors the rationale and benchmark assumptions (Section 24 lists " + refs.length + " verified citation(s)).") : "Published literature was queried via PubMed and Europe PMC. Verified key citations are listed in Section 24; full critical appraisal should be cross-checked in the Search and Screening workspace.");
    }
    var methodParts = [
      syn.methodology || "Following written informed consent and IEC approval, baseline demographics, clinical history, physical parameters, and standardized laboratory investigations will be recorded on a structured Case Record Form."
    ];
    if (Array.isArray(syn.routineInvestigations) && syn.routineInvestigations.length) {
      methodParts.push("**Routine Investigations:** " + syn.routineInvestigations.join("; ") + ".");
    }
    if (Array.isArray(syn.specialInvestigations) && syn.specialInvestigations.length) {
      methodParts.push("**Special Study Investigations / Assays:** " + syn.specialInvestigations.join("; ") + ".");
    }
    var methodologyBody = methodParts.join("\n\n");
    var statBody = (syn.statisticalPlan || "Normality assessed via Shapiro-Wilk / skewness; continuous variables summarized as mean +/- SD or median (IQR). Group comparisons via Student t / Mann-Whitney U or ANOVA / Kruskal-Wallis; categorical variables via chi-square or Fisher exact test; multivariable regression adjusted for prespecified confounders; two-sided p < 0.05 significant.") +
      (syn.limitations ? ("\n\n**Anticipated Study Limitations & Mitigation:** " + syn.limitations) : "");

    return [
      { heading: "1. Title", text: title },
      { heading: "2. Background", text: "Clinical context: investigating " + exp + " in relation to " + outc + " among " + pop + " addresses a practical bedside diagnostic or prognostic need using accessible clinical investigations." },
      { heading: "3. Introduction", text: introBody },
      { heading: "4. Literature Review", text: litReviewBody },
      { heading: "5. Rationale", text: (top.whyMatters || syn.rationale || ("Evaluating " + exp + " using standardized hospital workflows provides locally relevant evidence to guide clinical evaluation and follow-up.")) },
      { heading: "6. Research Gap", text: (top.gap || "Local quantitative validation establishing the magnitude, cutoff utility, and confounder adjustment of " + exp + " vs " + outc + " remains limited.") },
      { heading: "7. Research Question", text: (project && project.researchQuestion) || title },
      { heading: "8. Aim and Objectives", text: objText },
      { heading: "9. Hypothesis", text: "**Null Hypothesis (H0):** There is no statistically significant association between " + exp + " and " + prim + ".\n\n**Alternate Hypothesis (H1):** A clinically and statistically meaningful association exists between " + exp + " and " + prim + "." },
      { heading: "10. Study Design", text: design + " (" + ((c.prospero && c.prospero.framework === "PECO") ? "PECO observational framework" : "PICO framework") + ")." },
      { heading: "11. Study Setting", text: setting },
      { heading: "12. Study Duration", text: duration + " (including synopsis approval, IEC clearance, recruitment, data cleaning, analysis, and thesis submission)." },
      { heading: "13. Study Population", text: pop },
      { heading: "14. Inclusion and Exclusion Criteria", text: eligText },
      { heading: "15. Sample Size Calculation and Assumptions", text: ssTable },
      { heading: "16. Sampling Technique", text: "Consecutive eligible consenting patients meeting inclusion criteria during the recruitment window (" + ((intake.patientsPerMonth ? intake.patientsPerMonth + " expected eligible patients/month" : "all eligible attendees")).toString() + ")." },
      { heading: "17. Methodology", text: methodologyBody },
      { heading: "18. Study Variables and Operational Definitions", text: opDefLines.join("\n") },
      { heading: "19. Data Collection Procedure", text: "Standardized clinical and laboratory measurements will be entered into a de-identified master chart (patient names, phone numbers, and MRNs excluded from analysis files) under versioned audit control." },
      { heading: "20. Statistical Analysis Plan", text: statBody },
      { heading: "21. Ethical Considerations", text: (syn.ethicsNotes ? (syn.ethicsNotes + "\n\n" + ethicsChecklist) : ethicsChecklist) },
      { heading: "22. Informed Consent Requirements", text: "Written informed consent in a language understood by the participant (Patient Information Sheet + signed Consent Form) will be obtained after explaining purpose, procedures, confidentiality, and voluntary withdrawal rights." },
      { heading: "23. Patient Confidentiality", text: "Each participant is assigned a coded study ID. Direct identifiers remain solely in a locked linkage log with the investigator; analysis master charts remain de-identified." },
      { heading: "24. References", text: refs.join("\n") },
      { heading: "25. Case Record Form (CRF) / Proforma", text: crfLines.join("\n") },
      { heading: "26. Master Chart / Data Dictionary Template", text: dictTable.join("\n") },
      { heading: "27. Study Timeline", text: ganttLines }
    ];
  }

  function pushSchemaCol(list, seen, col) {
    var k = String((col && col.key) || "").toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
    if (!k || seen[k]) return;
    seen[k] = 1;
    list.push({
      key: k,
      label: col.label || k,
      type: col.type || "text",
      unit: col.unit || "",
      coding: col.coding || "",
      definition: col.definition || "",
      sample: col.sample != null ? String(col.sample) : ""
    });
  }

  function buildMasterChartSchema(proto, project) {
    var c = (proto && proto.content) || {};
    var pico = c.pico || {};
    var out = c.outcomes || {};
    var saved = savedTopicFor(project && project.id);
    var top = (saved && saved.topic) || {};
    var cols = [];
    var seen = {};
    pushSchemaCol(cols, seen, {
      key: "study_id",
      label: "De-identified Participant ID",
      type: "text",
      unit: "-",
      coding: "Unique code (PT_001..PT_N); never enter name, phone, or MRN",
      definition: "Coded participant identifier linked only in the offline key log",
      sample: "PT_001"
    });
    var syn = (c.synopsis && typeof c.synopsis === "object") ? c.synopsis : {};
    if (Array.isArray(syn.dataVariables) && syn.dataVariables.length) {
      for (var dvi = 0; dvi < syn.dataVariables.length && cols.length < 18; dvi++) {
        var dv = syn.dataVariables[dvi];
        if (!dv || !dv.key) continue;
        pushSchemaCol(cols, seen, dv);
      }
      return cols;
    }
    var rawFields = Array.isArray(top.dataToCollect) && top.dataToCollect.length
      ? top.dataToCollect
      : ["Age (years)", "Sex", "Comorbidities / baseline severity", (pico.intervention || "Exposure group"), (out.primary || pico.outcome || "Primary outcome")];
    for (var i = 0; i < rawFields.length; i++) {
      var rf = String(rawFields[i] || "").trim();
      var low = rf.toLowerCase();
      if (!rf || (/patient\s*id|study\s*id|anonym/i.test(low) && !/age|sex|duration|stay|infection/.test(low))) continue;
      if (/\bage\b/.test(low) && /\bsex\b|\bgender\b/.test(low)) {
        pushSchemaCol(cols, seen, { key: "age_years", label: "Age", type: "number", unit: "years", coding: "Numeric integer (years)", definition: "Completed age at enrolment", sample: "54" });
        pushSchemaCol(cols, seen, { key: "sex", label: "Sex", type: "categorical", unit: "-", coding: "1=Male, 2=Female, 3=Other", definition: "Biological sex recorded at baseline", sample: "Male" });
        continue;
      }
      if (/comorbid/.test(low) && /smok/.test(low)) {
        pushSchemaCol(cols, seen, { key: "comorbidities", label: "Comorbidities", type: "text", unit: "-", coding: "None / DM / HTN / CKD / CAD / Other", definition: "Baseline chronic comorbidities verified from clinical record", sample: "DM, HTN" });
        pushSchemaCol(cols, seen, { key: "smoking_status", label: "Smoking status", type: "categorical", unit: "-", coding: "0=Never, 1=Former, 2=Current", definition: "Self-reported or charted tobacco smoking history", sample: "Never" });
        continue;
      }
      if (/procedure/.test(low) && /duration/.test(low)) {
        pushSchemaCol(cols, seen, { key: "procedure_type", label: "Procedure type", type: "text", unit: "-", coding: "Standardized operative / clinical category", definition: "Primary index procedure performed", sample: "Elective" });
        pushSchemaCol(cols, seen, { key: "procedure_duration_min", label: "Procedure duration", type: "number", unit: "min", coding: "Continuous (minutes)", definition: "Skin-to-skin or total procedure duration", sample: "85" });
        continue;
      }
      if (/infection/.test(low) && /\bdate\b/.test(low)) {
        pushSchemaCol(cols, seen, { key: "wound_infection", label: "Infection documented", type: "categorical", unit: "-", coding: "0=No, 1=Yes", definition: "Outcome occurrence per protocol diagnostic criteria", sample: "No" });
        pushSchemaCol(cols, seen, { key: "wound_infection_date", label: "Infection onset date", type: "date", unit: "YYYY-MM-DD", coding: "ISO date or NA", definition: "Calendar date outcome criteria were first met (leave NA if 0)", sample: "NA" });
        continue;
      }
      if (/length of stay|\blos\b|hospital stay/.test(low)) {
        pushSchemaCol(cols, seen, { key: "length_of_stay_days", label: "Length of stay", type: "number", unit: "days", coding: "Continuous (>= 0 days)", definition: "Total inpatient days from admission to discharge", sample: "5" });
        continue;
      }
      if (/\bage\b/.test(low)) {
        pushSchemaCol(cols, seen, { key: "age_years", label: "Age", type: "number", unit: "years", coding: "Numeric integer", definition: rf, sample: "54" });
        continue;
      }
      if (/\bsex\b|\bgender\b/.test(low)) {
        pushSchemaCol(cols, seen, { key: "sex", label: "Sex", type: "categorical", unit: "-", coding: "1=Male, 2=Female, 3=Other", definition: rf, sample: "Male" });
        continue;
      }
      var slug = low.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || ("var_" + (i + 1));
      var guessedType = /\b(score|level|ratio|rate|duration|count|days|months|hours|mg|mmol|age|bmi)\b/.test(low) ? "number"
        : (/\bdate\b/.test(low) ? "date"
        : (/\b(status|group|arm|grade|stage|yes|no|mortality|survival|outcome)\b/.test(low) ? "categorical" : "text"));
      pushSchemaCol(cols, seen, {
        key: slug.slice(0, 36),
        label: rf,
        type: guessedType,
        unit: guessedType === "number" ? "unit" : "-",
        coding: guessedType === "categorical" ? "Code categories consistently (e.g. 0/1)" : (guessedType === "date" ? "YYYY-MM-DD" : "Standardized value"),
        definition: "Collected per protocol for " + rf,
        sample: guessedType === "number" ? "1.0" : (guessedType === "categorical" ? "0" : "Recorded")
      });
    }
    if (pico.intervention && !seen["exposure_group"] && cols.length < 14) {
      pushSchemaCol(cols, seen, { key: "exposure_group", label: "Exposure / Intervention arm", type: "categorical", unit: "-", coding: "Exposed vs Comparator", definition: pico.intervention, sample: "Exposed" });
    }
    if ((out.primary || pico.outcome) && cols.length < 14) {
      pushSchemaCol(cols, seen, { key: "primary_outcome_status", label: "Primary outcome", type: "categorical", unit: "-", coding: "0=Absent, 1=Present", definition: out.primary || pico.outcome, sample: "0" });
    }
    if (Array.isArray(c.timePoints) && c.timePoints.length && !seen["follow_up_point"] && cols.length < 14) {
      pushSchemaCol(cols, seen, { key: "follow_up_point", label: "Assessment time point", type: "categorical", unit: "-", coding: c.timePoints.slice(0, 4).join(" / "), definition: "Protocol scheduled follow-up window", sample: c.timePoints[0] });
    }
    return cols;
  }

  function utf8BytesProto(str) {
    if (typeof TextEncoder === "function") return new TextEncoder().encode(String(str || ""));
    var s = String(str || ""), out = [];
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 128) out.push(code);
      else out.push(63);
    }
    return new Uint8Array(out);
  }

  function protoCrc32(bytes) {
    var table = protoCrc32.t;
    if (!table) {
      table = protoCrc32.t = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function protoZipStore(files) {
    if (typeof SMD.zipStore === "function") return SMD.zipStore(files);
    var localChunks = [], centralChunks = [], offset = 0;
    function wU16(a, p, v) { a[p] = v & 0xff; a[p + 1] = (v >>> 8) & 0xff; }
    function wU32(a, p, v) { a[p] = v & 0xff; a[p + 1] = (v >>> 8) & 0xff; a[p + 2] = (v >>> 16) & 0xff; a[p + 3] = (v >>> 24) & 0xff; }
    for (var i = 0; i < files.length; i++) {
      var nameBytes = utf8BytesProto(files[i].name);
      var data = files[i].data instanceof Uint8Array ? files[i].data : utf8BytesProto(files[i].data);
      var crc = protoCrc32(data);
      var lh = new Uint8Array(30 + nameBytes.length);
      wU32(lh, 0, 0x04034b50); wU16(lh, 4, 20); wU16(lh, 8, 0);
      wU32(lh, 14, crc); wU32(lh, 18, data.length); wU32(lh, 22, data.length);
      wU16(lh, 26, nameBytes.length); lh.set(nameBytes, 30);
      localChunks.push(lh); localChunks.push(data);
      var ch = new Uint8Array(46 + nameBytes.length);
      wU32(ch, 0, 0x02014b50); wU16(ch, 4, 20); wU16(ch, 6, 20);
      wU32(ch, 16, crc); wU32(ch, 20, data.length); wU32(ch, 24, data.length);
      wU16(ch, 28, nameBytes.length); wU32(ch, 42, offset); ch.set(nameBytes, 46);
      centralChunks.push(ch);
      offset += lh.length + data.length;
    }
    var cdSize = 0;
    for (var j = 0; j < centralChunks.length; j++) cdSize += centralChunks[j].length;
    var eocd = new Uint8Array(22);
    wU32(eocd, 0, 0x06054b50); wU16(eocd, 8, files.length); wU16(eocd, 10, files.length);
    wU32(eocd, 12, cdSize); wU32(eocd, 16, offset);
    var total = offset + cdSize + eocd.length, out = new Uint8Array(total), pos = 0;
    for (var m = 0; m < localChunks.length; m++) { out.set(localChunks[m], pos); pos += localChunks[m].length; }
    for (var c2 = 0; c2 < centralChunks.length; c2++) { out.set(centralChunks[c2], pos); pos += centralChunks[c2].length; }
    out.set(eocd, pos);
    return out;
  }

  function xmlEscCell(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function excelColRef(idx) {
    var n = idx + 1, s = "";
    while (n > 0) {
      var rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function buildXlsxSheetXml(rows, colWidths) {
    var x = [];
    x.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    x.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');
    if (colWidths && colWidths.length) {
      x.push('<cols>');
      for (var ci = 0; ci < colWidths.length; ci++) {
        x.push('<col min="' + (ci + 1) + '" max="' + (ci + 1) + '" width="' + colWidths[ci] + '" customWidth="1"/>');
      }
      x.push('</cols>');
    }
    x.push('<sheetData>');
    for (var ri = 0; ri < rows.length; ri++) {
      var row = rows[ri];
      var styleId = ri === 0 ? 1 : 2;
      x.push('<row r="' + (ri + 1) + '"' + (ri === 0 ? ' ht="24" customHeight="1"' : '') + '>');
      for (var cj = 0; cj < row.length; cj++) {
        var val = String(row[cj] == null ? "" : row[cj]);
        var ref = excelColRef(cj) + (ri + 1);
        x.push('<c r="' + ref + '" s="' + styleId + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEscCell(val) + '</t></is></c>');
      }
      x.push('</row>');
    }
    x.push('</sheetData></worksheet>');
    return x.join("");
  }

  function buildProtocolXlsxBytes(proto, project) {
    var schema = buildMasterChartSchema(proto, project);
    var hdr = [], sampleRow = [], sheet1Rows = [], sheet2Rows = [], widths1 = [];
    for (var i = 0; i < schema.length; i++) {
      hdr.push(schema[i].key);
      sampleRow.push(schema[i].sample);
      widths1.push(Math.max(14, Math.min(28, schema[i].key.length + 5)));
    }
    sheet1Rows.push(hdr);
    sheet1Rows.push(sampleRow);
    for (var r = 2; r <= 10; r++) {
      var blankRow = ["PT_" + (r < 10 ? ("00" + r) : ("0" + r))];
      for (var b = 1; b < schema.length; b++) blankRow.push("");
      sheet1Rows.push(blankRow);
    }
    sheet2Rows.push(["column", "field_label", "type", "unit", "allowed_values_coding", "operational_definition"]);
    for (var s = 0; s < schema.length; s++) {
      var c = schema[s];
      sheet2Rows.push([c.key, c.label, c.type, c.unit || "-", c.coding, c.definition]);
    }
    var widths2 = [22, 26, 14, 14, 34, 46];
    var stylesXml = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF111C44"/><name val="Calibri"/></font></fonts>',
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE4E9F8"/></patternFill></fill></fills>',
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD5DCEB"/></left><right style="thin"><color rgb="FFD5DCEB"/></right><top style="thin"><color rgb="FFD5DCEB"/></top><bottom style="thin"><color rgb="FF9BB0DF"/></bottom></border></borders>',
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
      '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>',
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>',
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    ].join("");
    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>';
    var rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    var wbXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Master Chart" sheetId="1" r:id="rId1"/><sheet name="Data Dictionary" sheetId="2" r:id="rId2"/></sheets></workbook>';
    var wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    return protoZipStore([
      { name: "[Content_Types].xml", data: contentTypes },
      { name: "_rels/.rels", data: rootRels },
      { name: "xl/workbook.xml", data: wbXml },
      { name: "xl/_rels/workbook.xml.rels", data: wbRels },
      { name: "xl/styles.xml", data: stylesXml },
      { name: "xl/worksheets/sheet1.xml", data: buildXlsxSheetXml(sheet1Rows, widths1) },
      { name: "xl/worksheets/sheet2.xml", data: buildXlsxSheetXml(sheet2Rows, widths2) }
    ]);
  }

  function renderMasterChartSectionCard(proto, project, heading) {
    var schema = buildMasterChartSchema(proto, project);
    var h = [];
    h.push('<div class="rmd-proto-sec-card" data-rmd-proto-mc-card="1">');
    h.push('  <strong class="rmd-proto-sec-head">' + esc(heading) + '</strong>');
    h.push('  <p class="rmd-muted" style="margin:6px 0 0;">Ready-to-collect spreadsheet matched to your protocol variables (one row per participant, strictly de-identified, zero PHI). Includes both Master Chart and Data Dictionary sheets.</p>');
    h.push('  <div class="rmd-mc-proto-wrap">');
    h.push('    <div class="rmd-mc-proto-actions">');
    h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="proto-xlsx-template">Download Excel Master Chart (.xlsx)</button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="proto-csv-template">Download CSV (.csv)</button>');
    h.push('    </div>');
    h.push('    <div class="rmd-mc-proto-subhead">Spreadsheet Preview (' + schema.length + ' columns)</div>');
    h.push('    <div class="rmd-mc-proto-scroll"><table class="rmd-mc-proto-table" aria-label="Master chart template preview"><thead><tr>');
    for (var i = 0; i < schema.length; i++) {
      h.push('<th scope="col">' + esc(schema[i].key) + '</th>');
    }
    h.push('</tr></thead><tbody><tr>');
    for (var j = 0; j < schema.length; j++) {
      h.push('<td' + (j === 0 ? ' class="rmd-mc-id"' : '') + '>' + esc(schema[j].sample || "[enter]") + '</td>');
    }
    h.push('</tr><tr><td class="rmd-mc-id">PT_002</td>');
    for (var k = 1; k < schema.length; k++) h.push('<td></td>');
    h.push('</tr></tbody></table></div>');
    h.push('    <div class="rmd-mc-proto-subhead">Data Dictionary</div>');
    h.push('    <div class="rmd-mc-proto-scroll"><table class="rmd-mc-proto-table" aria-label="Protocol data dictionary"><thead><tr><th>Column</th><th>Type</th><th>Unit</th><th>Coding &amp; Operational Definition</th></tr></thead><tbody>');
    for (var s = 0; s < schema.length; s++) {
      var c = schema[s];
      h.push('<tr><td class="rmd-mc-id">' + esc(c.key) + '</td><td>' + esc(c.type) + '</td><td>' + esc(c.unit || "-") + '</td><td style="white-space:normal;">' + esc((c.coding ? c.coding + " - " : "") + c.definition) + '</td></tr>');
    }
    h.push('</tbody></table></div>');
    h.push('  </div>');
    h.push('</div>');
    return h.join("\n");
  }

  function protocolCsvTemplate(proto, project) {
    var schema = buildMasterChartSchema(proto, project);
    var cols = [], row1 = [];
    for (var i = 0; i < schema.length; i++) {
      cols.push(schema[i].key);
      row1.push('"' + String(schema[i].sample || "").replace(/"/g, '""') + '"');
    }
    return cols.join(",") + "\n" + row1.join(",") + "\n";
  }

  function renderVersions(proto) {
    var h = [];
    h.push('<div class="rmd-card">');
    h.push('<h3 class="rmd-card-heading">Version History</h3>');
    h.push('<div role="list">');
    for (var i = 0; i < st.versions.length; i++) {
      var v = st.versions[i];
      var current = proto && v.version === proto.version && st.viewedVersion == null;
      h.push('<button type="button" class="rmd-row-btn' + (current ? " rmd-row-selected" : "") + '" data-rmd-version="' + v.version + '" role="listitem">');
      h.push('<span class="rmd-row-title">Version ' + v.version + (v.status === "locked" ? " (locked)" : " (draft)") + '</span>');
      h.push('<span class="rmd-row-meta">' + esc(p2().fmtTs(v.createdTs)) + (v.lockHash ? ' <span class="rmd-mono-sm" translate="no">' + esc(String(v.lockHash).slice(0, 12)) + '…</span>' : "") + '</span>');
      h.push('</button>');
    }
    h.push('</div></div>');
    return h.join("\n");
  }

  function renderLockConfirm(proto) {
    var h = [];
    h.push('<div class="rmd-modal-backdrop" id="rmdLockModal">');
    h.push('<div class="rmd-modal-card" role="dialog" aria-modal="true" aria-labelledby="rmdLockTitle">');
    h.push('<div class="rmd-modal-header rmd-modal-warn"><h3 id="rmdLockTitle">Lock Protocol Version ' + (proto.version || 1) + '?</h3>');
    h.push('<button type="button" class="rmd-btn-close" data-rmd="proto-lock-cancel" aria-label="Close dialog">&times;</button></div>');
    h.push('<p><strong>The protocol cannot be edited after locking.</strong> Screening will use this exact version. A timestamped hash of the content is stored for audit, and any later write to this version is rejected.</p>');
    h.push('<p class="rmd-muted">To change the question, eligibility or outcomes later, create a new protocol. Locking is one-way.</p>');
    h.push('<div id="rmdProtoErr" data-rmd-proto-err-box="1">' + (st.error && st.error.message ? '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-proto-inline-err="1">' + esc(st.error.message) + '</div>' : '') + '</div>');
    h.push('<p class="rmd-muted" data-rmd-proto-autosave="1" style="margin:2px 0 4px;font-size:12px;">' + (st.dirty ? 'Unsaved draft autosaved on this phone. Tap Save to keep it as a version.' : 'Draft autosaves on this phone while you type.') + '</p>');
    h.push('<div class="rmd-modal-footer" data-rmd-proto-footer="1">');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-lock-cancel">Cancel</button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="proto-lock-confirm"' + (st.busy ? " disabled" : "") + '>' + (st.busy ? "Locking…" : "Lock Version " + (proto.version || 1)) + '</button>');
    h.push('</div></div></div>');
    return h.join("\n");
  }

  function exportProspero(proto, project) {
    var c = proto.content || {};
    var pico = c.pico || {};
    var out = c.outcomes || {};
    var peco = c.prospero && c.prospero.framework === "PECO";
    var lines = [];
    lines.push("PROSPERO registration fields (exported from ResearchMD)");
    lines.push("Project: " + (project ? project.title : proto.projectId));
    lines.push("Protocol version: " + (proto.version || 1) + " (" + proto.status + ")");
    if (proto.lockHash) lines.push("Lock hash: " + proto.lockHash);
    if (proto.lockedAt) lines.push("Locked at: " + new Date(proto.lockedAt).toISOString());
    lines.push("Review title: " + ((c.prospero && c.prospero.reviewTitle) || ""));
    lines.push("Framework: " + (peco ? "PECO" : "PICO"));
    lines.push("Review question: In " + (pico.population || "[population]") + ", does " + (pico.intervention || "[intervention/exposure]") +
      (pico.comparison ? " compared with " + pico.comparison : "") + " affect " + (pico.outcome || "[outcome]") + "?");
    lines.push("Participants/population: " + (pico.population || ""));
    lines.push(peco ? "Exposure(s): " + (pico.intervention || "") : "Intervention(s): " + (pico.intervention || ""));
    lines.push("Comparator/control: " + (pico.comparison || "Not specified"));
    lines.push("Main outcome(s): " + (out.primary || ""));
    lines.push("Additional outcomes: " + ((out.secondary || []).join("; ") || "None"));
    lines.push("Timing/time points: " + ((out.timePoints || []).join("; ") || "Not specified"));
    lines.push("Eligibility criteria:");
    var elig = c.eligibility || [];
    for (var i = 0; i < elig.length; i++) lines.push("  " + (i + 1) + ". " + elig[i]);
    lines.push("Planned subgroups: " + ((c.subgroups || []).join("; ") || "None"));
    var text = lines.join("\n") + "\n";
    p2().downloadText("prospero-" + proto.projectId + "-v" + (proto.version || 1) + ".txt", text, "text/plain").then(function () {
      p2().flashNotice(G.document.getElementById("rmdScreenBody"), "Your file is ready to save or share.", "info");
    }, function (err) {
      p2().flashNotice(G.document.getElementById("rmdScreenBody"), p2().friendlyError(err).message, "error");
    });
    return text;
  }

  function protoDraftKey(pid) {
    return "rmd_proto_unsaved_v1_" + String(pid || "");
  }
  function saveLocalProtoDraft(pid) {
    if (!pid || !st.draft) return;
    try {
      if (G.localStorage) {
        G.localStorage.setItem(protoDraftKey(pid), JSON.stringify({ draft: st.draft, framework: st.framework, ts: Date.now() }));
      }
    } catch (e) {}
  }
  function readLocalProtoDraft(pid) {
    if (!pid) return null;
    try {
      if (!G.localStorage) return null;
      var raw = G.localStorage.getItem(protoDraftKey(pid));
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && parsed.draft && typeof parsed.draft === "object") ? parsed : null;
    } catch (e) { return null; }
  }
  function clearLocalProtoDraft(pid) {
    if (!pid) return;
    try { if (G.localStorage) G.localStorage.removeItem(protoDraftKey(pid)); } catch (e) {}
  }
  function markProtoDirty(pid, container) {
    st.dirty = true;
    saveLocalProtoDraft(pid);
    var note = container && container.querySelector ? container.querySelector('[data-rmd-proto-autosave="1"]') : null;
    if (note) note.textContent = "Unsaved draft autosaved on this phone. Tap Save to keep it as a version.";
  }

  function saveDraft(container, project) {
    var d = st.draft;
    var missing = validateDraft(d);
    if (missing.length) {
      st.error = { message: "Required before saving: " + missing.join(", ") + ".", code: "invalid_protocol" };
      render(container);
      var scrollErr = function () {
        var box = container.querySelector('#rmdProtoErr') || container.querySelector('.rmd-banner[role="alert"]');
        if (box && box.scrollIntoView) { try { box.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (se) {} }
      };
      scrollErr();
      if (typeof setTimeout === "function") setTimeout(scrollErr, 30);
      return;
    }
    st.busy = true;
    st.error = null;
    render(container);
    var mySeq = ++seq;
    var content = buildContent(d, st.protocol ? st.protocol.content : null);
    var req;
    if (st.protocol && !st.startingNew) {
      req = SMD.api.request("POST", "/v1/protocols/" + encodeURIComponent(st.protocol.id) + "/versions", {
        content: content,
        baseVersion: st.protocol.version || 1
      });
    } else {
      req = SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(project.id) + "/protocols", {
        title: d.title.trim() || undefined,
        content: content
      });
    }
    req.then(function (data) {
      if (mySeq !== seq) return;
      st.busy = false;
      st.protocol = data.protocol;
      st.editing = false;
      st.startingNew = false;
      st.dirty = false;
      st.draft = null;
      clearLocalProtoDraft(project && project.id);
      st.announce = "Saved protocol version " + (data.protocol.version || 1) + " as a draft.";
      st.versions = [data.protocol].concat((st.versions || []).filter(function (v) { return v && v.version !== data.protocol.version; }));
      st.loaded = true;
      st.loading = false;
      render(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.busy = false;
      st.error = err;
      if (err.code === "stale_version" || err.code === "protocol_locked") {
        st.editing = false;
        st.startingNew = false;
        st.draft = null;
        st.loaded = false;
      }
      render(container);
    });
  }

  function lockProtocol(container, project) {
    if (!st.protocol) return;
    st.busy = true;
    render(container);
    var mySeq = ++seq;
    SMD.api.request("POST", "/v1/protocols/" + encodeURIComponent(st.protocol.id) + "/lock", {}).then(function (data) {
      if (mySeq !== seq) return;
      st.busy = false;
      st.protocol = data.protocol;
      st.showLockConfirm = false;
      st.announce = "Protocol locked. Hash and timestamp are stored; this version can no longer be edited.";
      st.loaded = false;
      render(container);
    }).catch(function (err) {
      if (mySeq !== seq) return;
      st.busy = false;
      st.error = err;
      st.showLockConfirm = false;
      render(container);
    });
  }

  function extendMeta() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src || typeof src !== "object") continue;
      for (var k in src) {
        if (Object.prototype.hasOwnProperty.call(src, k) && src[k] !== undefined && src[k] !== "") out[k] = src[k];
      }
    }
    return out;
  }

  function buildProtocolExportBundle(proto, project, customMeta, opts) {
    customMeta = customMeta || {};
    opts = opts || {};
    var isForPdf = !!(opts.forPdf || customMeta.forPdf);
    var c = (proto && proto.content) || {};
    var cMeta = (c.coverMeta && typeof c.coverMeta === "object") ? c.coverMeta : {};
    var lsMeta = (project && readCoverMeta(project.id)) || {};
    var mergedRaw = extendMeta(lsMeta, cMeta, customMeta);
    var effMeta = cleanCoverMeta(mergedRaw);
    var saved = savedTopicFor(project && project.id);
    var top = (saved && saved.topic) || {};
    var intake = (saved && saved.intake) || {};
    var title = (customMeta.title || (c.prospero && c.prospero.reviewTitle) || (project && project.title) || "Thesis Protocol").trim();
    var coreSecs = buildCompleteProtocolSections(proto, project);
    var design = (project && (project.studyType || project.design)) || top.design || "Observational study";
    var framework = (c.prospero && c.prospero.framework) || "PICO";
    var setting = customMeta.setting || (effMeta.institution ? ((effMeta.department ? effMeta.department + ", " : "") + effMeta.institution) : (effMeta.department || (intake.setting ? String(intake.setting) : "Tertiary teaching hospital outpatient department and inpatient wards")));
    var duration = customMeta.duration || (intake.months ? (intake.months + " months") : (top.durationMonths ? (top.durationMonths + " months") : "18 months"));
    var acMod = acad();
    var exportSecs = [];
    if (acMod && typeof acMod.buildProtocolFrontSections === "function") {
      exportSecs = exportSecs.concat(acMod.buildProtocolFrontSections(title, effMeta, { duration: duration }));
    }
    if (exportSecs.length && coreSecs.length) {
      coreSecs[0] = extendMeta(coreSecs[0], { pageBreakBefore: true });
    }
    exportSecs = exportSecs.concat(coreSecs);
    if (acMod && typeof acMod.buildProtocolApprovalSection === "function") {
      exportSecs.push(acMod.buildProtocolApprovalSection(effMeta));
    }
    var schema = buildMasterChartSchema(proto, project);
    if (acMod && effMeta.includeProforma && typeof acMod.buildClinicalProformaSection === "function") {
      exportSecs.push(acMod.buildClinicalProformaSection(title, schema.slice(1), effMeta));
    }
    if (acMod && effMeta.includeConsent && typeof acMod.buildBilingualConsentSection === "function") {
      exportSecs.push(acMod.buildBilingualConsentSection(title, effMeta, null, { projectId: project && project.id, forPdf: isForPdf }));
    }
    var coverFields = [
      { label: "Document Class", value: "Postgraduate Thesis Protocol (NMC / NBEMS / ICMR Aligned)" },
      { label: "University / Board", value: effMeta.universityName || "Medical University / Examining Body" },
      { label: "Candidate", value: (effMeta.candidate || "[Principal Investigator]") + (effMeta.regNo ? (" | Reg: " + effMeta.regNo) : "") + (effMeta.session ? (" | " + effMeta.session) : "") },
      { label: "Supervisor / Guide", value: (effMeta.guide || "[Thesis Guide]") + (effMeta.coGuide ? (" | Co-Guide: " + effMeta.coGuide) : "") },
      { label: "Department & Setting", value: setting },
      { label: "Study Design", value: design + " (" + framework + " framework)" },
      { label: "Study Duration", value: duration },
      { label: "IEC & CTRI Status", value: customMeta.iecStatus || effMeta.approvalNo || "IEC clearance pending written approval prior to recruitment" }
    ];
    var coverSpec = (acMod && typeof acMod.buildAcademicCoverSpec === "function")
      ? acMod.buildAcademicCoverSpec(title, effMeta, {
          docMode: "protocol",
          subtitle: "Structured Plan for Dissertation / Protocol | Version " + ((proto && proto.version) || 1),
          fields: coverFields,
          toc: exportSecs.map(function (s) { return s.heading; })
        })
      : {
          style: "modern_card",
          category: "Postgraduate Thesis Protocol (NMC / ICMR Aligned)",
          title: title,
          subtitle: "Structured Clinical Research Synopsis | Version " + ((proto && proto.version) || 1),
          fields: coverFields,
          toc: exportSecs.map(function (s) { return s.heading; })
        };
    var acStyle = (acMod && typeof acMod.buildAcademicStyleOpts === "function")
      ? acMod.buildAcademicStyleOpts(effMeta, "protocol")
      : {};
    return {
      title: title,
      sections: exportSecs,
      coverPage: coverSpec,
      academicStyle: acStyle
    };
  }

  function buildProtocolPdfBytes(proto, project, customMeta) {
    var pdfGen = SMD.pdfFromSections || (typeof require === "function" ? require("./research-pdf-doc.js").pdfFromSections : null);
    if (typeof pdfGen !== "function") throw new Error("PDF exporter unavailable.");
    var bundle = buildProtocolExportBundle(proto, project, customMeta, { forPdf: true });
    return pdfGen(bundle.title + " (Thesis Protocol v" + ((proto && proto.version) || 1) + ")", bundle.sections, {
      subtitle: "IEC & Registration: Pending approval before recruitment",
      coverPage: bundle.coverPage,
      academicStyle: bundle.academicStyle,
      keyPoints: customMeta && customMeta.keyPoints ? customMeta.keyPoints : null
    });
  }

  function bindEvents(container, project) {
    function on(sel, fn) {
      var els = container.querySelectorAll(sel);
      for (var i = 0; i < els.length; i++) els[i].onclick = fn;
    }
    on('[data-rmd="to-projects"]', function () { SMD.navigate("projects"); });
    on('[data-rmd="proto-retry"]', function () { reload(container); });
    on('[data-rmd="proto-create"]', function () {
      var savedTopic = savedTopicFor(project.id);
      var autosaved = readLocalProtoDraft(project.id);
      if (autosaved) {
        st.draft = autosaved.draft;
        st.framework = autosaved.framework || (isObservationalStudy(project) ? "PECO" : "PICO");
        st.dirty = true;
      } else {
        st.draft = savedTopic ? draftFromTopic(savedTopic) : emptyDraft();
        if (!String(st.draft.title || "").trim() && project && project.title) {
          st.draft.title = String(project.title).trim();
        }
        st.framework = savedTopic
          ? frameworkForTopic(savedTopic.topic)
          : (isObservationalStudy(project) ? "PECO" : "PICO");
        st.dirty = false;
      }
      st.editing = true;
      st.startingNew = true;
      st.ai = SMD.ai.state();
      st.announce = autosaved ? "Restored your unsaved protocol draft from this phone." : "";
      st.viewedVersion = null;
      st.viewedProtocol = null;
      render(container);
      var scrollTopFn = function () {
        var card = container.querySelector(".rmd-form-card") || container.querySelector("#rmd_proto_title");
        if (card && card.scrollIntoView) { try { card.scrollIntoView({ block: "start" }); } catch (se) {} }
      };
      scrollTopFn();
      if (typeof setTimeout === "function") setTimeout(scrollTopFn, 30);
    });
    on('[data-rmd="proto-edit"]', function () {
      st.draft = draftFromContent(st.protocol.content && st.protocol.content.title, st.protocol.content);
      if (!String(st.draft.title || "").trim() && project && project.title) {
        st.draft.title = String(project.title).trim();
      }
      st.dirty = false;
      st.editing = true;
      st.startingNew = false;
      st.ai = SMD.ai.state();
      st.announce = "";
      render(container);
    });
    on('[data-rmd="proto-cancel"]', function () {
      if (st.dirty && typeof G.confirm === "function") {
        if (!G.confirm("Discard your unsaved protocol draft? If you leave without discarding, your draft stays autosaved on this phone.")) {
          return;
        }
      }
      st.editing = false;
      st.startingNew = false;
      st.dirty = false;
      st.draft = null;
      st.ai = null;
      st.error = null;
      clearLocalProtoDraft(project && project.id);
      render(container);
    });
    on('[data-rmd="proto-lock"]', function () {
      st.showLockConfirm = true;
      render(container);
    });
    on('[data-rmd="proto-lock-cancel"]', function () {
      st.showLockConfirm = false;
      render(container);
    });
    on('[data-rmd="proto-lock-confirm"]', function () { lockProtocol(container, project); });
    on('[data-rmd="proto-prospero"]', function () {
      var proto = st.viewedProtocol || st.protocol;
      if (proto) exportProspero(proto, project);
    });
    on('[data-rmd="proto-docx"]', function () {
      var proto = st.viewedProtocol || st.protocol;
      if (!proto) return;
      var acHydrate = (SMD.academic && typeof SMD.academic.hydratePackLogosAsync === "function" && project && project.id)
        ? SMD.academic.hydratePackLogosAsync(project.id).catch(function () { return null; })
        : Promise.resolve(null);
      acHydrate.then(function () {
        var bundle = buildProtocolExportBundle(proto, project, null, { forPdf: false });
        var docxSecs = bundle.sections.map(function (s, idx) {
          return {
            id: "sec_" + (idx + 1),
            heading: s.heading,
            text: s.text,
            isFrontMatter: !!s.isFrontMatter,
            isAnnexure: !!s.isAnnexure,
            pageBreakBefore: !!s.pageBreakBefore
          };
        });
        if (typeof SMD.docxFromSections !== "function") {
          p2().flashNotice(G.document.getElementById("rmdScreenBody"), "Word exporter is loading. Try again.", "error");
          return;
        }
        var title = bundle.title || (project && project.title) || "Thesis Protocol";
        var bytes = SMD.docxFromSections(title, docxSecs, {
          preserveSectionOrder: true,
          coverPage: bundle.coverPage,
          academicStyle: bundle.academicStyle
        });
        var slug = p2().fileSlug(title, "protocol") + "-protocol-v" + (proto.version || 1) + ".docx";
        p2().downloadBytes(slug, bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", title);
      });
    });
    on('[data-rmd="proto-pdf"]', function () {
      var proto = st.viewedProtocol || st.protocol;
      if (!proto) return;
      var acHydrate = (SMD.academic && typeof SMD.academic.hydratePackLogosAsync === "function" && project && project.id)
        ? SMD.academic.hydratePackLogosAsync(project.id).catch(function () { return null; })
        : Promise.resolve(null);
      acHydrate.then(function () {
        var bytes;
        try {
          bytes = buildProtocolPdfBytes(proto, project);
        } catch (e) {
          p2().flashNotice(G.document.getElementById("rmdScreenBody"), "PDF exporter unavailable.", "error");
          return;
        }
        var title = (project && project.title) || "Thesis Protocol";
        var slug = p2().fileSlug(title, "protocol") + "-protocol-v" + (proto.version || 1) + ".pdf";
        p2().downloadBytes(slug, bytes, "application/pdf", title);
      });
    });
    on('[data-rmd="proto-xlsx-template"]', function () {
      var proto = st.viewedProtocol || st.protocol;
      var bytes = buildProtocolXlsxBytes(proto, project);
      var title = (project && project.title) || "Master Chart";
      var slug = p2().fileSlug(title, "masterchart") + "-master-chart.xlsx";
      p2().downloadBytes(slug, bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", title + " Master Chart");
    });
    on('[data-rmd="proto-csv-template"]', function () {
      var proto = st.viewedProtocol || st.protocol;
      var csv = protocolCsvTemplate(proto, project);
      var slug = p2().fileSlug((project && project.title) || "masterchart", "masterchart") + "-template.csv";
      p2().downloadText(slug, csv, "text/csv");
    });
    on('[data-rmd="proto-back-latest"]', function () {
      st.viewedVersion = null;
      st.viewedProtocol = null;
      render(container);
      var scrollTopFn = function () {
        var card = container.querySelector(".rmd-form-card") || container.querySelector("#rmd_proto_title");
        if (card && card.scrollIntoView) { try { card.scrollIntoView({ block: "start" }); } catch (se) {} }
      };
      scrollTopFn();
      if (typeof setTimeout === "function") setTimeout(scrollTopFn, 30);
    });

    var versionBtns = container.querySelectorAll("[data-rmd-version]");
    for (var v = 0; v < versionBtns.length; v++) {
      versionBtns[v].onclick = function () {
        var ver = parseInt(this.getAttribute("data-rmd-version"), 10);
        if (!st.protocol || ver === st.protocol.version) {
          st.viewedVersion = null;
          st.viewedProtocol = null;
          render(container);
          return;
        }
        var mySeq = ++seq;
        SMD.api.request("GET", "/v1/protocols/" + encodeURIComponent(st.protocol.id) + "?version=" + ver).then(function (data) {
          if (mySeq !== seq) return;
          st.viewedVersion = ver;
          st.viewedProtocol = data.protocol;
          st.editing = false;
          render(container);
        }).catch(function (err) {
          if (mySeq !== seq) return;
          st.error = err;
          render(container);
        });
      };
    }

    var fwBtns = container.querySelectorAll("[data-rmd-framework]");
    for (var f = 0; f < fwBtns.length; f++) {
      fwBtns[f].onclick = function () {
        st.framework = this.getAttribute("data-rmd-framework");
        render(container);
      };
    }

    var form = container.querySelector("#rmdProtoForm");
    if (form) {
      form.onsubmit = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        saveDraft(container, project);
        return false;
      };
      var titleInput = form.querySelector("#rmd_proto_title");
      if (titleInput) titleInput.oninput = function () { st.draft.title = this.value; SMD.ai.clearNote(st.ai, "title"); markProtoDirty(project.id, container); };
      var picoFields = form.querySelectorAll("[data-rmd-pico]");
      for (var p = 0; p < picoFields.length; p++) {
        picoFields[p].oninput = function () {
          var k = this.getAttribute("data-rmd-pico");
          st.draft[k] = this.value;
          SMD.ai.clearNote(st.ai, k);
          markProtoDirty(project.id, container);
        };
      }
      var primary = form.querySelector("[data-rmd-out='primary']");
      if (primary) primary.oninput = function () { st.draft.primary = this.value; SMD.ai.clearNote(st.ai, "primary"); markProtoDirty(project.id, container); };
      var listInputs = form.querySelectorAll("[data-rmd-list]");
      for (var l = 0; l < listInputs.length; l++) {
        listInputs[l].oninput = function () {
          var key = this.getAttribute("data-rmd-list");
          var idx = parseInt(this.getAttribute("data-rmd-idx"), 10);
          st.draft[key][idx] = this.value;
          SMD.ai.clearNote(st.ai, key);
          markProtoDirty(project.id, container);
        };
      }
      if (st.ai) {
        SMD.ai.bind(container, st.ai, {
          pid: project.id,
          task: "protocol",
          label: "protocol",
          input: function () {
            var svT = savedTopicFor(project.id);
            var ssN = (svT && svT.topic && (svT.topic.sampleSizeExplanation || svT.topic.sampleSizeNote)) || "";
            return {
              title: st.draft.title || project.title || "",
              studyType: project.studyType || "",
              framework: st.framework,
              researchQuestion: project.researchQuestion || "",
              richSynopsis: true,
              fetchBackgroundRefs: true,
              sampleSizeNote: ssN
            };
          },
          apply: function (draft) {
            var dRaw = draft || {};
            /* server shape (contracts/phase-5/ai-draft.md): pico{} or peco{}, outcomes{ primary, secondary } */
            var pico = dRaw.pico || dRaw.peco || {};
            var outs = dRaw.outcomes || {};
            var synObj = {};
            if (dRaw.introduction) synObj.introduction = dRaw.introduction;
            if (dRaw.rationale) synObj.rationale = dRaw.rationale;
            if (dRaw.methodology) synObj.methodology = dRaw.methodology;
            if (dRaw.literatureReview && typeof dRaw.literatureReview === "object") synObj.literatureReview = dRaw.literatureReview;
            if (Array.isArray(dRaw.routineInvestigations) && dRaw.routineInvestigations.length) synObj.routineInvestigations = dRaw.routineInvestigations.slice();
            if (Array.isArray(dRaw.specialInvestigations) && dRaw.specialInvestigations.length) synObj.specialInvestigations = dRaw.specialInvestigations.slice();
            if (dRaw.primaryObjective) synObj.primaryObjective = dRaw.primaryObjective;
            if (Array.isArray(dRaw.secondaryObjectives) && dRaw.secondaryObjectives.length) synObj.secondaryObjectives = dRaw.secondaryObjectives.slice();
            if (Array.isArray(dRaw.inclusionCriteria) && dRaw.inclusionCriteria.length) synObj.inclusionCriteria = dRaw.inclusionCriteria.slice();
            if (Array.isArray(dRaw.exclusionCriteria) && dRaw.exclusionCriteria.length) synObj.exclusionCriteria = dRaw.exclusionCriteria.slice();
            if (Array.isArray(dRaw.operationalDefinitions) && dRaw.operationalDefinitions.length) synObj.operationalDefinitions = dRaw.operationalDefinitions.slice();
            if (dRaw.sampleSize && typeof dRaw.sampleSize === "object") synObj.sampleSize = dRaw.sampleSize;
            if (dRaw.statisticalPlan) synObj.statisticalPlan = dRaw.statisticalPlan;
            if (dRaw.ethicsNotes) synObj.ethicsNotes = dRaw.ethicsNotes;
            if (dRaw.limitations) synObj.limitations = dRaw.limitations;
            if (Array.isArray(dRaw.dataVariables) && dRaw.dataVariables.length) synObj.dataVariables = dRaw.dataVariables.slice();
            if (Array.isArray(dRaw.references) && dRaw.references.length) synObj.references = dRaw.references.slice();
            if (Object.keys(synObj).length) st.draft.synopsis = synObj;
            var d = { title: dRaw.title, population: dRaw.population || pico.population, intervention: dRaw.intervention || pico.intervention || pico.exposure,
              comparison: dRaw.comparison || pico.comparison, outcome: dRaw.outcome || pico.outcome, primary: dRaw.primary || outs.primary,
              eligibility: dRaw.eligibility, secondary: dRaw.secondary || outs.secondary, timePoints: dRaw.timePoints, subgroups: dRaw.subgroups };
            var keys = [];
            var fields = ["title", "population", "intervention", "comparison", "outcome", "primary"];
            for (var i = 0; i < fields.length; i++) {
              var k = fields[i];
              if (typeof d[k] === "string" && d[k]) { st.draft[k] = d[k]; keys.push(k); }
            }
            var lists = ["eligibility", "secondary", "timePoints", "subgroups"];
            for (var j = 0; j < lists.length; j++) {
              var lk = lists[j];
              if (d[lk] && d[lk].length) { st.draft[lk] = d[lk].slice(); keys.push(lk); }
            }
            return keys;
          },
          render: function () { render(container); }
        });
      }
      var covInputs = form.querySelectorAll("[data-rmd-cover]");
      for (var ci = 0; ci < covInputs.length; ci++) {
        covInputs[ci].oninput = function () {
          var ck = this.getAttribute("data-rmd-cover");
          st.draft.coverMeta = st.draft.coverMeta || cleanCoverMeta({});
          st.draft.coverMeta[ck] = this.value;
          writeCoverMeta(project.id, st.draft.coverMeta);
        };
      }
    }
    var acViewMod = acad();
    var pCur = st.viewedProtocol || st.protocol;
    var pTitle = ((pCur && pCur.content && pCur.content.prospero && pCur.content.prospero.reviewTitle) || (project && project.title) || "Thesis Protocol").trim();
    if (acViewMod && typeof acViewMod.bindCoverSetupEvents === "function") {
      acViewMod.bindCoverSetupEvents(container, project.id, pTitle, {
        docMode: "protocol",
        onChange: function (updatedMeta) {
          if (st.protocol && st.protocol.content) st.protocol.content.coverMeta = updatedMeta;
        },
        onReRender: function () { render(container); }
      });
    }
    var viewCovInputs = container.querySelectorAll("[data-rmd-vcover]");
    for (var vci = 0; vci < viewCovInputs.length; vci++) {
      viewCovInputs[vci].oninput = function () {
        var vck = this.getAttribute("data-rmd-vcover");
        var cur = cleanCoverMeta(readCoverMeta(project.id));
        cur[vck] = this.value;
        writeCoverMeta(project.id, cur);
        if (st.protocol && st.protocol.content) {
          st.protocol.content.coverMeta = cleanCoverMeta({
            candidate: cur.candidate || (st.protocol.content.coverMeta && st.protocol.content.coverMeta.candidate) || "",
            guide: cur.guide || (st.protocol.content.coverMeta && st.protocol.content.coverMeta.guide) || "",
            coGuide: cur.coGuide || (st.protocol.content.coverMeta && st.protocol.content.coverMeta.coGuide) || "",
            department: cur.department || (st.protocol.content.coverMeta && st.protocol.content.coverMeta.department) || "",
            institution: cur.institution || (st.protocol.content.coverMeta && st.protocol.content.coverMeta.institution) || "",
            session: cur.session || (st.protocol.content.coverMeta && st.protocol.content.coverMeta.session) || ""
          });
        }
      };
    }

    var addBtns = container.querySelectorAll("[data-rmd-add]");
    for (var a = 0; a < addBtns.length; a++) {
      addBtns[a].onclick = function () {
        var key = this.getAttribute("data-rmd-add");
        if (st.draft[key].length >= 50) return;
        st.draft[key].push("");
        render(container);
        var inputs = container.querySelectorAll('[data-rmd-list="' + key + '"]');
        if (inputs.length) inputs[inputs.length - 1].focus();
      };
    }
    var removeBtns = container.querySelectorAll("[data-rmd-remove]");
    for (var r = 0; r < removeBtns.length; r++) {
      removeBtns[r].onclick = function () {
        var key = this.getAttribute("data-rmd-remove");
        var idx = parseInt(this.getAttribute("data-rmd-idx"), 10);
        st.draft[key].splice(idx, 1);
        if (key === "eligibility" && !st.draft.eligibility.length) st.draft.eligibility.push("");
        render(container);
      };
    }
  }

  SMD.screens.protocol = {
    render: render,
    exportProspero: exportProspero,
    buildCompleteProtocolSections: buildCompleteProtocolSections,
    buildProtocolExportBundle: buildProtocolExportBundle,
    buildProtocolPdfBytes: buildProtocolPdfBytes,
    _buildProtocolPdfBytes: buildProtocolPdfBytes,
    buildMasterChartSchema: buildMasterChartSchema,
    buildProtocolXlsxBytes: buildProtocolXlsxBytes
  };

})(typeof window !== "undefined" ? window : globalThis);