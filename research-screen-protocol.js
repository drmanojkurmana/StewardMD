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
      "#researchMD .rmd-proto-screen .rmd-chip { min-height: 44px; padding: 8px 14px; display: inline-flex; align-items: center; }",
      "#researchMD .rmd-proto-screen .rmd-btn-close, #researchMD .rmd-proto-screen .rmd-icon-btn { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; }",
      "#researchMD .rmd-proto-screen input[type=text], #researchMD .rmd-proto-screen textarea { min-height: 44px; }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function emptyDraft() {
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
      subgroups: []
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
      subgroups: (c.subgroups || []).slice()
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
    if (st.error) h.push(p2().errHtml(st.error, "proto-retry"));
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
    h.push('<form id="rmdProtoForm" class="rmd-form">');

    if (canEdit && st.ai) h.push(SMD.ai.barHtml(st.ai, { task: "protocol", label: "protocol" }));

    h.push('<div class="rmd-field"><label for="rmd_proto_title">' + (primaryProj ? "Study Title" : "Review Title") + '</label>');
    h.push('<input type="text" id="rmd_proto_title" maxlength="240" value="' + esc(d.title) + '" placeholder="' + (obsProj ? "e.g. Sleep quality and bedtime screen time among medical students…" : "e.g. BCG vaccination for tuberculosis prevention…") + '" autocomplete="off">' + SMD.ai.noteHtml(st.ai, "title") + '</div>');

    h.push('<div class="rmd-field"><span class="rmd-section-label">Question Framework</span>');
    h.push('<div class="rmd-filter-tabs" role="group" aria-label="Question framework">');
    h.push('<button type="button" class="rmd-chip' + (!peco ? " rmd-chip-active" : "") + '" data-rmd-framework="PICO">PICO (intervention)</button>');
    h.push('<button type="button" class="rmd-chip' + (peco ? " rmd-chip-active" : "") + '" data-rmd-framework="PECO">PECO (exposure)</button>');
    h.push('</div></div>');

    h.push('<div class="rmd-form-row">');
    h.push('<div class="rmd-field"><label for="rmd_proto_pop">Population (who was studied) <span class="rmd-req">*</span></label>');
    h.push('<textarea id="rmd_proto_pop" data-rmd-pico="population" rows="2" maxlength="2000" placeholder="' + (obsProj ? "e.g. Undergraduate medical students aged 18 to 25 years…" : "e.g. Adults with latent tuberculosis infection…") + '">' + esc(d.population) + '</textarea>' + SMD.ai.noteHtml(st.ai, "population") + '</div>');
    h.push('<div class="rmd-field"><label for="rmd_proto_int">' + (peco ? "Exposure (what people were exposed to)" : "Intervention (what was given or done)") + ' <span class="rmd-req">*</span></label>');
    h.push('<textarea id="rmd_proto_int" data-rmd-pico="intervention" rows="2" maxlength="2000" placeholder="' + (peco ? "e.g. Bedtime smartphone screen time >= 2 hours/night…" : "e.g. BCG vaccination at birth…") + '">' + esc(d.intervention) + '</textarea>' + SMD.ai.noteHtml(st.ai, "intervention") + '</div>');
    h.push('</div>');
    h.push('<div class="rmd-form-row">');
    h.push('<div class="rmd-field"><label for="rmd_proto_cmp">' + (peco ? "Comparator (the unexposed group)" : "Comparison (what it was compared with)") + '</label>');
    h.push('<textarea id="rmd_proto_cmp" data-rmd-pico="comparison" rows="2" maxlength="2000" placeholder="' + (peco ? "e.g. Bedtime screen time < 2 hours/night…" : "e.g. No vaccination or placebo…") + '">' + esc(d.comparison) + '</textarea>' + SMD.ai.noteHtml(st.ai, "comparison") + '</div>');
    h.push('<div class="rmd-field"><label for="rmd_proto_out">Outcome (what was measured) <span class="rmd-req">*</span></label>');
    h.push('<textarea id="rmd_proto_out" data-rmd-pico="outcome" rows="2" maxlength="2000" placeholder="' + (obsProj ? "e.g. Poor sleep quality (PSQI global score > 5)…" : "e.g. Incidence of active tuberculosis…") + '">' + esc(d.outcome) + '</textarea>' + SMD.ai.noteHtml(st.ai, "outcome") + '</div>');
    h.push('</div>');

    h.push(fieldListHtml("Eligibility Criteria (who can be included) *", "eligibility", d.eligibility, primaryProj ? "e.g. Enrolled students providing informed consent…" : "e.g. Randomized or quasi-randomized trials…", 500));
    h.push(SMD.ai.noteHtml(st.ai, "eligibility"));

    h.push('<div class="rmd-field"><label for="rmd_proto_primary">Primary Outcome (the main result measured) <span class="rmd-req">*</span></label>');
    h.push('<input type="text" id="rmd_proto_primary" data-rmd-out="primary" maxlength="500" value="' + esc(d.primary) + '" placeholder="' + (obsProj ? "e.g. Poor sleep quality (PSQI global score > 5)…" : "e.g. Confirmed tuberculosis at any follow-up…") + '" autocomplete="off">' + SMD.ai.noteHtml(st.ai, "primary") + '</div>');
    h.push(fieldListHtml("Secondary Outcomes (other results measured)", "secondary", d.secondary, "e.g. All-cause mortality…", 500));
    h.push(SMD.ai.noteHtml(st.ai, "secondary"));
    h.push(fieldListHtml("Time Points (when outcomes were measured)", "timePoints", d.timePoints, "e.g. 12 months…", 200));
    h.push(SMD.ai.noteHtml(st.ai, "timePoints"));
    h.push(fieldListHtml("Planned Subgroups (groups analysed separately)", "subgroups", d.subgroups, "e.g. Age under 5 years…", 500));
    h.push(SMD.ai.noteHtml(st.ai, "subgroups"));

    h.push('<div class="rmd-modal-footer">');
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
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-docx">Download Protocol (DOCX)</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-pdf">Download Protocol (PDF)</button>');
        h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="proto-csv-template">Master Chart Template (.csv)</button>');
      } else {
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
    var fullSecs = buildCompleteProtocolSections(proto, project);
    h.push('<div class="rmd-card" data-rmd-proto-complete="1">');
    h.push('<h3 class="rmd-card-heading">Complete Thesis Protocol &amp; Synopsis (' + fullSecs.length + ' sections)</h3>');
    h.push('<div class="rmd-banner rmd-banner-info" role="status"><strong>Ethics &amp; Registration Status:</strong> Institutional Ethics Committee (IEC) approval and prospective CTRI registration are required before recruiting the first patient.</div>');
    h.push('<details style="margin-top:8px;"><summary style="cursor:pointer;font-weight:600;">Preview all ' + fullSecs.length + ' protocol sections (including CRF proforma, data dictionary template &amp; timeline)</summary>');
    for (var fsi = 0; fsi < fullSecs.length; fsi++) {
      h.push('<div class="rmd-proto-sec-card"><strong class="rmd-proto-sec-head">' + esc(fullSecs[fsi].heading) + '</strong><p class="rmd-proto-sec-body">' + esc(fullSecs[fsi].text) + '</p></div>');
    }
    h.push('</details></div>');
    return h.join("\n");
  }

  function buildCompleteProtocolSections(proto, project) {
    var c = (proto && proto.content) || {};
    var pico = c.pico || {};
    var out = c.outcomes || {};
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
    var ssPara = top.sampleSizeExplanation || top.sampleSizeNote || "Sample size estimated at two-sided alpha = 0.05 and 80% power, inflated by 10% for incomplete records or attrition.";
    var dataFields = (Array.isArray(top.dataToCollect) && top.dataToCollect.length) ? top.dataToCollect : ["Patient ID (anonymised)", "Age (years)", "Sex", "Clinical duration / comorbidities", exp, outc];
    var crfLines = ["Case Record Form (CRF) / Study Proforma Fields:"];
    var dictLines = ["column,type,unit,operational_definition"];
    for (var di = 0; di < dataFields.length; di++) {
      crfLines.push("  " + (di + 1) + ". " + dataFields[di] + ": __________________________");
      var slug = String(dataFields[di]).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || ("var_" + (di + 1));
      dictLines.push('"' + slug + '","text","","Collected per standardized protocol for ' + String(dataFields[di]).replace(/"/g, '""') + '"');
    }
    var refs = [];
    if (top && Array.isArray(top.readingList)) {
      for (var ri = 0; ri < top.readingList.length; ri++) {
        var rp = top.readingList[ri];
        if (rp && (rp.pmid || rp.title)) {
          refs.push((rp.authors ? rp.authors + ". " : "") + (rp.title || "") + (rp.journal ? " " + rp.journal + "." : "") + (rp.year ? " " + rp.year + "." : "") + (rp.pmid ? " PMID: " + rp.pmid + "." : ""));
        }
      }
    }
    if (!refs.length) refs.push("Verify and insert PubMed / Europe PMC references saved in the Literature Search tab before final submission.");

    return [
      { heading: "1. Title", text: title },
      { heading: "2. Background", text: "Clinical context: investigating " + exp + " in relation to " + outc + " among " + pop + " addresses a practical bedside diagnostic or prognostic need using accessible clinical investigations." },
      { heading: "3. Introduction", text: (top.rationale || top.summary || "Routinely available clinical and laboratory markers may aid risk stratification when integrated with standardized outcome definitions.") },
      { heading: "4. Literature Review", text: (top.evidenceSummary || "Published literature was queried via PubMed and Europe PMC. Verified key citations are listed in Section 24; full critical appraisal should be cross-checked in the Search and Screening workspace.") },
      { heading: "5. Rationale", text: (top.whyMatters || "Evaluating " + exp + " using standardized hospital workflows provides locally relevant evidence to guide clinical evaluation and follow-up.") },
      { heading: "6. Research Gap", text: (top.gap || "Local quantitative validation establishing the magnitude, cutoff utility, and confounder adjustment of " + exp + " vs " + outc + " remains limited.") },
      { heading: "7. Research Question", text: (project && project.researchQuestion) || title },
      { heading: "8. Aim and Objectives", text: "Primary Objective: To evaluate " + prim + " comparing " + exp + " vs " + cmp + ".\nSecondary Objectives: To assess " + secOut + "." },
      { heading: "9. Hypothesis", text: "Null Hypothesis (H0): There is no statistically significant association between " + exp + " and " + prim + ".\nAlternate Hypothesis (H1): A clinically and statistically meaningful association exists between " + exp + " and " + prim + "." },
      { heading: "10. Study Design", text: design + " (" + ((c.prospero && c.prospero.framework === "PECO") ? "PECO observational framework" : "PICO framework") + ")." },
      { heading: "11. Study Setting", text: setting },
      { heading: "12. Study Duration", text: duration + " (including synopsis approval, IEC clearance, recruitment, data cleaning, analysis, and thesis submission)." },
      { heading: "13. Study Population", text: pop },
      { heading: "14. Inclusion and Exclusion Criteria", text: elig.map(function (e, idx) { return (idx + 1) + ". " + e; }).join("\n") },
      { heading: "15. Sample Size Calculation and Assumptions", text: ssPara + "\nNote: Key effect-size, prevalence/variance, and attrition assumptions must be reviewed and approved by the thesis supervisor and institutional biostatistician prior to initiation." },
      { heading: "16. Sampling Technique", text: "Consecutive eligible consenting patients meeting inclusion criteria during the recruitment window (" + ((intake.patientsPerMonth ? intake.patientsPerMonth + " expected eligible patients/month" : "all eligible attendees")).toString() + ")." },
      { heading: "17. Methodology", text: "Following written informed consent and IEC approval, baseline demographics, clinical history, physical parameters, and standardized laboratory investigations will be recorded on a structured Case Record Form." },
      { heading: "18. Study Variables and Operational Definitions", text: "Exposure / Predictor: " + exp + "\nComparator: " + cmp + "\nPrimary Outcome: " + prim + "\nSecondary Outcomes: " + secOut + "\nConfounders: " + (top.risks || "Age, sex, disease duration, comorbidities, acute intercurrent illness, concomitant medications.") },
      { heading: "19. Data Collection Procedure", text: "Standardized clinical and laboratory measurements will be entered into a de-identified master chart (patient names, phone numbers, and MRNs excluded from analysis files) under versioned audit control." },
      { heading: "20. Statistical Analysis Plan", text: "Normality assessed via Shapiro-Wilk / skewness; continuous variables summarized as mean +/- SD or median (IQR). Group comparisons via Student t / Mann-Whitney U or ANOVA / Kruskal-Wallis; categorical variables via chi-square or Fisher exact test; multivariable regression adjusted for prespecified confounders; two-sided p < 0.05 significant." },
      { heading: "21. Ethical Considerations", text: "Status: Institutional Ethics Committee (IEC) approval PENDING (must be obtained in writing prior to enrolling any participant). Prospective CTRI registration required for interventional trials and recommended for thesis transparency." },
      { heading: "22. Informed Consent Requirements", text: "Written informed consent in a language understood by the participant (Patient Information Sheet + signed Consent Form) will be obtained after explaining purpose, procedures, confidentiality, and voluntary withdrawal rights." },
      { heading: "23. Patient Confidentiality", text: "Each participant is assigned a coded study ID. Direct identifiers remain solely in a locked linkage log with the investigator; analysis master charts remain de-identified." },
      { heading: "24. References", text: refs.join("\n") },
      { heading: "25. Case Record Form (CRF) / Proforma", text: crfLines.join("\n") },
      { heading: "26. Master Chart / Data Dictionary Template", text: "Recommended spreadsheet header schema (one row per participant, no PHI):\n" + dictLines.join("\n") },
      { heading: "27. Study Timeline", text: "Months 1-2: Synopsis & Protocol Review -> Months 2-4: IEC Clearance & Pre-testing -> Months 4-13: Participant Enrolment & Data Collection -> Months 13-15: Data Cleaning & Statistical Analysis -> Months 15-18: Thesis Writing, Plagiarism/Checklist Audit & Submission." }
    ];
  }

  function protocolCsvTemplate(proto, project) {
    var saved = savedTopicFor(project && project.id);
    var top = (saved && saved.topic) || {};
    var cols = ["study_id", "age_years", "sex"];
    var extra = Array.isArray(top.dataToCollect) ? top.dataToCollect : ["exposure_value", "primary_outcome"];
    for (var i = 0; i < extra.length; i++) {
      var slug = String(extra[i]).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      if (slug && cols.indexOf(slug) < 0 && !/age|sex|id/.test(slug)) cols.push(slug);
    }
    return cols.join(",") + "\nSTUDY_001,,,\n";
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
    h.push('<div class="rmd-modal-footer">');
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

  function saveDraft(container, project) {
    var d = st.draft;
    var missing = validateDraft(d);
    if (missing.length) {
      st.error = { message: "Required before saving: " + missing.join(", ") + ".", code: "invalid_protocol" };
      render(container);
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
      st.draft = null;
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

  function bindEvents(container, project) {
    function on(sel, fn) {
      var els = container.querySelectorAll(sel);
      for (var i = 0; i < els.length; i++) els[i].onclick = fn;
    }
    on('[data-rmd="to-projects"]', function () { SMD.navigate("projects"); });
    on('[data-rmd="proto-retry"]', function () { reload(container); });
    on('[data-rmd="proto-create"]', function () {
      var savedTopic = savedTopicFor(project.id);
      st.draft = savedTopic ? draftFromTopic(savedTopic) : emptyDraft();
      st.framework = savedTopic
        ? frameworkForTopic(savedTopic.topic)
        : (isObservationalStudy(project) ? "PECO" : "PICO");
      st.editing = true;
      st.startingNew = true;
      st.ai = SMD.ai.state();
      st.announce = "";
      st.viewedVersion = null;
      st.viewedProtocol = null;
      render(container);
    });
    on('[data-rmd="proto-edit"]', function () {
      st.draft = draftFromContent(st.protocol.content && st.protocol.content.title, st.protocol.content);
      st.editing = true;
      st.startingNew = false;
      st.ai = SMD.ai.state();
      st.announce = "";
      render(container);
    });
    on('[data-rmd="proto-cancel"]', function () {
      st.editing = false;
      st.startingNew = false;
      st.draft = null;
      st.ai = null;
      st.error = null;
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
      var secs = buildCompleteProtocolSections(proto, project);
      var docxSecs = secs.map(function (s, idx) { return { id: "sec_" + (idx + 1), heading: s.heading, text: s.text }; });
      if (typeof SMD.docxFromSections !== "function") {
        p2().flashNotice(G.document.getElementById("rmdScreenBody"), "Word exporter is loading. Try again.", "error");
        return;
      }
      var title = (project && project.title) || "Thesis Protocol";
      var bytes = SMD.docxFromSections(title, docxSecs, {});
      var slug = p2().fileSlug(title, "protocol") + "-protocol-v" + (proto.version || 1) + ".docx";
      p2().downloadBytes(slug, bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", title);
    });
    on('[data-rmd="proto-pdf"]', function () {
      var proto = st.viewedProtocol || st.protocol;
      if (!proto) return;
      var pdfGen = SMD.pdfFromSections || (typeof require === "function" ? require("./research-pdf-doc.js").pdfFromSections : null);
      if (typeof pdfGen !== "function") {
        p2().flashNotice(G.document.getElementById("rmdScreenBody"), "PDF exporter unavailable.", "error");
        return;
      }
      var title = (project && project.title) || "Thesis Protocol";
      var secs = buildCompleteProtocolSections(proto, project);
      var bytes = pdfGen(title + " (Thesis Protocol v" + (proto.version || 1) + ")", secs, {
        subtitle: "IEC & Registration: Pending approval before recruitment"
      });
      var slug = p2().fileSlug(title, "protocol") + "-protocol-v" + (proto.version || 1) + ".pdf";
      p2().downloadBytes(slug, bytes, "application/pdf", title);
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
      if (titleInput) titleInput.oninput = function () { st.draft.title = this.value; SMD.ai.clearNote(st.ai, "title"); };
      var picoFields = form.querySelectorAll("[data-rmd-pico]");
      for (var p = 0; p < picoFields.length; p++) {
        picoFields[p].oninput = function () {
          var k = this.getAttribute("data-rmd-pico");
          st.draft[k] = this.value;
          SMD.ai.clearNote(st.ai, k);
        };
      }
      var primary = form.querySelector("[data-rmd-out='primary']");
      if (primary) primary.oninput = function () { st.draft.primary = this.value; SMD.ai.clearNote(st.ai, "primary"); };
      var listInputs = form.querySelectorAll("[data-rmd-list]");
      for (var l = 0; l < listInputs.length; l++) {
        listInputs[l].oninput = function () {
          var key = this.getAttribute("data-rmd-list");
          var idx = parseInt(this.getAttribute("data-rmd-idx"), 10);
          st.draft[key][idx] = this.value;
          SMD.ai.clearNote(st.ai, key);
        };
      }
      if (st.ai) {
        SMD.ai.bind(container, st.ai, {
          pid: project.id,
          task: "protocol",
          label: "protocol",
          input: function () { return { title: st.draft.title, framework: st.framework, researchQuestion: project.researchQuestion || "" }; },
          apply: function (draft) {
            var d = draft || {};
            /* server shape (contracts/phase-5/ai-draft.md): pico{} or peco{}, outcomes{ primary, secondary } */
            var pico = d.pico || d.peco || {};
            var outs = d.outcomes || {};
            d = { title: d.title, population: d.population || pico.population, intervention: d.intervention || pico.intervention || pico.exposure,
              comparison: d.comparison || pico.comparison, outcome: d.outcome || pico.outcome, primary: d.primary || outs.primary,
              eligibility: d.eligibility, secondary: d.secondary || outs.secondary, timePoints: d.timePoints, subgroups: d.subgroups };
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
    buildCompleteProtocolSections: buildCompleteProtocolSections
  };

})(typeof window !== "undefined" ? window : globalThis);