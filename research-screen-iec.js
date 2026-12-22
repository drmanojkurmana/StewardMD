/* StewardMD - ResearchMD ethics committee (IEC) screen, all study types.
 * ES5 IIFE. Registers SMD.screens.iec and replaces the item 0 stub with the
 * real window.RMDIec.status(projectId). Plan item 7.
 * Record: RMDStore kind iec, id "iec", value { status, reference, date, packet }.
 * Case report variant never blocks. Study variant shows the ICMR 2017 line and
 * a calm banner until the committee approves or grants a waiver.
 * No em or en dashes.
 */
(function (G) {
  "use strict";
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};
  var KEY = "iec";
  var STATUSES = ["none", "submitted", "approved", "waiver"];
  var STATUS_LABELS = {
    none: "Not submitted",
    submitted: "Submitted",
    approved: "Approved",
    waiver: "Waiver granted"
  };
  var PACKET_ITEMS = [
    { key: "protocol", label: "Protocol (the study plan)" },
    { key: "pisEn", label: "Participant information sheet and consent (English)" },
    { key: "pisLocal", label: "Participant information sheet and consent (local language)" },
    { key: "crf", label: "Case record form (the data collection sheet)" },
    { key: "cv", label: "Investigator CV" }
  ];

  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function labelFor(name) {
    var C = G.SMD_RESEARCH_CONTRACTS;
    if (C && C.STEP_LABELS && C.STEP_LABELS[name]) return C.STEP_LABELS[name];
    return name;
  }

  function emptyRecord() {
    return {
      status: "none", reference: "", date: "",
      packet: { protocol: false, pisEn: false, pisLocal: false, crf: false, cv: false }
    };
  }

  function normRecord(v) {
    var rec = emptyRecord(), i, item;
    if (!v || typeof v !== "object") return rec;
    if (STATUSES.indexOf(v.status) >= 0) rec.status = v.status;
    if (typeof v.reference === "string") rec.reference = v.reference;
    if (typeof v.date === "string") rec.date = v.date;
    if (v.packet && typeof v.packet === "object") {
      for (i = 0; i < PACKET_ITEMS.length; i++) {
        item = PACKET_ITEMS[i];
        rec.packet[item.key] = !!v.packet[item.key];
      }
    }
    return rec;
  }

  /* Real status reader. Same shape as the item 0 stub: Promise of
   * "none" | "submitted" | "approved" | "waiver". Never rejects. */
  function iecStatus(projectId) {
    var store = G.RMDStore;
    if (!store || !store.get || !projectId) return Promise.resolve("none");
    return store.get(projectId, "iec", "iec").then(function (v) {
      var rec = normRecord(v);
      var refVal = String(rec.reference || "").trim();
      if (rec.status === "approved" && (!refVal || checkJunkIecRef(refVal))) return "none";
      if (rec.status === "waiver" && refVal && checkJunkIecRef(refVal)) return "none";
      return rec.status;
    }).catch(function () { return "none"; });
  }

  var st = null;

  function freshState(pid, altPid, mode) {
    return { pid: pid, altPid: altPid || null, mode: mode, container: null, rec: emptyRecord(), loading: true, error: null, saved: false };
  }

  /* Journeys normalise the study type: casefile means a case study; with a
   * master chart it is a series (study rules), otherwise a single case report. */
  function modeFor(proj) {
    var journey = SMD.journeyFor ? SMD.journeyFor(proj) : [];
    for (var i = 0; i < journey.length; i++) {
      if (journey[i] === "casefile") return journey.indexOf("masterchart") >= 0 ? "series" : "report";
    }
    return "study";
  }

  function injectCss() {
    var D = G.document;
    if (!D || D.getElementById("rmdIecCss")) return;
    var s = D.createElement("style");
    s.id = "rmdIecCss";
    s.textContent = [
      "#researchMD .rmd-iec-screen { --rmd-sp-1: 6px; --rmd-sp-2: 10px; --rmd-sp-3: 14px; display: flex; flex-direction: column; gap: var(--rmd-sp-2); }",
      "#researchMD .rmd-iec-screen .rmd-step-slim { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 12px; margin: 0; border-radius: 12px; background: var(--rmd-acc-soft, #e4e9f8); border: 1px solid rgba(27, 65, 191, 0.18); font: 500 13px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-iec-screen .rmd-step-slim .rmd-next-line { margin: 0; font: 500 12px/1.3 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-iec-screen .rmd-card { padding: 12px 14px; margin: 0; border-radius: 14px; }",
      "#researchMD .rmd-iec-screen .rmd-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 8px; }",
      "#researchMD .rmd-iec-screen .rmd-card-head h3 { margin: 0; font: 700 15px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-iec-screen .rmd-compact-banner { margin: 0 0 10px; padding: 9px 12px; border-radius: 10px; font: 500 13px/1.35 var(--rmd-f); }",
      "#researchMD .rmd-iec-screen .rmd-how { margin-top: 6px; font: 400 12.5px/1.4 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-iec-screen .rmd-how summary { cursor: pointer; min-height: 44px; font-weight: 600; color: var(--rmd-acc); list-style: none; display: inline-flex; align-items: center; gap: 4px; }",
      "#researchMD .rmd-iec-screen .rmd-how summary::-webkit-details-marker { display: none; }",
      "#researchMD .rmd-iec-screen .rmd-how p { margin: 5px 0 0; color: var(--rmd-mut); }",
      "#researchMD .rmd-iec-screen .rmd-form { display: flex; flex-direction: column; gap: 10px; margin: 0; }",
      "#researchMD .rmd-iec-screen .rmd-field { margin: 0; }",
      "#researchMD .rmd-iec-screen .rmd-field label { display: block; margin: 0 0 4px; font: 600 12.5px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-iec-row2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: end; }",
      "#researchMD #rmdIecRefAlert:empty { display: none; }",
      "@media (max-width: 359px) { #researchMD .rmd-iec-row2 { grid-template-columns: 1fr; } }",
      "#researchMD .rmd-iec-packet { list-style: none; margin: 6px 0 0; padding: 0; }",
      "#researchMD .rmd-iec-packet li { display: flex; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid var(--rmd-line); min-height: 44px; }",
      "#researchMD .rmd-iec-packet li:first-child { border-top: 0; padding-top: 2px; }",
      "#researchMD .rmd-iec-packet input[type=checkbox] { width: 20px; height: 20px; margin: 0; flex: 0 0 auto; accent-color: var(--rmd-acc); }",
      "#researchMD .rmd-iec-packet label { font: 400 13.5px/1.35 var(--rmd-f); color: var(--rmd-ink); flex: 1 1 auto; }",
      "#researchMD .rmd-iec-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-iec-savestatus { font: 500 12.5px var(--rmd-f); color: var(--rmd-mut); margin: 0; }",
      /* Shared base only forces 44px targets at iPad width and skips date inputs; scope phone fixes here. */
      "#researchMD .rmd-iec-screen .rmd-btn, #researchMD .rmd-iec-screen label.rmd-btn { min-height: 44px; border-radius: 999px; }",
      "#researchMD .rmd-iec-screen input[type=text], #researchMD .rmd-iec-screen input[type=date], #researchMD .rmd-iec-screen select { min-height: 44px; width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; border-radius: 10px; }",
      "#researchMD .rmd-iec-screen input[type=date] { display: block; max-width: 100%; min-width: 0; -webkit-appearance: none; appearance: none; border: 1px solid var(--rmd-line); padding: 9px 10px; font: 400 14px var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-panel); }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function stepBannerHtml() {
    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    var journey = SMD.journeyFor ? SMD.journeyFor(proj) : [];
    var idx = -1, i;
    for (i = 0; i < journey.length; i++) if (journey[i] === KEY) idx = i;
    var nextName = (idx >= 0 && idx + 1 < journey.length) ? journey[idx + 1] : "";
    var stepNo = idx >= 0 ? idx + 1 : 1;
    var stepCount = journey.length || 1;
    var nextLabel = nextName ? labelFor(nextName) : "continue when this step is ready";
    var h = '<div class="rmd-step-banner rmd-step-slim" role="status">';
    h += '<span class="rmd-step-text"><strong>Step ' + stepNo + ' of ' + stepCount + '</strong> &middot; ' + esc(labelFor(KEY)) + '</span>';
    h += '<span class="rmd-next-line">Next: ' + esc(nextLabel) + '</span>';
    h += '</div>';
    return h;
  }

  function cleared() { return st.rec.status === "approved" || st.rec.status === "waiver"; }

  var JUNK_IEC_RE = /^(?:(?:test|demo|sample|example|placeholder|none|nil|na|n\/a|tbd|pending|unknown|later|temp|dummy|fake|todo|asdf|qwerty|xxx+|0+|12345|123456|abcde)(?:[\s_\/-].*)?|(?:xyz|abc)[\s_-]*\d*)$/i;
  function checkJunkIecRef(val) {
    var s = String(val || "").trim();
    if (!s) return false;
    return /(.)\1{4,}/.test(s) || /^(.)\1{2,}$/i.test(s) || JUNK_IEC_RE.test(s) || /[\/_\s-]0{3,}$/.test(s) || s.length < 4;
  }
  SMD.isJunkIecRef = checkJunkIecRef;

  function ethicsAlertsHtml(rec) {
    var mode = st ? st.mode : "study";
    var refVal = String((rec && rec.reference) || "").trim();
    var isJunkRef = checkJunkIecRef(refVal);
    if (rec && rec.status === "none" && refVal) {
      return '<div class="rmd-banner rmd-banner-warn" role="status" data-rmd-iec-mismatch="1"><span><strong>Status mismatch:</strong> Clear the reference or change Status to Approved / Waiver granted.</span></div>';
    }
    if (isJunkRef) {
      return '<div class="rmd-banner rmd-banner-warn" role="status" data-rmd-iec-junk="1"><span><strong>Check reference ("' + esc(refVal) + '"):</strong> Enter your real IEC letter number (e.g. IEC/INST/2026/014) or leave blank.</span></div>';
    }
    if (mode !== "report" && !(rec && (rec.status === "approved" || rec.status === "waiver"))) {
      return '<div class="rmd-banner rmd-banner-warn" role="status"><span><strong>Approval needed:</strong> Prepare forms now; upload patient data only after IEC approval or waiver.</span></div>';
    }
    return "";
  }

  function singleBannerHtml() {
    var howBody = st.mode === "report"
      ? "Ask your ethics committee or HOD whether they need to review this case report; many institutions issue a permission or waiver letter. Patient consent is still needed."
      : "Under ICMR 2017 guidelines, only the ethics committee can decide that a study is exempt; you cannot decide it yourself. Keep the signed approval or waiver letter for submission.";
    var howHtml = '<details class="rmd-how"><summary>How?</summary><p>' + esc(howBody) + '</p></details>';
    if (st.error) {
      return SMD.p2 ? SMD.p2.errHtml(st.error, "iec-retry") : '<div class="rmd-banner rmd-banner-error rmd-compact-banner" role="alert">' + esc(st.error.message) + '</div>';
    }
    var hasRef = !!(st.rec.reference && st.rec.reference.replace(/^\s+|\s+$/g, ""));
    var hasDate = !!(st.rec.date && st.rec.date.replace(/^\s+|\s+$/g, ""));
    /* A status mismatch replaces the banner. A junk reference is flagged once,
     * beside the field (#rmdIecRefAlert). */
    var alert = ethicsAlertsHtml(st.rec);
    if (alert && alert.indexOf("data-rmd-iec-mismatch") >= 0) return alert;
    if (st.mode !== "report" && !cleared()) {
      return '<div class="rmd-banner rmd-banner-warn rmd-compact-banner" role="status">Not approved yet. Prepare your packet now, and enter patient data only after ethics approval or a waiver.' + howHtml + '</div>';
    }
    var isJunkRef = checkJunkIecRef(String(st.rec.reference || "").trim());
    if (cleared() && !isJunkRef && hasRef && hasDate) {
      return '<div class="rmd-banner rmd-banner-info rmd-compact-banner" role="status">Ethics clearance recorded. Keep the signed letter; journals ask for this reference number at submission.' + howHtml + '</div>';
    }
    if (cleared()) {
      return '<div class="rmd-banner rmd-banner-warn rmd-compact-banner" role="status">Enter the committee\'s approval or waiver letter reference number and date below. Journals require both at submission.' + howHtml + '</div>';
    }
    return '<div class="rmd-banner rmd-banner-info rmd-compact-banner" role="note">Case report: confirm with your ethics committee or HOD if a permission or waiver letter is needed.' + howHtml + '</div>';
  }

  function draw() {
    if (!st || !st.container) return;
    var h = [], i, item, checked, ready = 0;
    h.push('<div class="rmd-p2-screen rmd-' + KEY + '-screen">');
    h.push(stepBannerHtml());
    if (st.loading) {
      h.push('<div class="rmd-card">' + (SMD.p2 ? SMD.p2.loadingHtml("Opening the ethics step") : "Loading") + '</div>');
      h.push('</div>');
      st.container.innerHTML = h.join("");
      return;
    }
    h.push('<div class="rmd-card">');
    var proj0 = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    if (proj0 && proj0.tutorial && st.rec.status === "none" && String(st.rec.reference || "").trim() === "IEC/RMD/2026/041") {
      st.rec.reference = "";
    }
    var refVal = String(st.rec.reference || "").trim();
    var isJunkRef = checkJunkIecRef(refVal);
    h.push('<div class="rmd-card-head"><h3>Ethics committee</h3></div>');
    h.push('<div id="rmdIecLiveAlerts">' + singleBannerHtml() + '</div>');
    h.push('<div class="rmd-form">');
    var sel = '<select id="rmdIecStatus" data-rmd-iec-field="status">';
    for (i = 0; i < STATUSES.length; i++) {
      sel += '<option value="' + STATUSES[i] + '"' + (st.rec.status === STATUSES[i] ? " selected" : "") + '>' + esc(STATUS_LABELS[STATUSES[i]]) + '</option>';
    }
    sel += '</select>';
    h.push('<div class="rmd-field"><label for="rmdIecStatus">Status</label>' + sel + '</div>');
    h.push('<div class="rmd-iec-row2">');
    h.push('<div class="rmd-field"><label for="rmdIecRef">Approval or permission reference</label>');
    h.push('<input type="text" id="rmdIecRef" data-rmd-iec-field="reference" value="' + esc(st.rec.reference) + '" autocomplete="off" placeholder="Letter number from the committee">' +
      '<div id="rmdIecRefAlert">' + (isJunkRef ? '<p class="rmd-banner rmd-banner-warn" role="status" data-rmd-iec-junk="1" style="margin:6px 0 0"><strong>Check this reference:</strong> Looks like a placeholder. Enter the real committee letter number (e.g. IEC/INST/2026/014) or leave blank.</p>' : "") + '</div></div>');
    h.push('<div class="rmd-field"><label for="rmdIecDate">Date on the letter</label>');
    h.push('<input type="date" id="rmdIecDate" data-rmd-iec-field="date" value="' + esc(st.rec.date) + '"></div>');
    h.push('</div>');
    h.push('</div>');
    h.push('</div>');

    h.push('<div class="rmd-card">');
    h.push('<div class="rmd-card-head"><h3>Packet checklist</h3><span class="rmd-badge rmd-badge-soft">' + (function () { var c = 0; for (var k = 0; k < PACKET_ITEMS.length; k++) if (st.rec.packet[PACKET_ITEMS[k].key]) c++; return c + '/' + PACKET_ITEMS.length; })() + '</span></div>');
    h.push('<p class="rmd-muted" style="margin:0;">' + (st.mode === "report" ? "If your committee asks for a packet, these are the usual documents." : "Tick each document as it is ready. The committee usually asks for all of these.") + '</p>');
    h.push('<ul class="rmd-iec-packet">');
    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    var journey = SMD.journeyFor ? SMD.journeyFor(proj) : [];
    for (i = 0; i < PACKET_ITEMS.length; i++) {
      item = PACKET_ITEMS[i];
      checked = st.rec.packet[item.key];
      if (checked) ready++;
      var jumpScreen = "";
      var jumpLabel = "";
      if (item.key === "protocol" && journey.indexOf("protocol") >= 0) { jumpScreen = "protocol"; jumpLabel = "Open Protocol"; }
      else if ((item.key === "pisEn" || item.key === "pisLocal") && journey.indexOf("pubconsent") >= 0) { jumpScreen = "pubconsent"; jumpLabel = "Open Consent"; }
      h.push('<li><input type="checkbox" id="rmdIecPk' + i + '" data-rmd-iec-packet="' + item.key + '"' + (checked ? " checked" : "") + '><label for="rmdIecPk' + i + '">' + esc(item.label) + '</label>' + (jumpScreen ? ' <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-iec-jump="' + jumpScreen + '" style="margin-left:auto;flex-shrink:0;">' + jumpLabel + '</button>' : "") + '</li>');
    }
    h.push('</ul>');
    h.push('<div class="rmd-iec-foot"><span class="rmd-muted" role="status" style="margin:0;">' + ready + ' of ' + PACKET_ITEMS.length + ' ready</span><span class="rmd-iec-savestatus" id="rmdIecSaveStatus" role="status" aria-live="polite">' + (st.saved ? "Saved on this phone." : "") + '</span></div>');
    h.push('</div>');
    h.push('</div>');
    st.container.innerHTML = h.join("");
    bind();
  }

  function save() {
    var store = G.RMDStore;
    if (!store || !st) return Promise.resolve();
    var snapshot = normRecord(st.rec);
    return store.put(st.pid, "iec", "iec", snapshot).then(function (res) {
      if (res && res.ok === false) {
        st.error = { message: (res.warnings && res.warnings[0]) || "Could not save the ethics step on this phone." };
        draw();
        return;
      }
      if (st.altPid) {
        store.put(st.altPid, "iec", "iec", snapshot).catch(function () {});
      }
      st.saved = true;
      var el = st.container && st.container.querySelector("#rmdIecSaveStatus");
      if (el) el.textContent = "Saved on this phone.";
    }).catch(function () {
      st.error = { message: "Could not save the ethics step on this phone. Try again." };
      draw();
    });
  }

  function bind() {
    var c = st.container, i, els;
    els = c.querySelectorAll("[data-rmd-iec-field]");
    for (i = 0; i < els.length; i++) {
      els[i].onchange = function () {
        var field = this.getAttribute("data-rmd-iec-field");
        st.rec[field] = this.value;
        st.saved = false;
        /* Redraw on status only: a redraw while the reference field is losing
         * focus removes it mid-event and throws. */
        if (field === "status") {
          save();
          draw();
        } else {
          save();
          var alertsEl = c.querySelector("#rmdIecLiveAlerts");
          if (alertsEl) alertsEl.innerHTML = singleBannerHtml();
        }
      };
      if (els[i].getAttribute("data-rmd-iec-field") === "reference") {
        els[i].oninput = function () {
          st.rec.reference = this.value;
          st.saved = false;
          var alertsEl = c.querySelector("#rmdIecLiveAlerts");
          if (alertsEl) alertsEl.innerHTML = singleBannerHtml();
          var junkNow = checkJunkIecRef(String(st.rec.reference || "").trim());
          var refAlertEl = c.querySelector("#rmdIecRefAlert");
          if (refAlertEl) {
            refAlertEl.innerHTML = junkNow ? '<p class="rmd-banner rmd-banner-warn" role="status" data-rmd-iec-junk="1" style="margin:6px 0 0"><strong>Check this reference:</strong> Looks like a placeholder. Enter the real committee letter number (e.g. IEC/INST/2026/014) or leave blank.</p>' : "";
          }
          save();
        };
      }
    }
    els = c.querySelectorAll("[data-rmd-iec-packet]");
    for (i = 0; i < els.length; i++) {
      els[i].onchange = function () {
        st.rec.packet[this.getAttribute("data-rmd-iec-packet")] = this.checked;
        st.saved = false;
        save();
        draw();
      };
    }
    c.onclick = function (ev) {
      var el = ev.target, attr, jump;
      while (el && el !== c) {
        if (el.getAttribute) {
          jump = el.getAttribute("data-rmd-iec-jump");
          if (jump && SMD.navigate) {
            SMD.navigate(jump);
            return;
          }
          attr = el.getAttribute("data-rmd");
          if (attr === "iec-retry") {
            st.error = null;
            load();
            return;
          }
        }
        el = el.parentNode;
      }
    };
  }

  function load() {
    var store = G.RMDStore;
    if (!store || !store.get) {
      st.loading = false;
      st.error = { message: "Research storage is not available on this device yet." };
      draw();
      return;
    }
    st.loading = true;
    draw();
    store.get(st.pid, "iec", "iec").then(function (v) {
      if (!v && st.altPid) {
        return store.get(st.altPid, "iec", "iec");
      }
      return v;
    }).then(function (v) {
      st.rec = normRecord(v);
      st.loading = false;
      st.saved = !!v;
      draw();
    }).catch(function () {
      st.loading = false;
      st.error = { message: "Could not open the ethics step on this phone. Try again." };
      draw();
    });
  }

  function render(container, params) {
    if (!container) return;
    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    var pid = (params && params.projectId) || (proj && (proj.serverId || proj.id)) || "local";
    var altPid = (proj && proj.serverId && proj.id && proj.id !== proj.serverId) ? (pid === proj.serverId ? proj.id : proj.serverId) : null;
    st = freshState(pid, altPid, modeFor(proj));
    st.container = container;
    injectCss();
    load();
  }

  G.RMDIec = { status: iecStatus };
  SMD.screens[KEY] = { render: render };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { render: render, status: iecStatus, emptyRecord: emptyRecord, normRecord: normRecord, STATUSES: STATUSES };
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
