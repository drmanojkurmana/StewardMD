/* cme-screens.js - CME/CPD tracker UI screens.
 * Scoped to #cmeRoot / #cmeScroll / .cme-*. ES5 IIFE.
 * All domain math lives in cme-model.js; encrypted storage lives in cme-store.js.
 * No em-dash or en-dash in UI copy. 46px+ tap targets, 16px inputs, light & dark.
 */
(function () {
  "use strict";

  var G = (typeof window !== "undefined") ? window : globalThis;

  function M() { return G.SMD_CME_MODEL || null; }
  function ST() { return G.SMD_CME_STORE || null; }
  function FL() { return G.SMD_CME_FLAGS || null; }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function ic(name) {
    return '<span class="material-symbols-rounded" aria-hidden="true">' + name + "</span>";
  }
  function haptic(kind) {
    try { if (G.SMD_HAPTICS && G.SMD_HAPTICS[kind]) G.SMD_HAPTICS[kind](); } catch (e) {}
  }
  function toast(msg) {
    try { if (G.toast) return G.toast(msg); } catch (e) {}
    try { if (G.SB && G.SB.toast) return G.SB.toast(msg); } catch (e) {}
  }
  function httpsOnly(u) {
    var s = String(u || "").replace(/^\s+|\s+$/g, "");
    return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : "";
  }
  function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(2) + " MB";
  }
  function formatHours(h) {
    var n = Number(h) || 0;
    return String(Math.round(n * 100) / 100);
  }

  var state = {
    root: null,
    route: "home",
    loaded: false,
    loading: false,
    councilsData: { councils: [], categories: [] },
    storeState: {
      version: 1,
      profile: { stateCouncilId: "", renewalDate: "", cycleStartDate: "" },
      entries: []
    },
    selectedCycleOffset: 0,
    form: null,
    formErrors: {},
    formNotice: "",
    confirmDelete: false,
    pendingFile: null,
    removeAttachment: false,
    councilQuery: "",
    councilDraft: null,
    certData: null,
    certLoading: false,
    certError: "",
    backupNotice: "",
    backupNoticeOk: true,
    pendingImportText: "",
    pendingImportEncrypted: false,
    recentActivities: []
  };

  function recordRecentActivity(act) {
    if (!act || !act.title) return;
    var item = {
      title: String(act.title || "").slice(0, 200),
      organiser: String(act.organiser || "StewardMD").slice(0, 200),
      date: String(act.date || (M() ? M().todayIso() : "")).slice(0, 10),
      hours: Number(act.hours) > 0 ? Number(act.hours) : 0.5,
      category: String(act.category || "Clinical Bulletin / Module").slice(0, 80),
      accreditingCouncil: String(act.accreditingCouncil || "").slice(0, 140),
      sourceRef: act.sourceRef || null
    };
    var next = [item];
    for (var i = 0; i < state.recentActivities.length && next.length < 6; i++) {
      var prev = state.recentActivities[i];
      if (!prev) continue;
      var sameRef = item.sourceRef && prev.sourceRef &&
        item.sourceRef.type === prev.sourceRef.type && item.sourceRef.id === prev.sourceRef.id;
      if (!sameRef && prev.title !== item.title) next.push(prev);
    }
    state.recentActivities = next;
  }

  function currentDoctorInfo() {
    var out = { name: "", regNo: "" };
    try {
      var a = JSON.parse(G.localStorage.getItem("stewardmd_account") || "null");
      if (a && a.name) out.name = String(a.name);
      var uid = (a && (a.uid || a.email)) || "";
      if (uid) {
        var pc = JSON.parse(G.localStorage.getItem("smd_profile_cache:" + uid) || "null");
        if (pc) {
          if (pc.name && !out.name) out.name = String(pc.name);
          if (pc.regNo) out.regNo = String(pc.regNo);
        }
      }
    } catch (e) {}
    return out;
  }

  function syncCouncilToAccountProfile(councilId) {
    try {
      var cu = G.SMD_AUTH && G.SMD_AUTH.currentUser;
      if (!cu || typeof cu.getIdToken !== "function") return;
      cu.getIdToken().then(function (tok) {
        return G.fetch((G.SMD_API_BASE || "") + "/api/auth/save-profile", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok },
          body: JSON.stringify({ patch: true, stateCouncil: String(councilId || "") })
        });
      }).catch(function () {});
    } catch (e) {}
  }

  function loadAll(force) {
    if (state.loading && !force) return Promise.resolve();
    var st = ST();
    if (!st) return Promise.resolve();
    state.loading = true;
    return Promise.all([st.loadCouncils(), st.loadState()]).then(function (res) {
      state.councilsData = res[0] || { councils: [], categories: [] };
      if (res[1] && res[1].state) state.storeState = res[1].state;
      state.loaded = true;
      state.loading = false;
      paint();
    }).catch(function () {
      state.loaded = true;
      state.loading = false;
      paint();
    });
  }

  function resolvedCouncil() {
    var m = M();
    if (!m) return { id: "nmc", name: "National Medical Commission (NMC baseline)", shortName: "NMC", hoursRequired: 30, cycleYears: 5, unit: "credit hours", review: "ai_drafted", sourceUrl: "https://www.nmc.org.in/" };
    return m.resolveCouncil(state.councilsData, state.storeState.profile.stateCouncilId);
  }

  function openAddWithPrefill(prefill) {
    prefill = prefill || {};
    var m = M();
    var c = resolvedCouncil();
    state.form = {
      id: "",
      title: String(prefill.title || ""),
      organiser: String(prefill.organiser || ""),
      date: String(prefill.date || (m ? m.todayIso() : "")),
      hours: prefill.hours != null ? String(prefill.hours) : "",
      category: String(prefill.category || (state.councilsData.categories && state.councilsData.categories[0]) || "Conference / Workshop"),
      accreditingCouncil: String(prefill.accreditingCouncil || c.shortName || c.name || "NMC"),
      notes: String(prefill.notes || ""),
      attachment: null,
      sourceRef: prefill.sourceRef || null
    };
    state.formErrors = {};
    state.formNotice = "";
    state.confirmDelete = false;
    state.pendingFile = null;
    state.removeAttachment = false;
    state.route = "add";
    paint();
  }

  function openEditEntry(id) {
    var list = state.storeState.entries || [];
    var found = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) { found = list[i]; break; }
    }
    if (!found) {
      state.route = "home";
      paint();
      return;
    }
    state.form = {
      id: found.id,
      title: found.title || "",
      organiser: found.organiser || "",
      date: found.date || "",
      hours: String(found.hours || ""),
      category: found.category || "Conference / Workshop",
      accreditingCouncil: found.accreditingCouncil || "",
      notes: found.notes || "",
      attachment: found.attachment || null,
      sourceRef: found.sourceRef || null
    };
    state.formErrors = {};
    state.formNotice = "";
    state.confirmDelete = false;
    state.pendingFile = null;
    state.removeAttachment = false;
    state.route = "edit/" + id;
    paint();
  }

  function openCouncilView() {
    var p = state.storeState.profile || {};
    var c = resolvedCouncil();
    state.councilQuery = "";
    state.councilDraft = {
      stateCouncilId: p.stateCouncilId || c.id || "nmc",
      renewalDate: p.renewalDate || "",
      cycleStartDate: p.cycleStartDate || ""
    };
    state.route = "council";
    paint();
  }

  function openCertView(attId) {
    var st = ST();
    state.certData = null;
    state.certError = "";
    state.certLoading = true;
    state.route = "cert/" + attId;
    paint();
    if (!st) {
      state.certLoading = false;
      state.certError = "Storage unavailable.";
      paint();
      return;
    }
    st.loadAttachment(attId).then(function (att) {
      state.certLoading = false;
      if (!att || !att.dataUrl) {
        state.certError = "Certificate could not be decrypted on this device.";
      } else {
        state.certData = att;
      }
      paint();
    }).catch(function () {
      state.certLoading = false;
      state.certError = "Could not load certificate.";
      paint();
    });
  }

  function exportSummaryPdf() {
    var m = M();
    if (!m) return;
    var c = resolvedCouncil();
    var p = state.storeState.profile || {};
    var summary = m.summarizeCycle(state.storeState.entries || [], c, {
      renewalDate: p.renewalDate,
      cycleStartDate: p.cycleStartDate
    });
    var html = m.buildSummaryHtml({
      summary: summary,
      doctor: currentDoctorInfo()
    });
    var fileName = ("StewardMD-CME-" + (c.shortName || "summary") + "-" + m.todayIso()).replace(/[^\w.-]+/g, "-");
    var title = "CME / CPD Credit Summary";
    var N = G.SMD_NATIVE;
    if (G.SMD_IS_NATIVE && N && typeof N.sharePdfFromHtml === "function") {
      N.sharePdfFromHtml(html, fileName, title).catch(function () {
        if (G.SMD_PDF && G.SMD_PDF.fromHtml) {
          G.SMD_PDF.fromHtml(html, fileName, title).catch(function () { printHtmlFallback(html); });
        } else {
          printHtmlFallback(html);
        }
      });
      return;
    }
    if (G.SMD_PDF && typeof G.SMD_PDF.fromHtml === "function") {
      G.SMD_PDF.fromHtml(html, fileName, title).catch(function () { printHtmlFallback(html); });
      return;
    }
    printHtmlFallback(html);
  }

  function printHtmlFallback(html) {
    try {
      var w = G.open("", "_blank");
      if (!w) { toast("Allow pop-ups or use Export JSON."); return false; }
      w.document.write(html);
      w.document.close();
      setTimeout(function () { try { w.print(); } catch (e) {} }, 300);
      return true;
    } catch (e) {
      toast("Print export unavailable.");
      return false;
    }
  }

  function triggerDownload(filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {}
      }, 200);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ── Renderers ───────────────────────────────────────────────────────────── */

  function renderHeader(title, sub, showBack, showAdd) {
    var leftBtn = showBack
      ? '<button type="button" class="cme-hbtn cme-back" data-cme-act="back" aria-label="Back">' + ic("arrow_back") + "</button>"
      : '<button type="button" class="cme-hbtn cme-close" data-cme-act="close" aria-label="Close CME Credits">' + ic("close") + "</button>";
    var rightBtn = showAdd
      ? '<button type="button" class="cme-hbtn cme-hbtn-pri" data-cme-act="go-add">' + ic("add") + "<span>Log CME</span></button>"
      : "";
    return '<header class="cme-head">' + leftBtn +
      '<div class="cme-htitle">' + esc(title) + (sub ? '<span class="cme-hsub">' + esc(sub) + "</span>" : "") + "</div>" +
      rightBtn + "</header>";
  }

  function renderHome() {
    var m = M();
    var st = ST();
    var c = resolvedCouncil();
    var p = state.storeState.profile || {};
    var grouped = m ? m.summarizeByCycle(state.storeState.entries || [], c, {
      renewalDate: p.renewalDate,
      cycleStartDate: p.cycleStartDate
    }) : { active: null, cycles: [] };
    var active = grouped.active;
    var cycles = grouped.cycles || [];

    var selectedBucket = cycles[0] || null;
    for (var bi = 0; bi < cycles.length; bi++) {
      if (cycles[bi].offset === state.selectedCycleOffset) { selectedBucket = cycles[bi]; break; }
    }
    if (selectedBucket) state.selectedCycleOffset = selectedBucket.offset;

    var pct = active ? active.pct : 0;
    var r = 44;
    var circ = 2 * Math.PI * r;
    var dashOffset = circ - (circ * Math.min(100, Math.max(0, pct)) / 100);

    var cy = active ? active.cycle : { startDate: "", endDate: "", hasDeadline: false, statusLabel: "Renewal date not set" };
    var statusCls = "cme-status";
    var statusIcon = "event";
    if (active && active.met) {
      statusCls += " ok";
      statusIcon = "check_circle";
    } else if (cy.isOverdue) {
      statusCls += " bad";
      statusIcon = "warning";
    } else if (cy.isDueSoon) {
      statusCls += " warn";
      statusIcon = "schedule";
    }

    var srcUrl = httpsOnly(c.sourceUrl);
    var reviewBanner = (active && active.unreviewed)
      ? '<div class="cme-review-note" role="note">' +
          "<strong>Requirement to be confirmed:</strong> this council entry is pending clinician verification (" +
          esc(c.hoursRequired) + " " + esc(c.unit || "credit hours") + " / " + esc(c.cycleYears) + " years). " +
          (srcUrl ? '<a href="' + esc(srcUrl) + '" target="_blank" rel="noopener noreferrer">Check council reference</a>' : "") +
        "</div>"
      : (srcUrl ? '<div class="cme-source-note">Reference: <a href="' + esc(srcUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.shortName || c.name) + "</a></div>" : "");

    var cryptoWarn = (st && !st.cryptoAvailable())
      ? '<div class="cme-alert" role="alert">Device encryption (WebCrypto) is unavailable here. Device-local CME storage is disabled to protect your records.</div>'
      : "";

    var cycleChips = "";
    if (cycles.length > 1) {
      cycleChips = '<div class="cme-cycles" role="tablist" aria-label="CME cycles">';
      for (var ci = 0; ci < cycles.length; ci++) {
        var bk = cycles[ci];
        var isOn = selectedBucket && bk.offset === selectedBucket.offset;
        cycleChips += '<button type="button" role="tab" aria-selected="' + (isOn ? "true" : "false") + '" class="cme-chip' + (isOn ? " on" : "") + '" data-cme-cycle="' + esc(bk.offset) + '">' +
          esc(bk.label) + " (" + esc(formatHours(bk.totalHours)) + ")</button>";
      }
      cycleChips += "</div>";
    }

    var catHtml = "";
    if (active && active.totalHours > 0 && state.selectedCycleOffset === 0) {
      var cats = Object.keys(active.byCategory || {});
      if (cats.length) {
        catHtml = '<div class="cme-sec-h"><h2 class="cme-sec-t">Credits by category</h2><span class="cme-sec-meta">Current cycle</span></div><div class="cme-card">';
        for (var k = 0; k < cats.length; k++) {
          var cname = cats[k];
          var chrs = active.byCategory[cname];
          var wPct = active.totalHours > 0 ? Math.min(100, Math.round((chrs / active.totalHours) * 100)) : 0;
          catHtml += '<div class="cme-cat-row">' +
            '<div class="cme-cat-top"><span>' + esc(cname) + '</span><span class="cme-cat-val">' + esc(formatHours(chrs)) + " cr</span></div>" +
            '<div class="cme-bar"><div class="cme-bar-fill" style="width:' + wPct + '%"></div></div>' +
          "</div>";
        }
        catHtml += "</div>";
      }
    }

    var entries = selectedBucket ? selectedBucket.entries : [];
    var listHtml = "";
    if (!entries.length) {
      listHtml = '<div class="cme-card cme-empty">' +
        '<div class="cme-empty-ico">' + ic("school") + "</div>" +
        '<h3 class="cme-empty-t">No CME activities in this cycle</h3>' +
        '<p class="cme-empty-p">Log conferences, workshops, journal CME, or teaching sessions. Certificates stay encrypted on your device.</p>' +
        '<button type="button" class="cme-btn cme-btn-pri" data-cme-act="go-add">' + ic("add") + "Log CME activity</button>" +
      "</div>";
    } else {
      listHtml = '<div class="cme-list">';
      for (var ei = 0; ei < entries.length; ei++) {
        var e = entries[ei];
        var certBtn = e.attachment && e.attachment.id
          ? '<button type="button" class="cme-entry-btn" data-cme-cert="' + esc(e.attachment.id) + '">' +
              ic(e.attachment.kind === "pdf" ? "picture_as_pdf" : "image") +
              (e.attachment.kind === "pdf" ? "View PDF" : "View photo") +
            "</button>"
          : "";
        listHtml += '<article class="cme-entry">' +
          '<div class="cme-entry-top">' +
            '<h3 class="cme-entry-title">' + esc(e.title) + "</h3>" +
            '<span class="cme-entry-hrs">' + esc(formatHours(e.hours)) + " cr</span>" +
          "</div>" +
          '<div class="cme-entry-meta">' +
            esc(e.organiser) + " · " + esc(e.date) + "<br>" +
            esc(e.category) + " · " + esc(e.accreditingCouncil) +
          "</div>" +
          '<div class="cme-entry-foot">' +
            certBtn +
            '<button type="button" class="cme-entry-btn" data-cme-edit="' + esc(e.id) + '">' + ic("edit") + "Edit</button>" +
          "</div>" +
        "</article>";
      }
      listHtml += "</div>";
    }

    var statusText = active && active.met
      ? "Target met (" + esc(formatHours(active.totalHours)) + " / " + esc(formatHours(active.requiredHours)) + ")"
      : cy.statusLabel;

    return renderHeader("CME Credits", c.shortName || c.name, false, true) +
      '<div class="cme-scroll" id="cmeScroll"><div class="cme-wrap">' +
        cryptoWarn +
        '<section class="cme-card cme-hero" aria-label="Renewal cycle progress">' +
          '<div class="cme-hero-top">' +
            '<div class="cme-ring-wrap" role="img" aria-label="' + esc(pct) + '% of CME cycle credits logged">' +
              '<svg class="cme-ring-svg" viewBox="0 0 112 112" aria-hidden="true">' +
                '<circle class="cme-ring-track" cx="56" cy="56" r="' + r + '"></circle>' +
                '<circle class="cme-ring-fill' + (active && active.met ? " met" : "") + '" cx="56" cy="56" r="' + r + '" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + dashOffset.toFixed(2) + '"></circle>' +
              "</svg>" +
              '<div class="cme-ring-center">' +
                '<span class="cme-ring-num">' + esc(formatHours(active ? active.totalHours : 0)) + "/" + esc(formatHours(active ? active.requiredHours : 30)) + "</span>" +
                '<span class="cme-ring-sub">' + esc(pct) + "%</span>" +
              "</div>" +
            "</div>" +
            '<div class="cme-hero-info">' +
              '<h2 class="cme-council-name">' + esc(c.name) + "</h2>" +
              '<p class="cme-cycle-range">Cycle: ' + esc(cy.startDate || "") + " to " + esc(cy.endDate || "") + " (" + esc(cy.cycleYears || 5) + " yr)</p>" +
              '<span class="' + statusCls + '">' + ic(statusIcon) + esc(statusText) + "</span>" +
            "</div>" +
          "</div>" +
          reviewBanner +
          '<div class="cme-stats-row">' +
            '<div class="cme-stat"><div class="cme-stat-v">' + esc(formatHours(active ? active.totalHours : 0)) + '</div><div class="cme-stat-k">Logged</div></div>' +
            '<div class="cme-stat"><div class="cme-stat-v">' + esc(formatHours(active ? active.remainingHours : 30)) + '</div><div class="cme-stat-k">Remaining</div></div>' +
            '<div class="cme-stat"><div class="cme-stat-v">' + esc(cy.hasDeadline ? cy.endDate : "Not set") + '</div><div class="cme-stat-k">Renewal date</div></div>' +
          "</div>" +
          '<div class="cme-actions">' +
            '<button type="button" class="cme-btn" data-cme-act="go-council">' + ic("account_balance") + "Council &amp; cycle</button>" +
            '<button type="button" class="cme-btn" data-cme-act="export-pdf">' + ic("picture_as_pdf") + "Summary PDF</button>" +
            '<button type="button" class="cme-btn" data-cme-act="go-backup">' + ic("folder_zip") + "Import / export</button>" +
            '<button type="button" class="cme-btn cme-btn-pri" data-cme-act="go-add">' + ic("add") + "Log activity</button>" +
          "</div>" +
        "</section>" +
        catHtml +
        '<div class="cme-sec-h"><h2 class="cme-sec-t">Logged activities</h2><span class="cme-sec-meta">' + esc(entries.length) + " entries</span></div>" +
        cycleChips +
        listHtml +
      "</div></div>";
  }

  function renderForm() {
    var f = state.form || {};
    var isEdit = !!f.id;
    var cats = (state.councilsData && Array.isArray(state.councilsData.categories) && state.councilsData.categories.length)
      ? state.councilsData.categories
      : (M() ? M().DEFAULT_CATEGORIES : ["Conference / Workshop", "Other"]);
    var councils = (state.councilsData && state.councilsData.councils) || [];
    var errs = state.formErrors || {};
    var selCouncil = resolvedCouncil();

    var quickHtml = "";
    if (!isEdit && state.recentActivities.length) {
      quickHtml = '<div class="cme-card"><div class="cme-sec-t" style="margin-bottom:8px">Recent StewardMD activities</div>' +
        '<div class="cme-quick-list">';
      for (var qi = 0; qi < state.recentActivities.length; qi++) {
        var qa = state.recentActivities[qi];
        quickHtml += '<button type="button" class="cme-quick-item" data-cme-quick="' + qi + '">' +
          "<span>" + esc(qa.title) + "</span><span>+" + esc(formatHours(qa.hours)) + " cr</span>" +
        "</button>";
      }
      quickHtml += "</div></div>";
    }

    var catOptions = "";
    for (var ci = 0; ci < cats.length; ci++) {
      var cv = cats[ci];
      catOptions += '<option value="' + esc(cv) + '"' + (f.category === cv ? " selected" : "") + ">" + esc(cv) + "</option>";
    }

    var councilDatalist = '<datalist id="cmeCouncilSuggestions">';
    for (var i = 0; i < councils.length; i++) {
      if (!councils[i]) continue;
      councilDatalist += '<option value="' + esc(councils[i].shortName || councils[i].name) + '"></option>';
    }
    councilDatalist += "</datalist>";

    var certSummary = "";
    if (state.pendingFile) {
      certSummary = '<div class="cme-hint">Ready to encrypt on device: <strong>' + esc(state.pendingFile.name) + "</strong> (" + esc(formatBytes(state.pendingFile.size)) + ")</div>";
    } else if (f.attachment && !state.removeAttachment) {
      certSummary = '<div class="cme-hint" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px">' +
        "<span>Attached: <strong>" + esc(f.attachment.name || "certificate") + "</strong> (" + esc(formatBytes(f.attachment.size || 0)) + ")</span>" +
        '<button type="button" class="cme-entry-btn" data-cme-act="remove-att">Remove</button>' +
      "</div>";
    } else {
      certSummary = '<div class="cme-hint">Photo (JPEG/PNG) or PDF up to 5 MB. Encrypted on device only; never uploaded automatically.</div>';
    }

    var deleteBlock = "";
    if (isEdit) {
      if (state.confirmDelete) {
        deleteBlock = '<div class="cme-confirm-box">' +
          "<div>Delete this CME entry and any attached certificate from this device?</div>" +
          '<div class="cme-confirm-row">' +
            '<button type="button" class="cme-btn" data-cme-act="cancel-delete">Cancel</button>' +
            '<button type="button" class="cme-btn cme-btn-danger" data-cme-act="confirm-delete">Delete entry</button>' +
          "</div>" +
        "</div>";
      } else {
        deleteBlock = '<button type="button" class="cme-btn cme-btn-danger cme-btn-full" data-cme-act="ask-delete">' + ic("delete") + "Delete entry</button>";
      }
    }

    return renderHeader(isEdit ? "Edit CME activity" : "Log CME activity", selCouncil.shortName || "", true, false) +
      '<div class="cme-scroll" id="cmeScroll"><div class="cme-wrap">' +
        (state.formNotice ? '<div class="cme-alert" role="alert">' + esc(state.formNotice) + "</div>" : "") +
        quickHtml +
        '<form class="cme-card" id="cmeEntryForm" novalidate>' +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeTitle">Activity title</label>' +
            '<input class="cme-input" id="cmeTitle" name="title" type="text" required maxlength="200" value="' + esc(f.title || "") + '" placeholder="Annual Cardiology Update 2026">' +
            (errs.title ? '<div class="cme-err">' + esc(errs.title) + "</div>" : "") +
          "</div>" +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeOrganiser">Organiser or institution</label>' +
            '<input class="cme-input" id="cmeOrganiser" name="organiser" type="text" required maxlength="200" value="' + esc(f.organiser || "") + '" placeholder="Cardiological Society of India">' +
            (errs.organiser ? '<div class="cme-err">' + esc(errs.organiser) + "</div>" : "") +
          "</div>" +
          '<div class="cme-field-row">' +
            '<div class="cme-field">' +
              '<label class="cme-label" for="cmeDate">Date</label>' +
              '<input class="cme-input" id="cmeDate" name="date" type="date" required value="' + esc(f.date || "") + '">' +
              (errs.date ? '<div class="cme-err">' + esc(errs.date) + "</div>" : "") +
            "</div>" +
            '<div class="cme-field">' +
              '<label class="cme-label" for="cmeHours">Credit hours</label>' +
              '<input class="cme-input" id="cmeHours" name="hours" type="number" step="0.25" min="0.25" max="500" required value="' + esc(f.hours || "") + '" placeholder="4">' +
              (errs.hours ? '<div class="cme-err">' + esc(errs.hours) + "</div>" : "") +
            "</div>" +
          "</div>" +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeCategory">Category</label>' +
            '<select class="cme-select" id="cmeCategory" name="category">' + catOptions + "</select>" +
            (errs.category ? '<div class="cme-err">' + esc(errs.category) + "</div>" : "") +
          "</div>" +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeCouncil">Accrediting council</label>' +
            '<input class="cme-input" id="cmeCouncil" name="accreditingCouncil" type="text" list="cmeCouncilSuggestions" required maxlength="140" value="' + esc(f.accreditingCouncil || "") + '" placeholder="DMC, MMC, TSMC, or NMC">' +
            councilDatalist +
            (errs.accreditingCouncil ? '<div class="cme-err">' + esc(errs.accreditingCouncil) + "</div>" : "") +
          "</div>" +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeNotes">Notes (optional)</label>' +
            '<textarea class="cme-textarea" id="cmeNotes" name="notes" maxlength="500" placeholder="Certificate number or speaker details">' + esc(f.notes || "") + "</textarea>" +
          "</div>" +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeFile">Certificate photo or PDF</label>' +
            '<input class="cme-input" id="cmeFile" type="file" accept="image/*,application/pdf">' +
            certSummary +
          "</div>" +
          '<div class="cme-form-actions">' +
            '<button type="submit" class="cme-btn cme-btn-pri cme-btn-full">' + ic("save") + (isEdit ? "Save changes" : "Save CME entry") + "</button>" +
            deleteBlock +
          "</div>" +
        "</form>" +
      "</div></div>";
  }

  function renderCouncil() {
    var m = M();
    var d = state.councilDraft || { stateCouncilId: "nmc", renewalDate: "", cycleStartDate: "" };
    var list = (state.councilsData && state.councilsData.councils) || [];
    var q = String(state.councilQuery || "").toLowerCase().replace(/^\s+|\s+$/g, "");
    var filtered = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item) continue;
      if (!q || (item.name + " " + item.shortName + " " + item.state).toLowerCase().indexOf(q) >= 0) {
        filtered.push(item);
      }
    }

    var sel = m ? m.resolveCouncil(state.councilsData, d.stateCouncilId) : null;
    var preview = m ? m.computeCycle({
      cycleYears: (sel && sel.cycleYears) || 5,
      renewalDate: d.renewalDate,
      cycleStartDate: d.cycleStartDate
    }) : null;

    var listHtml = "";
    for (var j = 0; j < filtered.length; j++) {
      var c = filtered[j];
      var isOn = sel && c.id === sel.id;
      var revNote = (m && m.isUnreviewed(c)) ? " · Requirement to be confirmed" : "";
      listHtml += '<button type="button" class="cme-council-item' + (isOn ? " on" : "") + '" data-cme-pick-council="' + esc(c.id) + '">' +
        '<span class="cme-council-item-t">' + esc(c.name) + "</span>" +
        '<span class="cme-council-item-s">' + esc(c.hoursRequired) + " " + esc(c.unit || "credit hours") + " / " + esc(c.cycleYears) + " yrs" + esc(revNote) + "</span>" +
      "</button>";
    }

    var selSrc = sel ? httpsOnly(sel.sourceUrl) : "";
    var selNote = sel && m && m.isUnreviewed(sel)
      ? '<div class="cme-review-note" style="margin-top:10px">' +
          "<strong>Requirement to be confirmed:</strong> " + esc(sel.notes || "") +
          (selSrc ? ' <a href="' + esc(selSrc) + '" target="_blank" rel="noopener noreferrer">Official site</a>' : "") +
        "</div>"
      : "";

    return renderHeader("Council & renewal cycle", sel ? sel.shortName : "", true, false) +
      '<div class="cme-scroll" id="cmeScroll"><div class="cme-wrap">' +
        '<div class="cme-card">' +
          '<h2 class="cme-sec-t" style="margin-bottom:10px">Renewal cycle dates</h2>' +
          '<div class="cme-field-row">' +
            '<div class="cme-field">' +
              '<label class="cme-label" for="cmeRenewalDate">Next renewal date</label>' +
              '<input class="cme-input" id="cmeRenewalDate" type="date" value="' + esc(d.renewalDate || "") + '">' +
            "</div>" +
            '<div class="cme-field">' +
              '<label class="cme-label" for="cmeCycleStartDate">Or cycle start date</label>' +
              '<input class="cme-input" id="cmeCycleStartDate" type="date" value="' + esc(d.cycleStartDate || "") + '">' +
            "</div>" +
          "</div>" +
          (preview ? '<div class="cme-hint">Window: <strong>' + esc(preview.startDate) + " to " + esc(preview.endDate) + "</strong> · " + esc(preview.statusLabel) + "</div>" : "") +
          selNote +
          '<div style="margin-top:14px">' +
            '<button type="button" class="cme-btn cme-btn-pri cme-btn-full" data-cme-act="save-council">' + ic("check") + "Save council &amp; cycle</button>" +
          "</div>" +
        "</div>" +
        '<div class="cme-sec-h"><h2 class="cme-sec-t">State Medical Council</h2><span class="cme-sec-meta" id="cmeCouncilCount">' + esc(filtered.length) + " listed</span></div>" +
        '<div class="cme-field">' +
          '<label class="cme-label" for="cmeCouncilSearch">Search state or council</label>' +
          '<input class="cme-input" id="cmeCouncilSearch" type="search" value="' + esc(state.councilQuery || "") + '" placeholder="Maharashtra, Delhi, NMC">' +
        "</div>" +
        '<div class="cme-council-list" id="cmeCouncilList">' + (listHtml || '<div class="cme-card">No matching council found.</div>') + "</div>" +
      "</div></div>";
  }

  function renderCert() {
    var body = "";
    if (state.certLoading) {
      body = '<div class="cme-card">Decrypting certificate from device store...</div>';
    } else if (state.certError || !state.certData) {
      body = '<div class="cme-alert" role="alert">' + esc(state.certError || "Certificate not found.") + "</div>";
    } else {
      var att = state.certData;
      var preview = att.kind === "pdf"
        ? '<iframe class="cme-cert-pdf" title="CME certificate PDF" src="' + esc(att.dataUrl) + '"></iframe>'
        : '<img class="cme-cert-img" alt="CME certificate" src="' + esc(att.dataUrl) + '">';
      body = '<div class="cme-card">' +
        '<div style="margin-bottom:10px"><strong>' + esc(att.name || "Certificate") + "</strong> · " + esc(formatBytes(att.size)) + "</div>" +
        preview +
        '<div class="cme-hint" style="margin-top:10px">Stored encrypted on this device only. Never uploaded automatically.</div>' +
        '<div style="margin-top:12px">' +
          '<a class="cme-btn cme-btn-full" href="' + esc(att.dataUrl) + '" download="' + esc(att.name || "certificate") + '">' + ic("download") + "Save copy to device</a>" +
        "</div>" +
      "</div>";
    }
    return renderHeader("Certificate", "Encrypted on device", true, false) +
      '<div class="cme-scroll" id="cmeScroll"><div class="cme-wrap">' + body + "</div></div>";
  }

  function renderBackup() {
    var notice = state.backupNotice
      ? '<div class="cme-alert ' + (state.backupNoticeOk ? "ok" : "") + '" role="status">' + esc(state.backupNotice) + "</div>"
      : "";
    var pwdPrompt = state.pendingImportEncrypted
      ? '<div class="cme-field" style="margin-top:10px">' +
          '<label class="cme-label" for="cmeImportPwd">Backup password</label>' +
          '<input class="cme-input" id="cmeImportPwd" type="password" autocomplete="off" placeholder="Enter backup password">' +
          '<button type="button" class="cme-btn cme-btn-pri cme-btn-full" style="margin-top:8px" data-cme-act="run-enc-import">' + ic("lock_open") + "Decrypt &amp; import</button>" +
        "</div>"
      : "";

    return renderHeader("Export & backup", "Device-local records", true, false) +
      '<div class="cme-scroll" id="cmeScroll"><div class="cme-wrap">' +
        notice +
        '<div class="cme-card">' +
          '<h2 class="cme-sec-t" style="margin-bottom:6px">Renewal summary PDF</h2>' +
          '<p class="cme-hint" style="margin:0 0 12px">Generate a printable summary of your current cycle, credit hours, and council notes.</p>' +
          '<button type="button" class="cme-btn cme-btn-pri cme-btn-full" data-cme-act="export-pdf">' + ic("picture_as_pdf") + "Export summary PDF</button>" +
        "</div>" +
        '<div class="cme-card">' +
          '<h2 class="cme-sec-t" style="margin-bottom:6px">Export backup</h2>' +
          '<p class="cme-hint" style="margin:0 0 12px">Records stay on this device unless you export a backup file yourself.</p>' +
          '<label style="display:flex;align-items:center;gap:8px;min-height:46px;font-size:14px;margin-bottom:10px">' +
            '<input type="checkbox" id="cmeExpIncludeAtt" checked style="width:20px;height:20px">' +
            "<span>Include attached certificate photos and PDFs</span>" +
          "</label>" +
          '<button type="button" class="cme-btn cme-btn-full" style="margin-bottom:12px" data-cme-act="export-json">' + ic("download") + "Export JSON bundle</button>" +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeBackupPwd">Encrypted backup password (min 8 characters)</label>' +
            '<input class="cme-input" id="cmeBackupPwd" type="password" autocomplete="new-password" placeholder="At least 8 characters">' +
          "</div>" +
          '<button type="button" class="cme-btn cme-btn-full" data-cme-act="export-enc">' + ic("enhanced_encryption") + "Export encrypted .smdcmebk</button>" +
        "</div>" +
        '<div class="cme-card">' +
          '<h2 class="cme-sec-t" style="margin-bottom:6px">Import backup</h2>' +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeImportMode">Import mode</label>' +
            '<select class="cme-select" id="cmeImportMode">' +
              '<option value="merge">Merge with existing entries (keep newer)</option>' +
              '<option value="replace">Replace existing CME entries</option>' +
            "</select>" +
          "</div>" +
          '<div class="cme-field">' +
            '<label class="cme-label" for="cmeImportFile">Choose .json or .smdcmebk file</label>' +
            '<input class="cme-input" id="cmeImportFile" type="file" accept=".json,.smdcmebk,application/json">' +
          "</div>" +
          pwdPrompt +
        "</div>" +
      "</div></div>";
  }

  function paint() {
    if (!state.root) return;
    var html = "";
    if (!state.loaded && state.loading) {
      html = renderHeader("CME Credits", "Loading...", false, false) +
        '<div class="cme-scroll" id="cmeScroll"><div class="cme-wrap"><div class="cme-card">Loading CME logbook...</div></div></div>';
    } else if (state.route === "add" || state.route.indexOf("edit/") === 0) {
      html = renderForm();
    } else if (state.route === "council") {
      html = renderCouncil();
    } else if (state.route.indexOf("cert/") === 0) {
      html = renderCert();
    } else if (state.route === "backup") {
      html = renderBackup();
    } else {
      html = renderHome();
    }
    state.root.innerHTML = html;
    wireRoot();
  }

  /* ── Event wiring ────────────────────────────────────────────────────────── */

  function syncFormFromDom() {
    if (!state.root || !state.form) return;
    var q = function (id) { return state.root.querySelector("#" + id); };
    if (q("cmeTitle")) state.form.title = q("cmeTitle").value;
    if (q("cmeOrganiser")) state.form.organiser = q("cmeOrganiser").value;
    if (q("cmeDate")) state.form.date = q("cmeDate").value;
    if (q("cmeHours")) state.form.hours = q("cmeHours").value;
    if (q("cmeCategory")) state.form.category = q("cmeCategory").value;
    if (q("cmeCouncil")) state.form.accreditingCouncil = q("cmeCouncil").value;
    if (q("cmeNotes")) state.form.notes = q("cmeNotes").value;
  }

  function handleFormSubmit(ev) {
    ev.preventDefault();
    syncFormFromDom();
    var m = M();
    var st = ST();
    if (!m || !st) return;

    var candidate = {
      id: state.form.id || undefined,
      title: state.form.title,
      organiser: state.form.organiser,
      date: state.form.date,
      hours: state.form.hours,
      category: state.form.category,
      accreditingCouncil: state.form.accreditingCouncil,
      notes: state.form.notes,
      attachment: state.removeAttachment ? null : state.form.attachment,
      sourceRef: state.form.sourceRef
    };

    var v = m.validateEntry(candidate);
    if (!v.ok) {
      state.formErrors = v.fieldErrors || {};
      state.formNotice = v.errors[0] || "Check the highlighted fields.";
      haptic("error");
      paint();
      return;
    }

    var prevAttId = (state.form.attachment && state.form.attachment.id) || "";
    var attPromise = Promise.resolve(state.removeAttachment ? null : state.form.attachment);

    if (state.pendingFile) {
      attPromise = st.saveAttachment(state.pendingFile).then(function (ar) {
        if (!ar || !ar.ok) {
          throw new Error(ar && ar.reason ? ar.reason : "attachment-failed");
        }
        if (prevAttId && prevAttId !== ar.meta.id) {
          st.deleteAttachment(prevAttId);
        }
        return ar.meta;
      });
    } else if (state.removeAttachment && prevAttId) {
      st.deleteAttachment(prevAttId);
    }

    attPromise.then(function (attMeta) {
      candidate.attachment = attMeta;
      return st.saveEntry(candidate);
    }).then(function (res) {
      if (!res || !res.ok) {
        state.formErrors = (res && res.fieldErrors) || {};
        state.formNotice = (res && res.reason === "no-crypto")
          ? "Device encryption unavailable; cannot save."
          : ((res && res.errors && res.errors[0]) || "Could not save CME entry.");
        haptic("error");
        paint();
        return;
      }
      state.storeState = res.state;
      state.pendingFile = null;
      state.removeAttachment = false;
      state.route = "home";
      haptic("success");
      toast("CME activity saved");
      paint();
    }).catch(function (err) {
      var msg = (err && err.message === "too-large")
        ? "Certificate exceeds the 5 MB device limit."
        : (err && err.message === "unsupported-mime")
          ? "Use a JPEG/PNG photo or PDF file."
          : "Could not save certificate.";
      state.formNotice = msg;
      paint();
    });
  }

  function handleFileInput(file) {
    if (!file) return;
    var st = ST();
    var maxBytes = st ? st.MAX_CERT_BYTES : (5 * 1024 * 1024);
    if (file.size > maxBytes) {
      state.formNotice = "File is larger than 5 MB. Choose a smaller photo or PDF.";
      paint();
      return;
    }
    var mime = String(file.type || "").toLowerCase();
    if (mime !== "application/pdf" && mime.indexOf("image/") !== 0) {
      state.formNotice = "Only photo (JPEG/PNG) or PDF certificates are supported.";
      paint();
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      state.pendingFile = {
        name: file.name || "certificate",
        mime: mime,
        size: file.size,
        dataUrl: String(reader.result || "")
      };
      state.removeAttachment = false;
      state.formNotice = "";
      paint();
    };
    reader.onerror = function () {
      state.formNotice = "Could not read selected file.";
      paint();
    };
    reader.readAsDataURL(file);
  }

  function handleImportText(text, mode) {
    var st = ST();
    if (!st) return;
    var parsedJson = null;
    try { parsedJson = JSON.parse(text); } catch (e) {}
    if (parsedJson && parsedJson.app === "stewardmd-cme" && parsedJson.cipher) {
      state.pendingImportText = text;
      state.pendingImportEncrypted = true;
      state.backupNotice = "Encrypted backup detected. Enter its password to import.";
      state.backupNoticeOk = true;
      paint();
      return;
    }
    st.importBundle(text, { mode: mode }).then(function (res) {
      if (!res || !res.ok) {
        state.backupNotice = "Import failed: " + ((res && res.reason) || "invalid file");
        state.backupNoticeOk = false;
        paint();
        return;
      }
      state.storeState = res.state;
      state.pendingImportText = "";
      state.pendingImportEncrypted = false;
      state.backupNotice = "Imported " + res.stats.added + " new, " + res.stats.updated + " updated (" + res.stats.total + " total).";
      state.backupNoticeOk = true;
      haptic("success");
      paint();
    });
  }

  function wireRoot() {
    if (!state.root) return;
    state.root.querySelectorAll("[data-cme-act]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-cme-act");
        if (act === "close") {
          if (G.CME && G.CME.close) G.CME.close();
          return;
        }
        if (act === "back") {
          state.route = "home";
          paint();
          return;
        }
        if (act === "go-add") {
          openAddWithPrefill({});
          return;
        }
        if (act === "go-council") {
          openCouncilView();
          return;
        }
        if (act === "go-backup") {
          state.backupNotice = "";
          state.pendingImportEncrypted = false;
          state.route = "backup";
          paint();
          return;
        }
        if (act === "export-pdf") {
          exportSummaryPdf();
          return;
        }
        if (act === "remove-att") {
          syncFormFromDom();
          state.pendingFile = null;
          state.removeAttachment = true;
          paint();
          return;
        }
        if (act === "ask-delete") {
          syncFormFromDom();
          state.confirmDelete = true;
          paint();
          return;
        }
        if (act === "cancel-delete") {
          syncFormFromDom();
          state.confirmDelete = false;
          paint();
          return;
        }
        if (act === "confirm-delete") {
          var st = ST();
          if (st && state.form && state.form.id) {
            st.deleteEntry(state.form.id).then(function (res) {
              if (res && res.ok) {
                state.storeState = res.state;
                state.confirmDelete = false;
                state.route = "home";
                toast("CME entry deleted");
                paint();
              }
            });
          }
          return;
        }
        if (act === "save-council") {
          var stc = ST();
          var cd = state.councilDraft || {};
          if (!stc) return;
          stc.setProfile({
            stateCouncilId: cd.stateCouncilId || "nmc",
            renewalDate: cd.renewalDate || "",
            cycleStartDate: cd.cycleStartDate || ""
          }).then(function (res) {
            if (!res || !res.ok) {
              toast("Could not save council settings");
              return;
            }
            state.storeState = res.state;
            syncCouncilToAccountProfile(cd.stateCouncilId || "nmc");
            state.route = "home";
            haptic("success");
            toast("State council updated");
            paint();
          });
          return;
        }
        if (act === "export-json") {
          var incEl = state.root.querySelector("#cmeExpIncludeAtt");
          var inc = incEl ? !!incEl.checked : true;
          ST().exportBundle({ includeAttachments: inc }).then(function (ex) {
            if (!ex || !ex.ok) {
              state.backupNotice = "Could not export backup.";
              state.backupNoticeOk = false;
              paint();
              return;
            }
            var fn = "stewardmd-cme-backup-" + (M() ? M().todayIso() : "export") + ".json";
            triggerDownload(fn, ex.json, "application/json");
            state.backupNotice = "JSON backup exported (" + ex.payload.entries.length + " entries).";
            state.backupNoticeOk = true;
            paint();
          });
          return;
        }
        if (act === "export-enc") {
          var pwdEl = state.root.querySelector("#cmeBackupPwd");
          var pwd = pwdEl ? pwdEl.value : "";
          ST().exportEncryptedEnvelope(pwd).then(function (ex) {
            if (!ex || !ex.ok) {
              state.backupNotice = ex && ex.reason === "weak-password"
                ? "Enter a password of at least 8 characters."
                : "Could not create encrypted backup.";
              state.backupNoticeOk = false;
              paint();
              return;
            }
            var fn = "stewardmd-cme-backup-" + (M() ? M().todayIso() : "export") + ".smdcmebk";
            triggerDownload(fn, ex.envelope, "application/json");
            state.backupNotice = "Encrypted backup exported.";
            state.backupNoticeOk = true;
            paint();
          });
          return;
        }
        if (act === "run-enc-import") {
          var ipwdEl = state.root.querySelector("#cmeImportPwd");
          var modeEl = state.root.querySelector("#cmeImportMode");
          var ipwd = ipwdEl ? ipwdEl.value : "";
          var mode = modeEl ? modeEl.value : "merge";
          ST().importEncryptedEnvelope(state.pendingImportText, ipwd, { mode: mode }).then(function (res) {
            if (!res || !res.ok) {
              state.backupNotice = "Decryption failed. Check your password.";
              state.backupNoticeOk = false;
              paint();
              return;
            }
            state.storeState = res.state;
            state.pendingImportText = "";
            state.pendingImportEncrypted = false;
            state.backupNotice = "Imported " + res.stats.added + " new, " + res.stats.updated + " updated (" + res.stats.total + " total).";
            state.backupNoticeOk = true;
            haptic("success");
            paint();
          });
        }
      });
    });

    state.root.querySelectorAll("[data-cme-cycle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.selectedCycleOffset = parseInt(btn.getAttribute("data-cme-cycle"), 10) || 0;
        paint();
      });
    });

    state.root.querySelectorAll("[data-cme-edit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openEditEntry(btn.getAttribute("data-cme-edit"));
      });
    });

    state.root.querySelectorAll("[data-cme-cert]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openCertView(btn.getAttribute("data-cme-cert"));
      });
    });

    state.root.querySelectorAll("[data-cme-quick]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = parseInt(btn.getAttribute("data-cme-quick"), 10);
        var qa = state.recentActivities[idx];
        if (qa) openAddWithPrefill(qa);
      });
    });

    function bindCouncilPicks(scope) {
      scope.querySelectorAll("[data-cme-pick-council]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!state.councilDraft) state.councilDraft = {};
          state.councilDraft.stateCouncilId = btn.getAttribute("data-cme-pick-council");
          paint();
        });
      });
    }
    bindCouncilPicks(state.root);

    var formEl = state.root.querySelector("#cmeEntryForm");
    if (formEl) formEl.addEventListener("submit", handleFormSubmit);

    var fileEl = state.root.querySelector("#cmeFile");
    if (fileEl) {
      fileEl.addEventListener("change", function () {
        syncFormFromDom();
        if (fileEl.files && fileEl.files[0]) handleFileInput(fileEl.files[0]);
      });
    }

    var renEl = state.root.querySelector("#cmeRenewalDate");
    var cyStartEl = state.root.querySelector("#cmeCycleStartDate");
    if (renEl) {
      renEl.addEventListener("change", function () {
        if (!state.councilDraft) state.councilDraft = {};
        state.councilDraft.renewalDate = renEl.value || "";
        paint();
      });
    }
    if (cyStartEl) {
      cyStartEl.addEventListener("change", function () {
        if (!state.councilDraft) state.councilDraft = {};
        state.councilDraft.cycleStartDate = cyStartEl.value || "";
        paint();
      });
    }

    var searchEl = state.root.querySelector("#cmeCouncilSearch");
    if (searchEl) {
      searchEl.addEventListener("input", function () {
        state.councilQuery = searchEl.value;
        var listBox = state.root.querySelector("#cmeCouncilList");
        var countEl = state.root.querySelector("#cmeCouncilCount");
        var m = C();
        if (listBox && m && typeof m.filterCouncils === "function") {
          var councils = m.filterCouncils(state.councilQuery);
          var selId = state.councilDraft ? state.councilDraft.stateCouncilId : "";
          var out = "";
          for (var j = 0; j < councils.length; j++) {
            var c = councils[j];
            var isOn = selId && c.id === selId;
            var revNote = m.isUnreviewed(c) ? " · Requirement to be confirmed" : "";
            out += '<button type="button" class="cme-council-item' + (isOn ? " on" : "") + '" data-cme-pick-council="' + esc(c.id) + '">' +
              '<span class="cme-council-item-t">' + esc(c.name) + "</span>" +
              '<span class="cme-council-item-s">' + esc(c.hoursRequired) + " " + esc(c.unit || "credit hours") + " / " + esc(c.cycleYears) + " yrs" + esc(revNote) + "</span>" +
            "</button>";
          }
          listBox.innerHTML = out || '<div class="cme-card">No matching council found.</div>';
          if (countEl) countEl.textContent = councils.length + " listed";
          bindCouncilPicks(listBox);
          return;
        }
        var pos = searchEl.selectionStart;
        paint();
        var next = state.root.querySelector("#cmeCouncilSearch");
        if (next) {
          next.focus();
          try { if (pos != null) next.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }

    var impFile = state.root.querySelector("#cmeImportFile");
    if (impFile) {
      impFile.addEventListener("change", function () {
        var f = impFile.files && impFile.files[0];
        if (!f) return;
        var modeEl = state.root.querySelector("#cmeImportMode");
        var mode = modeEl ? modeEl.value : "merge";
        var reader = new FileReader();
        reader.onload = function () { handleImportText(String(reader.result || ""), mode); };
        reader.readAsText(f);
      });
    }
  }

  function mount(rootEl, opts) {
    if (!FL() || !FL().bool("smd_cme")) return;
    state.root = rootEl;
    opts = opts || {};
    var route = typeof opts === "string" ? opts : (opts.route || "home");
    var prefill = (typeof opts === "object" && opts.prefill) ? opts.prefill : null;

    loadAll(!state.loaded).then(function () {
      if (route === "add") {
        openAddWithPrefill(prefill || {});
      } else if (route === "council") {
        openCouncilView();
      } else if (route === "backup") {
        state.route = "backup";
        paint();
      } else {
        state.route = "home";
        paint();
      }
    });
    paint();
  }

  function onClose() {
    state.route = "home";
    state.confirmDelete = false;
    state.pendingFile = null;
    state.removeAttachment = false;
  }

  var API = {
    mount: mount,
    onClose: onClose,
    recordRecentActivity: recordRecentActivity,
    _state: state
  };

  if (typeof window !== "undefined") window.SMD_CME_SCREENS = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})();
