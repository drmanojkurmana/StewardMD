/* opd-emr.js — OPD patient workspace (window.OPDEMR). Phase 1 profile (READ ONLY) + Phases 2-4 write-back:
 * order investigations, prescribe medications, fill the assessment form — all from StewardMD's own UI,
 * writing back to GHIS (docs/queue/emr-opd-integration-plan.md). Buildless ES5 IIFE.
 * Two flags: smd_opd_emr (opens the overlay at all) + smd_opd_emr_write (shows the SUBMIT buttons). Writes are
 * ALSO gated server-side (QUEUE_EMR_WRITE=1) AND behind an explicit confirm() — no write fires without all three.
 * Full-screen overlay (#smdOpdEmr) with tabs: Profile · Investigations · Medications · Assessment.
 * _render(state) is PURE (state -> HTML) so the demo/tests reuse it verbatim. Material Symbols icons (no emoji). */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : globalThis;

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  // Privacy mode (privacy-mode.js): wrap a patient identifier so it can be masked on screen. Without
  // SMD_PRIVACY_MODE (node tests, harness pages) this is plain esc(), so the markup is unchanged.
  function phi(kind, v, html) { var P = G.SMD_PRIVACY_MODE; return P ? P.wrap(kind, v, html) : (html == null ? esc(v) : html); }
  function ms(name, fill) { return '<span class="material-symbols-outlined' + (fill ? " fill" : "") + '">' + name + "</span>"; }
  function initials(n) { n = String(n || "").trim(); if (!n) return "PT"; var p = n.split(/\s+/); return ((p[0][0] || "") + (p[1] ? p[1][0] : (p[0][1] || ""))).toUpperCase(); }

  // ---- PURE render: state -> HTML (the demo/tests use this verbatim) -----------------------
  function header() {
    return '<header class="oe-top">' +
      '<button class="oe-back" data-oe-act="close" title="Back to queue" aria-label="Back to queue">' + ms("arrow_back") + "</button>" +
      '<div class="oe-brand"><span class="oe-logo-mark" aria-hidden="true"></span>' +
      '<span class="oe-wordmark">Steward<span>MD</span></span></div>' +
      '<button class="oe-close" data-oe-act="close" title="Close" aria-label="Close">' + ms("close") + "</button></header>";
  }
  function tabsNav(active) {
    // Consult order (owner, 2026-09-26): see the patient, assess, add the specialty detail, THEN
    // order tests, prescribe and immunise, write the note and open a protocol. Investigations used to
    // sit before Assessment, which is the reverse of how a consultation actually runs.
    var defs = [["profile", "Profile", "person"], ["assess", "Assessment", "clinical_notes"]];
    if (kitsOn()) defs.push(["kit", "Specialty", "stethoscope"]);
    defs.push(["inv", "Investigations", "science"], ["meds", "Medications", "pill"]);
    if (immunFlagOn()) defs.push(["immun", "Immunisation", "vaccines"]);
    defs.push(["note", "Note", "edit_note"], ["protocol", "Protocol", "account_tree"], ["onco", "ONCQIS", "vaccines"]);
    return '<nav class="oe-tabs">' + defs.map(function (t) {
      return '<button class="oe-tab' + (t[0] === active ? " on" : "") + '" data-oe-act="tab:' + t[0] + '">' + ms(t[2]) + "<span>" + t[1] + "</span></button>";
    }).join("") + "</nav>";
  }
  // Item 18 — persistent recording indicator. The breathing orb in consultBar() only exists on the
  // Assessment tab, so switching to Investigations/Medications/etc. mid-consult hid every sign that
  // MaiK Scribe was still listening (recording continues in the background regardless of the active
  // tab). This banner sits between the header and the tab bar - visible on EVERY tab - whenever
  // capture is live and not paused, with its own elapsed timer (tickElapsed keeps #oeRecTimer in
  // sync the same way it already does #oeElapsed).
  // Kill switch (item 18): DEFAULT ON; localStorage.setItem("smd_scribe_banner","off") removes the
  // banner entirely, restoring the pre-item-18 screen (the Assessment-tab orb as the only indicator).
  // Checked AFTER the capture-state guard so an idle repaint never touches localStorage.
  function scribeBannerOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_banner") === "off") return false; } catch (e) {} return true; }
  function recordingBanner(st) {
    if (!st.voiceOn || st.voicePaused) return "";
    if (!scribeBannerOn()) return "";
    return '<div class="oe-rec-banner" role="status" aria-live="polite">' +
      '<span class="oe-rec-dot" aria-hidden="true"></span>' +
      '<span class="oe-rec-txt">Recording this consultation</span>' +
      '<span class="oe-rec-timer" id="oeRecTimer">' + esc(fmtElapsed((st._now || now()) - (st.voiceStartedAt || now()))) + "</span>" +
      '<button class="oe-rec-stop" data-oe-act="voice-stop" aria-label="Stop recording">' + ms("stop") + "Stop</button></div>";
  }
  function patientHead(p, phone) {
    var line = '<span>' + ms("badge") + ' MR# <b class="mono">' + phi("id", p.displayId || p.mrn, esc(p.displayId || p.mrn || "-")) + "</b></span>";
    // Universal Patient Identity: the canonical StewardID rides next to the MRN (hidden when it
    // is the MRN itself, so pre-identity records render exactly as before).
    if (p.stewardId && p.stewardId !== p.mrn) line += '<span>StewardID <b class="mono">' + phi("id", p.stewardId) + "</b></span>";
    if (p.isFollowUp) line += '<span class="oe-tag">Follow-up</span>';
    if (phone) line += '<span>' + ms("call") + ' <span class="mono">' + phi("phone", phone) + "</span></span>";
    return '<section class="oe-phead"><div class="oe-avatar">' + esc(initials(p.name)) + "</div>" +
      '<div class="oe-pmeta"><h2>' + phi("name", p.name, esc(p.name || "Patient")) + "</h2><div class=\"oe-prow\">" + line + "</div></div></section>";
  }
  function labRow(o) {
    var meta = [o.department, o.orderDate].filter(Boolean).map(esc).join(" · ");
    var status = o.status ? '<span class="oe-tag">' + esc(o.status) + "</span>" : "";
    return '<button class="oe-row" data-oe-act="lab:' + esc(o.renderId || "") + ":" + esc(o.episodeId || "") + '">' +
      '<span class="oe-row-ic">' + ms("science") + "</span>" +
      '<span class="oe-row-b"><span class="oe-row-t">' + esc(o.serviceName || "Lab test") + "</span>" +
      (meta ? '<span class="oe-row-m">' + meta + "</span>" : "") + "</span>" + status + ms("chevron_right") + "</button>";
  }
  // #156 — Lab-trend sparklines (flag smd_lab_sparklines, default OFF; ?labspark=1). PURE helpers below are
  // unit-tested; the multi-report fetch that feeds them (openLabTrend) needs on-device GHIS validation, so
  // the whole affordance stays OFF until the owner confirms the live parse. Neutral accent only (a rising
  // value is not inherently good or bad), so the sparkline never implies a clinical judgement.
  function labSparkOn() {
    try { if (G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_lab_sparklines")) return true; } catch (e) {}
    try { return /[?&]labspark=1/.test((G.location && G.location.search) || ""); } catch (e) { return false; }
  }
  // Numeric series for one analyte across fetched reports [{reported|orderDate, tests:[{test,result}]}].
  // -> [{t,v}] oldest-first; ignores narrative/non-numeric results. Pure.
  function labSeries(reports, testName) {
    var key = String(testName || "").trim().toLowerCase(), out = [];
    (reports || []).forEach(function (rp) {
      if (!rp) return;
      var t = Date.parse(rp.reported || rp.orderDate || "") || 0;
      (rp.tests || []).forEach(function (x) {
        if (!x || String(x.test || "").trim().toLowerCase() !== key) return;
        var v = parseFloat(x.result); if (!isNaN(v)) out.push({ t: t, v: v });
      });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  // Tiny inline trend SVG from a numeric array. <2 finite points -> "" (nothing to trend). Pure.
  function sparkline(nums, opts) {
    opts = opts || {}; var w = opts.w || 92, hgt = opts.h || 22, pad = 3;
    var xs = (nums || []).filter(function (n) { return typeof n === "number" && isFinite(n); });
    if (xs.length < 2) return "";
    var min = Math.min.apply(null, xs), max = Math.max.apply(null, xs), span = (max - min) || 1;
    var stepX = (w - 2 * pad) / (xs.length - 1);
    var pts = xs.map(function (v, i) {
      var x = pad + i * stepX, y = pad + (hgt - 2 * pad) * (1 - (v - min) / span);
      return (Math.round(x * 10) / 10) + "," + (Math.round(y * 10) / 10);
    });
    var lastXY = pts[pts.length - 1].split(",");
    return '<svg class="oe-spark" width="' + w + '" height="' + hgt + '" viewBox="0 0 ' + w + " " + hgt + '" preserveAspectRatio="none" aria-hidden="true" style="vertical-align:middle">' +
      '<polyline points="' + pts.join(" ") + '" fill="none" stroke="var(--primary,#0e6e63)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + lastXY[0] + '" cy="' + lastXY[1] + '" r="2" fill="var(--primary,#0e6e63)"/></svg>';
  }
  function radRow(o) {
    var meta = [o.date].filter(Boolean).map(esc).join(" · ");
    return '<button class="oe-row" data-oe-act="rad:' + esc(o.resultid || "") + ":" + esc(o.printType || "manual") + '">' +
      '<span class="oe-row-ic">' + ms("radiology") + "</span>" +
      '<span class="oe-row-b"><span class="oe-row-t">' + esc(o.description || "Radiology") + "</span>" +
      (meta ? '<span class="oe-row-m">' + meta + "</span>" : "") + "</span>" + ms("chevron_right") + "</button>";
  }
  function medRow(m) {
    var d = [m.dosage, m.route, m.frequency, m.duration].filter(Boolean).map(esc).join(" · ");
    return '<div class="oe-row static"><span class="oe-row-ic">' + ms("medication") + "</span>" +
      '<span class="oe-row-b"><span class="oe-row-t">' + esc(m.drugText || "Medication") + "</span>" +
      (d ? '<span class="oe-row-m">' + d + "</span>" : "") + "</span>" +
      (m.dateTime ? '<span class="oe-when">' + esc(m.dateTime) + "</span>" : "") + "</div>";
  }
  function section(icon, title, sub, rowsHtml, emptyMsg) {
    var head = '<h3 class="oe-h3">' + ms(icon) + title + (sub ? '<span class="oe-sub">' + esc(sub) + "</span>" : "") + "</h3>";
    return '<section class="oe-sec">' + head + (rowsHtml || '<div class="oe-empty sm">' + esc(emptyMsg) + "</div>") + "</section>";
  }
  function loadingBox(msg) { return '<div class="oe-empty">' + ms("hourglass_top") + "<div>" + esc(msg || "Loading patient profile…") + "</div></div>"; }
  function errorBox(msg) { return '<div class="oe-empty err">' + ms("error") + "<div>" + esc(msg) + "</div></div>"; }
  function writeNote() { return '<div class="oe-note">' + ms("info") + "<span>Ordering and prescribing are being set up.</span></div>"; }
  function searchBox(kind, query, placeholder) {
    return '<div class="oe-search-wrap">' + ms("search") +
      '<input class="oe-search" type="search" autocomplete="off" data-oe-inp="' + kind + '-q" placeholder="' + esc(placeholder) + '" value="' + esc(query || "") + '"></div>';
  }
  function resultList(kind, results) {
    if (!results || !results.length) return "";
    return '<div class="oe-results">' + results.map(function (r, i) {
      // MaikOS unified catalog: a medication row carries its formulation, unit price and stock,
      // so the doctor picks from the clinic's real pharmacy stock, not a bare name.
      var extra = "";
      if (kind === "med" && r) {
        if (r.dosageForm) extra += ' <span class="oe-tag">' + esc(r.dosageForm) + "</span>";
        var pp = (r.pricePaise != null && r.pricePaise !== "") ? r.pricePaise : r.price;
        if (pp != null && pp !== "" && !isNaN(Number(pp)) && Number(pp) > 0) extra += ' <span class="oe-tag">' + esc(fmtPaise(pp)) + "</span>";
        if (r.stock != null && r.stock !== "") extra += ' <span class="oe-tag">' + esc(Number(r.stock) > 0 ? ("stock " + r.stock) : "out of stock") + "</span>";
      }
      return '<button class="oe-result" data-oe-act="' + kind + '-pick:' + i + '">' + ms("add") + "<span>" + esc(r.name) + extra + "</span></button>";
    }).join("") + "</div>";
  }
  // Paise (integer, the tariff store's unit) -> "₹4" / "₹4.50". Zero/blank prices stay unshown.
  function fmtPaise(p) { var n = Math.round(Number(p) || 0); if (!(n > 0)) return ""; var rs = n / 100; return "₹" + (rs % 1 ? rs.toFixed(2) : String(rs)); }
  function fieldRow(label, inp, req, reqEmpty) { return '<label class="oe-field' + (reqEmpty ? " req-empty" : "") + '"><span>' + esc(label) + (req ? ' <b class="oe-req">*</b>' : "") + "</span>" + inp + "</label>"; }
  function textInp(name, value, ph) { return '<input class="oe-inp" data-oe-inp="' + esc(name) + '" value="' + esc(value || "") + '" placeholder="' + esc(ph || "") + '">'; }

  // ---- visit timeline (the encounter timeline addToTimeline() already records: assessment saved, inv
  // ordered, meds prescribed, notes, ER referral) — shown in the patient Profile, newest first. --------
  var TL_ICON = { note: "clinical_notes", medication: "medication", med: "medication", assessment: "assignment",
    investigation: "science", inv: "science", order: "science", vitals: "monitor_heart", checkout: "check_circle",
    referral: "emergency", er: "emergency", immunization: "vaccines" };
  function relTime(ts) {
    var d = now() - ts; if (!(d >= 0)) return "";
    var m = Math.floor(d / 60000); if (m < 1) return "just now"; if (m < 60) return m + "m ago";
    var h = Math.floor(m / 60); if (h < 24) return h + "h ago"; return Math.floor(h / 24) + "d ago";
  }
  // "01-Aug-2026 10:00" / "01-Aug-2026" -> ms (best-effort; 0 if unparseable). Dashes -> spaces so Date can read it.
  function parseTs(s) { if (!s) return 0; var t = Date.parse(String(s).replace(/-/g, " ")); return isNaN(t) ? 0 : t; }
  // Merge THIS visit's recorded actions (encounter timeline) with the patient's existing GHIS history
  // (labs, imaging, current meds — which have dates), newest first, so the timeline is populated even
  // before any new action is taken.
  function buildTimeline(st) {
    var ev = [];
    (st.timeline || []).forEach(function (e) { ev.push({ ts: e.ts || 0, kind: e.kind, text: e.text, when: relTime(e.ts) + (e.by ? " · " + e.by : "") }); });
    (st.labs || []).forEach(function (l) { var d = l.reported || l.orderDate || ""; ev.push({ ts: parseTs(d), kind: "investigation", text: "Lab: " + (l.serviceName || l.testName || "") + (l.status ? " (" + l.status + ")" : ""), when: d }); });
    (st.radiology || []).forEach(function (r) { ev.push({ ts: parseTs(r.date), kind: "investigation", text: "Imaging: " + (r.description || ""), when: r.date || "" }); });
    (st.medications || []).forEach(function (m) { ev.push({ ts: parseTs(m.dateTime), kind: "medication", text: (m.drugText || m.drug || "") + [m.dosage, m.frequency, m.duration].filter(Boolean).map(function (x) { return " " + x; }).join(""), when: m.dateTime || "" }); });
    ev.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return ev;
  }
  function timelineSection(st) {
    if (usesLocal(st.source)) return clinicTimelineSection(st);   // clinic footprint (local/shared), not the GHIS visit timeline
    // GHIS: merge the crawled Opcard consults (st.timeline) with labs + meds + imaging below, newest-first,
    // so the timeline is never empty for a patient who has records but no prior OPD consult.
    if (st.timelineLoading && !(st.timeline || []).length && !(st.labs || []).length && !(st.medications || []).length) return '<section class="oe-sec"><div class="oe-h3">' + ms("history") + "Timeline</div>" + loadingBox(st.source === "ghis" ? "Loading history…" : "Loading timeline…") + "</section>";
    var tl = buildTimeline(st);
    if (!tl.length) {
      if (!st.ticketId) return "";   // nothing recorded + no history + not a queue visit -> hide
      return section("history", "Timeline", "", "", "No entries yet: the visit's history (labs, prescriptions, assessment) will appear here as it is documented.");
    }
    var rows = tl.map(function (e) {
      var ico = TL_ICON[String(e.kind || "").toLowerCase()] || "history";
      return '<div class="oe-tl-row"><div class="oe-tl-ic">' + ms(ico) + '</div><div class="oe-tl-b"><div class="oe-tl-t">' + esc(e.text || "") + '</div><div class="oe-tl-m">' + esc(e.when || "") + "</div></div></div>";
    }).join("");
    return '<section class="oe-sec"><div class="oe-h3">' + ms("history") + 'Timeline<span class="oe-sub">' + tl.length + " event" + (tl.length === 1 ? "" : "s") + '</span></div><div class="oe-tl">' + rows + "</div></section>";
  }
  function loadTimeline() {
    if (usesLocal(st.source)) { loadClinicTimeline(); return; }   // clinic footprint from the on-device store
    if (st.source === "ghis") { loadGhisHistory(); return; }      // hospital: crawl the GHIS Opcard history footprint
    if (!st.ticketId || !st.sessionId) return;
    st.timelineLoading = true;
    var forPatient = st;   // guard: a patient switch mid-fetch must not paint this timeline onto the new patient
    fbTok().then(function (t) {
      if (st !== forPatient) return;
      if (!t) { st.timelineLoading = false; return; }
      fetch(qBase() + "/api/queue/timeline?sessionId=" + encodeURIComponent(st.sessionId) + "&ticketId=" + encodeURIComponent(st.ticketId), { headers: { Authorization: "Bearer " + t } })
        .then(function (r) { return r.ok ? r.json() : { timeline: [] }; })
        .then(function (d) { if (st !== forPatient) return; st.timeline = (d && d.timeline) || []; st.timelineLoading = false; if (st.tab === "profile") paint(); })
        .catch(function () { if (st !== forPatient) return; st.timelineLoading = false; });
    }).catch(function () { if (st !== forPatient) return; st.timelineLoading = false; });
  }
  // #156 — one "<test> trend" chip per lab test the patient has ordered 2+ times (flag-gated OFF).
  function labTrendButtons(st) {
    if (!labSparkOn()) return "";
    var counts = {}; (st.labs || []).forEach(function (l) { var n = l.serviceName || l.testName; if (n) counts[n] = (counts[n] || 0) + 1; });
    var repeated = Object.keys(counts).filter(function (n) { return counts[n] >= 2; });
    if (!repeated.length) return "";
    return '<div class="oe-trend-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px">' +
      repeated.map(function (n) { return '<button class="oe-chip" data-oe-act="labtrend:' + esc(n) + '" style="border:1px solid var(--border);background:var(--card);border-radius:999px;padding:5px 10px;font:600 12px var(--font,inherit);color:var(--ink);cursor:pointer">' + ms("timeline") + esc(n) + " trend</button>"; }).join("") + "</div>";
  }
  // Trend panel: for each numeric analyte present in 2+ of the fetched reports, a row of name + sparkline +
  // first -> latest. Reuses the tested labSeries/sparkline. Live data via openLabTrend (on-device validated).
  function labTrendPanel(trend) {
    if (!trend) return "";
    var head = '<section class="oe-sec"><h3 class="oe-h3">' + ms("timeline") + esc(trend.name) + " trend" +
      '<button class="oe-linkbtn" data-oe-act="trend-close" style="margin-left:auto">Close</button></h3>';
    if (trend.loading) return head + loadingBox("Loading trend…") + "</section>";
    if (trend.err) return head + errorBox(trend.err) + "</section>";
    var names = {}; (trend.reports || []).forEach(function (rp) { (rp.tests || []).forEach(function (x) { if (x && x.test && !isNaN(parseFloat(x.result))) names[x.test] = true; }); });
    var rows = Object.keys(names).map(function (nm) {
      var series = labSeries(trend.reports, nm); if (series.length < 2) return "";
      return '<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">' +
        '<span style="flex:1;font:600 13px var(--font,inherit)">' + esc(nm) + "</span>" + sparkline(series.map(function (p) { return p.v; })) +
        '<span style="font:600 12px var(--font,inherit);color:var(--muted)">' + esc(String(series[0].v)) + " → " + esc(String(series[series.length - 1].v)) + "</span></div>";
    }).filter(Boolean).join("");
    return head + (rows || '<div class="oe-empty sm">Not enough repeat numeric results to trend yet.</div>') + "</section>";
  }
  function profileTab(st) {
    var labs = (st.labs || []).map(labRow).join(""), rad = (st.radiology || []).map(radRow).join("");
    var reports = section("history", "Reports", "Investigations we ordered", (labTrendButtons(st) + labs + rad) || "", "No labs or imaging on record.");
    var meds = section("pill", "Current medications", "", (st.medications || []).map(medRow).join(""), "No current medications on record.");
    return (st.trend && st.trend.open ? labTrendPanel(st.trend) : "") + timelineSection(st) + reports + meds;
  }
  // Standalone Investigations for a clinic patient (local/shared) — record onto the clinic store, no GHIS.
  function clinicInvTab(st) {
    var d = st.invDraft || {};
    var form = '<div class="oe-draft"><div class="oe-draft-h">' + ms("science") + "<b>Record an investigation</b></div>" +
      fieldRow("Investigation", textInp("cinv-name", d.name, "e.g. CBC, LFT, X-ray chest")) +
      fieldRow("Note", textInp("cinv-note", d.note, "Optional (indication / instructions)")) +
      '<button class="oe-btn primary" data-oe-act="clinic-inv-add">' + ms("add") + "Add to record</button></div>";
    var list = (_localStore && _localStore.listInvestigations) ? _localStore.listInvestigations(st.patient.mrn) : [];
    var rows = list.map(function (x) { return '<div class="oe-row"><span class="oe-row-ic">' + ms("science") + '</span><span class="oe-row-b"><span class="oe-row-t">' + esc(x.name || "") + '</span><span class="oe-row-s">' + esc([fmtClinicDate(x.ts), x.author, x.note].filter(Boolean).join(" · ")) + "</span></span></div>"; }).join("");
    return form + section("history", "Investigations ordered", list.length + " on record", rows, "No investigations recorded yet.");
  }
  // Standalone Medications for a clinic patient (local/shared) — prescribe onto the clinic store, no GHIS.
  function clinicMedsTab(st) {
    var d = st.medDraft || {};
    var form = '<div class="oe-draft"><div class="oe-draft-h">' + ms("medication") + "<b>Prescribe a medication</b></div>" +
      fieldRow("Drug", textInp("crx-drug", typeof d.drug === "string" ? d.drug : "", "e.g. Tab Paracetamol 650")) +
      fieldRow("Dose", textInp("crx-dose", d.dose, "e.g. 1 tab")) +
      fieldRow("Frequency", textInp("crx-freq", d.frequency, "e.g. TDS")) +
      fieldRow("Duration", textInp("crx-dur", d.duration, "e.g. 5 days")) +
      fieldRow("Remarks", textInp("crx-rem", d.remarks, "Optional")) +
      '<button class="oe-btn primary" data-oe-act="clinic-rx-add">' + ms("add") + "Add to record</button></div>";
    var list = (_localStore && _localStore.listPrescriptions) ? _localStore.listPrescriptions(st.patient.mrn) : [];
    var rows = list.map(function (x, xi) { return '<div class="oe-row"><span class="oe-row-ic">' + ms("medication") + '</span><span class="oe-row-b"><span class="oe-row-t">' + esc([x.drug, x.dose].filter(Boolean).join(" ")) + '</span><span class="oe-row-s">' + esc([x.freq, x.duration, fmtClinicDate(x.ts), x.author].filter(Boolean).join(" · ")) + "</span></span>" + (rx2On() ? '<button type="button" class="oe-btn" style="min-height:44px;min-width:44px" data-oe-act="rx2-star-row:' + xi + '" aria-label="Save this medicine as a favourite">' + ms("star") + "</button>" : "") + "</div>"; }).join("");
    var waBtn = waShareOn() ? '<div style="margin-top:10px"><button type="button" class="oe-btn" data-oe-act="rx-share">' + ms("chat") + "Send prescription on WhatsApp</button></div>" : "";
    return form + section("pill", "Medications prescribed", list.length + " on record", rows, "No medications recorded yet.") + rx2PanelHtml(st) + waBtn + rxcButton();
  }
  // ---- Immunisation capture -------------------------------------------------------------------------
  // A vaccination is its own ABDM HI type (ImmunizationRecord), not a prescription, so it gets its own tab
  // rather than being smuggled into Medications.
  //
  // The vaccine list is a plain <select> with two optgroups: browsers already give type-ahead inside a
  // select, so there is no picker to build. Options come from the SERVER catalogue, which is generated from
  // the NDHM IG's value set - the client never holds its own copy of a clinical code list.
  function immunTab(st) {
    var d = st.immunDraft || {}, cat = st.vaccineCatalogue;
    if (!cat) return '<div class="oe-draft"><div class="oe-draft-h">' + ms("vaccines") + "<b>Record a vaccination</b></div>" +
      '<p class="oe-note">Loading the vaccine list…</p></div>';
    function opt(o, label) { return '<option value="' + esc(o.code) + '"' + (d.vaccineCode === o.code ? " selected" : "") + ">" + esc(label || o.display) + "</option>"; }
    var sel = '<select class="oe-inp" data-oe-inp="imm-vac"><option value="">Select a vaccine…</option>' +
      '<optgroup label="India immunisation schedule">' + cat.schedule.map(function (o) { return opt(o, o.label + " (" + o.display + ")"); }).join("") + "</optgroup>" +
      '<optgroup label="All vaccines (' + cat.others.length + ')">' + cat.others.map(function (o) { return opt(o); }).join("") + "</optgroup></select>";
    var form = '<div class="oe-draft"><div class="oe-draft-h">' + ms("vaccines") + "<b>Record a vaccination</b></div>" +
      fieldRow("Vaccine", sel, true, !d.vaccineCode) +
      fieldRow("Dose number", textInp("imm-dose", d.doseNumber, "e.g. 1")) +
      fieldRow("Batch / lot no.", textInp("imm-lot", d.lotNumber, "Optional, from the vial")) +
      fieldRow("Given on", textInp("imm-when", d.occurrenceDateTime, "Blank = now (YYYY-MM-DD)")) +
      fieldRow("Note", textInp("imm-note", d.note, "Optional: site, reaction, who administered")) +
      '<button class="oe-btn primary" data-oe-act="immun-add">' + ms("add") + "Record vaccination</button>" +
      '<p class="oe-note">Site and route are recorded in the note for now: the NDHM guide fixes no code list for them, and a half-coded site is rejected by the national validator.</p></div>';
    var given = (st.timeline || []).filter(function (e) { return e.kind === "immunization"; })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var rows = given.map(function (e) {
      var v = (e.data && e.data.vaccineCode) || {};
      var meta = [e.data && e.data.doseNumber ? "dose " + e.data.doseNumber : "", e.data && e.data.lotNumber ? "lot " + e.data.lotNumber : "", relTime(e.ts), e.by].filter(Boolean).join(" · ");
      return '<div class="oe-row"><span class="oe-row-ic">' + ms("vaccines") + '</span><span class="oe-row-b">' +
        '<span class="oe-row-t">' + esc(v.display || e.text || "Vaccination") + '</span>' +
        '<span class="oe-row-s">' + esc(meta) + "</span></span></div>";
    }).join("");
    return form + section("vaccines", "Vaccinations this visit", given.length + " recorded", rows, "No vaccination recorded in this visit yet.");
  }

  function invTab(st) {
    if (usesLocal(st.source)) return clinicInvTab(st);
    var d = st.invDraft || {}, draft = "";
    if (d.service) {
      var action = st.writeOn
        ? '<button class="oe-btn primary" data-oe-act="inv-order">' + ms("send") + "Order</button>"
        : writeNote();
      draft = '<div class="oe-draft"><div class="oe-draft-h">' + ms("science") + "<b>" + esc(d.service.name) + "</b>" +
        '<button class="oe-x" data-oe-act="inv-clear" aria-label="Remove">' + ms("close") + "</button></div>" +
        fieldRow("Diagnosis", textInp("inv-dx", d.diagnosis, "Provisional diagnosis")) +
        '<button class="oe-toggle' + (d.emergency ? " on" : "") + '" data-oe-act="inv-emg">' + ms(d.emergency ? "check_box" : "check_box_outline_blank") + "Emergency</button>" +
        action + "</div>";
    }
    if (st.invNote) draft = '<div class="oe-note" role="alert">' + esc(st.invNote) + "</div>" + draft;
    var dictatedShelf = "";
    if (st.dictatedInv && st.dictatedInv.length) {
      dictatedShelf = '<div class="oe-vc-orders" style="margin:0 0 12px;background:#f8fafc;padding:9px 12px;border-radius:8px;border:1px solid #e2e8ec"><div class="oe-vc-orders-h" style="font-size:12px;font-weight:600;color:#475569;display:flex;gap:6px;align-items:center;margin-bottom:6px">' + ms("playlist_add_check") + '<span>Queued in this consultation (dictated or from an order set):</span></div><div class="oe-vc-chips" style="display:flex;flex-wrap:wrap;gap:6px">' +
        st.dictatedInv.map(function (nm, i) {
          return '<button class="oe-btn ghost" data-oe-act="ivorder:' + i + '" style="font-size:12px;padding:4px 9px;border-radius:6px;cursor:pointer" title="Search and order ' + esc(nm) + '">' + ms("add") + esc(nm) + '</button>';
        }).join("") + '</div></div>';
    }
    var existing = section("history", "Existing orders", "Investigations on record", (st.labs || []).map(labRow).join(""), "No investigations on record.");
    return dictatedShelf + searchBox("inv", st.invQuery, "Search investigation services…") + '<div class="oe-searchout" id="oe-out-inv">' + resultList("inv", st.invResults) + searchStatus(st, "inv") + "</div>" + draft + existing;
  }
  function medsTab(st) {
    if (usesLocal(st.source)) return clinicMedsTab(st);
    var d = st.medDraft || {}, draft = "";
    if (d.drug) {
      var action = st.writeOn
        ? '<button class="oe-btn primary" data-oe-act="med-rx">' + ms("send") + "Prescribe</button>"
        : writeNote();
      draft = '<div class="oe-draft"><div class="oe-draft-h">' + ms("medication") + "<b>" + esc(d.drug.name) + "</b>" +
        '<button class="oe-x" data-oe-act="med-clear" aria-label="Remove">' + ms("close") + "</button></div>" +
        (st.source === "wardsynq" ? fieldRow("Dose", textInp("med-dose", d.dose, "e.g. 500 mg")) : "") +
        fieldRow("Route", textInp("med-route", d.route, "e.g. Oral")) +
        fieldRow("Form", textInp("med-form", d.form, "e.g. Tablet")) +
        fieldRow("Quantity", textInp("med-qty", d.qty, "e.g. 10")) +
        fieldRow("Frequency", textInp("med-freq", d.frequency, "e.g. BID")) +
        fieldRow("Duration", textInp("med-dur", d.duration, "e.g. 5 days")) +
        fieldRow("Remarks", textInp("med-remarks", d.remarks, "Optional")) +
        action + "</div>";
    }
    var currentRows = (st.medications || []).map(medRow).join("");
    if (rx2On() && (st.medications || []).length) currentRows = (st.medications || []).map(function (m, mi) { var d = [m.dosage || m.dose, m.route, m.frequency, m.duration].filter(Boolean).map(esc).join(" · "); return '<div class="oe-row static"><span class="oe-row-b"><span class="oe-row-t">' + esc(m.drugText || m.drug || "Medication") + '</span>' + (d ? '<span class="oe-row-s">' + d + "</span>" : "") + '</span>' + (m.dateTime ? '<span class="oe-when">' + esc(m.dateTime) + "</span>" : "") + '<button type="button" class="oe-btn" style="min-height:44px;min-width:44px" data-oe-act="rx2-star-med:' + mi + '" aria-label="Save this medicine as a favourite">' + ms("star") + "</button></div>"; }).join("");
    var current = section("pill", "Current medications", "", currentRows, "No current medications on record.");
    var waBtn = waShareOn() ? '<div style="margin-top:10px"><button type="button" class="oe-btn" data-oe-act="rx-share">' + ms("chat") + "Send prescription on WhatsApp</button></div>" : "";
    return searchBox("med", st.medQuery, "Search medications…") + '<div class="oe-searchout" id="oe-out-med">' + resultList("med", st.medResults) + searchStatus(st, "med") + "</div>" + draft + current + rx2PanelHtml(st) + waBtn + rxcButton();
  }
  // ---- GHIS Initial Assessment schema (field names VERBATIM from a live CreateinitialAssessmentnew capture,
  // 2026-08-07). `val.*` names keep their prefix; bare names get `assessment.` server-side. kind: text|number|
  // textarea|yesno(Y/N)|check(true/false)|select(rendered as a plain text input — no GHIS option values captured).
  // OMITTED radio groups (write field names NOT captured — do not guess): level of consciousness, neck stiffness,
  // dyspnoea, abdomen shape, pain scale, birth history, general condition, diet, menstrual status/cycles/flow.
  function F(n, l, k, req, ph, opts) { return { n: n, l: l, k: k || "text", r: !!req, p: ph || "", opts: opts || null }; }
  var ASSESS_SCHEMA = [
    { t: "History", i: "description", f: [
      F("Chief_complaints_duration", "Chief complaints", "textarea", true),
      F("History_present_illness", "Present history", "textarea", true),
      F("History_past_illness", "Past history", "textarea", true),
      F("surgical_history", "Past surgical history / Operations", "textarea"),
      F("home_medications", "Current / Home medications", "textarea") ] },
    { t: "Pre-admission investigation / treatment", i: "biotech", f: [
      F("val.investigation_desc", "Investigation"), F("val.investigation_diagnostic", "Diagnostics"), F("val.investigation_date", "Date"),
      F("val.treatment_received", "Treatment received"), F("val.treatment_received_date", "Date"), F("val.treatment_received_hospital", "Hospital") ] },
    { t: "Co-morbid conditions", i: "coronavirus", f: [
      F("Diabetes_yesNo", "Diabetes", "yesno"), F("Diabetes_details", "Diabetes details"),
      F("Hypertension_yesNo", "Hypertension", "yesno"), F("Hypertension_details", "Hypertension details"),
      F("Cardiac_yesNo", "Cardiac illness", "yesno"), F("Cardiac_details", "Cardiac details"),
      F("Bronchial_yesNo", "Bronchial asthma", "yesno"), F("Bronchial_details", "Bronchial asthma details"),
      F("Tuberculosis_yesNo", "Tuberculosis", "yesno"), F("Tuberculosis_details", "Tuberculosis details"),
      F("Thyroid_yesNo", "Thyroid disorder", "yesno"), F("Thyroid_details", "Thyroid details"),
      F("Epilepsy_yesNo", "Epilepsy", "yesno"), F("Epilepsy_details", "Epilepsy details"),
      F("Renal_yesNo", "Kidney disease (CKD)", "yesno"), F("Renal_details", "Kidney details"),
      F("Liver_yesNo", "Liver disease (CLD)", "yesno"), F("Liver_details", "Liver details"),
      F("Cancer_yesNo", "Malignancy / Cancer", "yesno"), F("Cancer_details", "Cancer details"),
      F("Cva_yesNo", "Stroke / CVA / TIA", "yesno"), F("Cva_details", "Stroke details"),
      F("Dyslipidemia_yesNo", "Dyslipidemia", "yesno"), F("Dyslipidemia_details", "Lipid details"),
      F("Others_details", "Others") ] },
    { t: "Immunisation status", i: "vaccines", f: [
      F("immunization_status", "Immunisation status", "text", false, "IAP guidelines") ] },
    { t: "Personal history", i: "person", f: [
      F("Single_married", "Marital status", "select", false, "", ["", "Single", "Married", "Widowed", "Divorced"]),
      F("No_of_children", "Children", "select", false, "", ["", "0", "1", "2", "3", "4+"]),
      F("Consanguinity", "Consanguinity", "select", false, "", ["", "Non-consanguineous", "1st degree", "2nd degree"]),
      F("Diet", "Diet", "select", false, "", ["", "Vegetarian", "Non-vegetarian", "Eggetarian"]),
      F("Sleep", "Sleep", "select", false, "", ["", "Normal", "Disturbed", "Insomnia"]),
      F("Appetite", "Appetite", "select", false, "", ["", "Normal", "Reduced", "Increased"]),
      F("Bowels", "Bowels", "select", false, "", ["", "Regular", "Constipated", "Loose stools"]),
      F("Micturition", "Micturition", "select", false, "", ["", "Normal", "Dysuria", "Frequency", "Hesitancy"]),
      F("Mic_abnorml_details", "Micturition details"), F("Known_allergies_details", "Known allergies"),
      F("Habitat_addiction_yesno", "Habits", "yesno"),
      F("Habitat_addiction_alcohol", "Alcohol", "check"), F("Habitat_addiction_smoking", "Smoking", "check"),
      F("Habitat_addiction_drug", "Drug use", "check"), F("Habitat_addiction_tobacco", "Chewing of tobacco", "check"),
      F("Habitat_addiction_others", "Details") ] },
    { t: "Family history", i: "groups", f: [
      F("Family_history_yesno", "Family history", "yesno"),
      F("Family_history_diabetics", "Diabetes", "check"), F("Family_history_hypertension", "Hypertension", "check"),
      F("Family_history_Heart", "Heart disease", "check"), F("Family_history_cancer", "Cancers", "check"),
      F("Family_history_TB", "TB", "check"), F("Family_history_asthma", "Bronchial asthma", "check"),
      F("Family_history_psych", "Psychiatric", "check"), F("Family_history_others", "Others", "check"),
      F("Family_history_othersdetails", "Details") ] },
    { t: "Menstrual / Obstetric / Contraceptive / HRT history", i: "pregnant_woman", f: [
      F("menstrual_history_y_n", "Menstrual history significant", "yesno"), F("LMP", "LMP"),
      F("age_menarche", "Age of menarche", "number"), F("age_menopause", "Age of menopause", "number"), F("age_marriage", "Age of marriage", "number"),
      F("dysmenorrhoea", "Dysmenorrhoea"), F("Others", "Menstrual - others", "textarea"),
      F("obstetric_history_yes_no", "Obstetric history applicable", "yesno"), F("no_of_abortions", "No. of abortions", "number"),
      F("children_living", "Children alive", "number"), F("children_died", "Children died", "number"),
      F("LCB", "LCB"), F("IUD", "IUD"), F("still_birth", "Still birth"), F("neonatal_death", "Neonatal death"), F("lactating", "Lactating"),
      F("first_delivery_age", "Age of first delivery"), F("last_delivery_age", "Age of last delivery"),
      F("breast_feeding", "Breast feeding"), F("feeding_duration", "Duration"), F("molar_pregnancy", "Molar pregnancy"),
      F("pregnancy_comlications", "Pregnancy complications"), F("contracception", "Contraception"), F("sterilization", "Sterilization") ] },
    { t: "Nutritional screening", i: "monitor_weight", f: [
      F("Height", "Height (cms)", "number"), F("Weight", "Weight (kgs)", "number"), F("BMI", "BMI"), F("bsa", "BSA (m2)"),
      F("waist_cm", "Waist circumference (cm)", "number"), F("muac_cm", "MUAC (cm)", "number") ] },
    { t: "Physical examination - vital parameters", i: "vital_signs", f: [
      F("Temp", "Temperature (F)", "number", true), F("BP_SYS", "BP systolic", "number", true), F("BP_dia", "BP diastolic", "number", true),
      F("Pulse", "Pulse rate /min", "number", true), F("pulse_rhythm", "Pulse rhythm", "select", false, "", ["", "Regular", "Irregular"]),
      F("respiratory", "Respiratory rate /min", "number", true),
      F("spo2", "Oxygen saturation (%)", "number", false, "95-100%"),
      F("grbs", "GRBS / Blood sugar (mg/dL)", "number", false, "mg/dL"),
      F("pain_score", "Pain score (0-10)", "number", false, "0-10"),
      F("general_condition", "General condition", "select", false, "", ["", "Good", "Fair", "Sick / Poor", "Moribund"]),
      F("Nutrtion", "Nutrition"), F("hydration", "Hydration"),
      F("pallor", "Pallor", "check"), F("icterus", "Icterus", "check"), F("cyanosis", "Cyanosis", "check"), F("clubbing", "Clubbing", "check"),
      F("Oedema", "Oedema", "check"), F("Lymphadenopathy", "Lymphadenopathy", "check"), F("Rash", "Rash", "check"), F("goitre", "Goitre", "check"),
      F("sys_examination", "Systemic examination", "textarea") ] },
    { t: "Examination", i: "stethoscope", f: [
      F("respiratory_exam", "Respiratory system (air entry / sounds)", "textarea"),
      F("cvs_exam", "Cardiovascular system (apex / sounds / murmurs)", "textarea"),
      F("per_abdomen_exam", "Per abdomen (soft / distension / organomegaly)", "textarea"),
      F("local_examination", "Local examination (site of lesion / wound)", "textarea"),
      F("cranial_nerves", "Cranial nerves"), F("sensory_sys", "Sensory system"), F("gait", "Gait"), F("motor_sys", "Motor system"),
      F("speech", "Speech"), F("reflexes", "Reflexes"), F("plantar", "Plantars"), F("glasgow_scale", "Glasgow scale"),
      F("cerebellar_sign", "Cerebellar signs"), F("cardiac_sound", "Cardiac sounds"), F("JVP", "JVP"),
      F("musculo_skeletal_system", "Musculoskeletal system", "textarea"), F("skin", "Skin", "textarea"),
      F("breast_exam", "Examination of breast", "textarea"), F("ENT_exam", "Examination of ENT", "textarea"),
      F("teeth_exam", "Teeth and oral cavity", "textarea"), F("head_neck_exam", "Head and neck", "textarea"),
      F("tenderness_yesNo", "Abdomen tenderness", "yesno"), F("tenderness_details", "Tenderness details"),
      F("palpable_mass_yesNo", "Palpable mass", "yesno"), F("palpable_mass_details", "Palpable mass details"),
      F("hernial_orifices", "Hernial orifices normal", "yesno"), F("hernial_orifices_details", "Hernial orifices details"),
      F("genital", "Genitalia"), F("external_genitilia_perineum", "External genital & perineum"), F("examination", "P/R examination") ] },
    { t: "Diagnosis & plan", i: "assignment_turned_in", f: [
      F("provisional_diagnosis", "Provisional diagnosis", "textarea"),
      F("differential_diagnosis", "Differential diagnosis", "textarea"),
      F("management_plan", "Management plan", "textarea"),
      F("refered_management_plan", "Referred to & management plan", "textarea"),
      F("diet_lifestyle_advice", "Diet & lifestyle advice", "textarea"),
      F("follow_up_advice", "Follow-up instructions", "textarea"),
      F("informany_attendant", "Informant name"), F("informant_relation", "Relation with attendant", "select") ] }
  ];
  function defVal(k) { return k === "yesno" ? "N" : (k === "check" ? "false" : ""); }
  function assessGet(vals, f) { return (vals && vals[f.n] != null) ? String(vals[f.n]) : defVal(f.k); }
  function ynRow(f, val) {
    val = (val === "Y") ? "Y" : "N";
    var nm = "oe-" + f.n;
    function r(v, lbl) { return '<label class="oe-radio"><input type="radio" name="' + esc(nm) + '" data-oe-inp="assess:' + esc(f.n) + '" value="' + v + '"' + (val === v ? " checked" : "") + "><span>" + lbl + "</span></label>"; }
    return '<div class="oe-yn"><span>' + esc(f.l) + (f.r ? ' <b class="oe-req">*</b>' : "") + '</span><div class="oe-yn-opts">' + r("Y", "Yes") + r("N", "No") + "</div></div>";
  }
  function checkBox(f, val) {
    return '<label class="oe-check"><input type="checkbox" data-oe-inp="assess:' + esc(f.n) + '"' + (val === "true" ? " checked" : "") + "><span>" + esc(f.l) + "</span></label>";
  }
  // per-field dictation mic: fills ONLY this column (dictate-into-field) - deterministic placement,
  // no LLM guessing. Shown only when a voice engine is present. Number fields keep the first number.
  function fmicBtn(name) {
    if (!G.SMD_VOICE) return "";
    if (st.voiceOn || st.voiceProcessing) return "";   // the Voice Consult owns the mic — single-field dictation is disabled while it runs (they shared one global session and stomped each other)
    var on = st.fieldMic === name;
    return '<button type="button" class="oe-fmic' + (on ? " on" : "") + '" data-oe-act="fieldmic:' + esc(name) + '" aria-label="Dictate this field" title="Dictate this field">' + ms(on ? "stop" : "mic") + "</button>";
  }
  /* A small tool button beside the field a specialty tool belongs to (specialty-kits.js fieldTool): LMP -> pregnancy dating,
     Weight and Height -> WHO growth, Local examination -> burns chart, Management plan -> local anaesthetic dose. Which ones show
     follows the doctor's specialty. Only while the assessment can be written (the tool's Add writes into the note). */
  function toolBtn(name) {
    var T = null;
    try { T = kitsOn() && G.SMD_KITS.fieldTool && G.SMD_KITS.fieldTool(name); } catch (e) { T = null; }
    if (!T || !st.writeOn || st.assessAuthorized) return "";
    return '<button type="button" class="oe-ftool" data-oe-act="kit-tool:' + esc(name) + '" aria-label="' + esc(T.title) + '" title="' + esc(T.title) + '">' + ms(T.icon || "calculate") + "</button>";
  }
  /* One floating "Specialty tools" button on every OPD tab opens the doctor's specialty kit (the same kit as the Specialty tab, chips and
     all) in a sheet; any tool or section can be used there, and Export to EMR puts everything used into the note in one tap
     (each result in its own field) or as one combined note. A field button (toolBtn) opens the same sheet at that tool. */
  var KIT_EXPORT_FIELDS = [["History_present_illness", "Present history"], ["sys_examination", "Systemic examination"], ["management_plan", "Management plan"]];
  function toolFab(st) {
    if (!kitsOn() || !st.writeOn || st.assessAuthorized || st.loading || st.error || st.toolSheet || st.tab === "kit") return "";
    return '<button type="button" class="oe-fab" data-oe-act="kit-tool" aria-label="Specialty tools" title="Specialty tools">' + ms("construction") + "<span>Tools</span></button>";
  }
  function toolSheetHtml(st) {
    if (!st.toolSheet || !kitsOn()) return "";
    var opts = KIT_EXPORT_FIELDS.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + "</option>"; }).join("");
    return '<div class="oe-toolsheet" role="dialog" aria-modal="true" aria-label="Specialty tools"><div class="oe-toolsheet-card">' +
      '<header class="oe-toolsheet-h"><b>Specialty tools</b><button type="button" class="oe-toolsheet-x" data-oe-act="kit-tool-close" aria-label="Close">' + ms("close") + "</button></header>" +
      '<div class="oe-toolsheet-b oe-kit">' + G.SMD_KITS.html({ host: kitHost, key: kitKey(), defaultKit: G.SMD_KITS.mySpecialty() || scribeSpecialtyId() }) + "</div>" +
      '<footer class="oe-toolsheet-f"><div class="oe-toolsheet-fr"><button type="button" class="oe-btn pri oe-export" data-oe-act="kit-export">' + ms("upload") + "Export to EMR</button></div>" +
      '<div class="oe-toolsheet-fr"><button type="button" class="oe-btn oe-export1" data-oe-act="kit-export-one">One combined note into</button>' +
      '<select class="oe-exsel" id="oeKitExField" aria-label="Field for the combined note">' + opts + "</select></div></footer></div></div>";
  }
  function openToolSheet(field) {
    if (!kitsOn()) return;
    var T = field ? G.SMD_KITS.fieldTool(field) : null;
    st.toolSheet = { tool: T ? T.id : "" }; paint();
    var load = G.SMD_KITS.loadKits ? G.SMD_KITS.loadKits() : Promise.resolve();
    var more = T && T.id === "growth-who" && G.SMD_KITS.loadGrowth ? G.SMD_KITS.loadGrowth() : null;
    Promise.all([load, more]).then(null, function () {}).then(function () {
      if (!st.toolSheet) return;
      if (T) { var kid = G.SMD_KITS.kitHoldingTool(T.id); if (kid) G.SMD_KITS.state(kitKey()).kitId = kid; }
      paint();
      if (T) setTimeout(function () { var el = document.querySelector('#smdOpdEmr .oe-toolsheet [data-kit-tool="' + T.id + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: "start" }); }, 60);
    });
  }
  function exportToEmr(mode) {
    var sel = document.getElementById("oeKitExField");
    var n = G.SMD_KITS.exportAll({ host: kitHost, key: kitKey(), mode: mode, field: sel ? sel.value : "History_present_illness" });
    return n;
  }
  // "Search ICD" button, shown only on the provisional diagnosis field - picking a code appends
  // "CODE - Title" as a new line rather than replacing whatever the doctor already typed, same
  // additive behaviour as the per-field mic. window.SMD_ICD comes from icd.js (loaded default-on,
  // no flag - see vault/modules/ICD Search.md).
  function icdBtn(name) {
    if (!G.SMD_ICD) return "";
    return '<button type="button" class="oe-fmic oe-icdbtn" data-oe-act="icdsearch:' + esc(name) + '" aria-label="Search ICD" title="Search ICD-10 / ICD-11 code">' + ms("search") + "</button>";
  }
  // MaiK-assisted suggestion, same button-pair idea as icu.js: manual search stays a plain magnifier
  // icon, MaiK suggestion gets its own icon so the two are never confused for the same action.
  function icdSuggestBtn(name) {
    if (!G.SMD_AI || !G.SMD_AI.extract) return "";
    return '<button type="button" class="oe-fmic oe-icdbtn" data-oe-act="icdsuggest:' + esc(name) + '" aria-label="Suggest ICD code (MaiK)" title="Suggest ICD code (MaiK)">' + ms("auto_awesome") + "</button>";
  }
  function assessField(f, vals) {
    var val = assessGet(vals, f), id = "assess:" + f.n, re = f.r && !val;
    if (f.k === "textarea") {
      var extra = f.n === "provisional_diagnosis" ? (icdBtn(f.n) + icdSuggestBtn(f.n)) : "";
      var panel = f.n === "provisional_diagnosis" ? '<div class="oe-icdsug" id="oeIcdSug"></div>' : "";
      return fieldRow(f.l, '<span class="oe-inp-wrap"><textarea class="oe-inp" data-oe-inp="' + esc(id) + '">' + esc(val) + "</textarea>" + fmicBtn(f.n) + toolBtn(f.n) + extra + "</span>" + panel, f.r, re);
    }
    if (f.k === "yesno") return ynRow(f, val);
    if (f.k === "select" && f.opts && f.opts.length) {
      var optHtml = f.opts.map(function (o) {
        return '<option value="' + esc(o) + '"' + (val === o ? ' selected' : '') + '>' + esc(o || '-- Select --') + '</option>';
      }).join('');
      return fieldRow(f.l, '<span class="oe-inp-wrap"><select class="oe-inp oe-sel" data-oe-inp="' + esc(id) + '">' + optHtml + '</select>' + fmicBtn(f.n) + '</span>', f.r, re);
    }
    var type = f.k === "number" ? "number" : "text";
    return fieldRow(f.l, '<span class="oe-inp-wrap"><input class="oe-inp" type="' + type + '" data-oe-inp="' + esc(id) + '"' + (f.n === "informany_attendant" ? " data-phi-input" : "") + ' value="' + esc(val) + '" placeholder="' + esc(f.p) + '">' + fmicBtn(f.n) + toolBtn(f.n) + "</span>", f.r, re);
  }
  // one section = a native <details> accordion (zero-JS collapse; survives typing since onInput doesn't re-render).
  // header shows a required-badge (n/m) or a filled count so the doctor sees at a glance what still needs attention.
  function assessSection(sec, vals, open) {
    var html = "", run = [];
    function flush() { if (run.length) { html += '<div class="oe-checks">' + run.map(function (f) { return checkBox(f, assessGet(vals, f)); }).join("") + "</div>"; run = []; } }
    sec.f.forEach(function (f) { if (f.k === "check") { run.push(f); return; } flush(); html += assessField(f, vals); });
    flush();
    if (sec.t === "Diagnosis & plan" && waShareOn()) {
      html += '<div style="margin-top:10px"><button type="button" class="oe-btn ghost" data-oe-act="wa-followup">' + ms("chat") + "Send follow-up / diet sheet on WhatsApp</button></div>";
    }
    var reqN = 0, reqDone = 0, filled = 0;
    sec.f.forEach(function (f) { var v = assessGet(vals, f); var has = v && v !== "" && v !== "N" && v !== "false"; if (has) filled++; if (f.r) { reqN++; if (v) reqDone++; } });
    var badge = reqN ? '<span class="oe-req-badge ' + (reqDone >= reqN ? "done" : "pending") + '">' + reqDone + "/" + reqN + " required</span>"
      : (filled ? '<span class="oe-cnt">' + filled + "</span>" : "");
    var isOpen = open || filled > 0;
    return '<details class="oe-acc"' + (isOpen ? " open" : "") + '><summary class="oe-acc-h"><span class="oe-acc-ic">' + ms(sec.i) + '</span><span class="oe-acc-t">' + esc(sec.t) + "</span>" + badge + '<span class="oe-chev">' + ms("expand_more") + "</span></summary><div class=\"oe-acc-body\">" + html + "</div></details>";
  }
  // pure payload builder: EVERY schema field -> string value (yesno Y/N, check true/false, empties ""). Exposed for tests.
  function buildAssessPayload(vals) {
    var out = {};
    ASSESS_SCHEMA.forEach(function (sec) { sec.f.forEach(function (f) { out[f.n] = assessGet(vals, f); }); });
    return out;
  }
  // prefill schema values from the server field list (matched by name); missing = default.
  function buildAssessVals(serverFields) {
    var byName = {}; (serverFields || []).forEach(function (f) { if (f && f.name) byName[f.name] = f.value != null ? String(f.value) : ""; });
    var vals = {};
    ASSESS_SCHEMA.forEach(function (sec) { sec.f.forEach(function (f) { vals[f.n] = byName.hasOwnProperty(f.n) ? byName[f.n] : defVal(f.k); }); });
    return vals;
  }

  // ---- voice autofill: SMD_AMBIENT engine field id -> this form's GHIS field name -------------
  // Only fields opd-emr can actually SAVE are mapped; the engine also extracts radio-group findings
  // (LOC, neck stiffness, murmurs, breath sounds, abdomen shape, bowel sounds, dyspnoea, pain, …) that
  // opd-emr omits because their GHIS write-names aren't captured — those are DROPPED, never guessed.
  var OPD_KIND = {}; ASSESS_SCHEMA.forEach(function (sec) { sec.f.forEach(function (f) { OPD_KIND[f.n] = f.k; }); });
  var OPD_LABEL = {}; ASSESS_SCHEMA.forEach(function (sec) { sec.f.forEach(function (f) { OPD_LABEL[f.n] = f.l; }); });
  // The option list of every <select> field, so a spoken value can be snapped to a real option.
  var OPD_OPTS = {}; ASSESS_SCHEMA.forEach(function (sec) { sec.f.forEach(function (f) { if (f.opts && f.opts.length) OPD_OPTS[f.n] = f.opts; }); });
  function fieldLabel(n) { return OPD_LABEL[n] || n; }
  var VOICE_MAP = {
    cc: "Chief_complaints_duration", presentHx: "History_present_illness", pastHx: "History_past_illness",
    treatmentReceived: "val.treatment_received", homeMeds: "home_medications", surgicalHistory: "surgical_history",
    temp: "Temp", bpSys: "BP_SYS", bpDia: "BP_dia", pulse: "Pulse", rr: "respiratory",
    spo2: "spo2", saturation: "spo2", grbs: "grbs", cbg: "grbs", rbs: "grbs",
    pain: "pain_score", painScore: "pain_score",
    pulseRhythm: "pulse_rhythm", genCondition: "general_condition",
    pallor: "pallor", icterus: "icterus", cyanosis: "cyanosis", clubbing: "clubbing",
    oedema: "Oedema", lymphadenopathy: "Lymphadenopathy", rash: "Rash", goitre: "goitre",
    nutrition: "Nutrtion", hydration: "hydration",
    systemicExam: "sys_examination", gcs: "glasgow_scale", cardiacSounds: "cardiac_sound",
    respiratoryExam: "respiratory_exam", cvsExam: "cvs_exam", abdoExam: "per_abdomen_exam", localExam: "local_examination",
    tenderness: "tenderness_yesNo", tendernessDetails: "tenderness_details",
    abdoMass: "palpable_mass_yesNo", abdoMassDetails: "palpable_mass_details",
    provisionalDx: "provisional_diagnosis", ddx: "differential_diagnosis", differentialDiagnosis: "differential_diagnosis",
    managementPlan: "management_plan", advice: "follow_up_advice", lifestyleAdvice: "diet_lifestyle_advice",
    heightCm: "Height", weightKg: "Weight", waistCm: "waist_cm", muacCm: "muac_cm",
    dm: "Diabetes_yesNo", dmDetails: "Diabetes_details",
    htn: "Hypertension_yesNo", htnDetails: "Hypertension_details",
    cardiac: "Cardiac_yesNo", cardiacDetails: "Cardiac_details",
    asthma: "Bronchial_yesNo", asthmaDetails: "Bronchial_details",
    tb: "Tuberculosis_yesNo", tbDetails: "Tuberculosis_details",
    thyroid: "Thyroid_yesNo", thyroidDetails: "Thyroid_details",
    epilepsy: "Epilepsy_yesNo", epilepsyDetails: "Epilepsy_details",
    ckd: "Renal_yesNo", ckdDetails: "Renal_details",
    cld: "Liver_yesNo", cldDetails: "Liver_details",
    cancer: "Cancer_yesNo", cancerDetails: "Cancer_details",
    cva: "Cva_yesNo", cvaDetails: "Cva_details",
    dyslipidemia: "Dyslipidemia_yesNo", dyslipidemiaDetails: "Dyslipidemia_details",
    comorbidsNote: "Others_details",
    familyHistory: "Family_history_yesno", familyDiabetes: "Family_history_diabetics",
    familyHtn: "Family_history_hypertension", familyHeart: "Family_history_Heart",
    familyCancer: "Family_history_cancer", familyTb: "Family_history_TB",
    familyAsthma: "Family_history_asthma", familyDetails: "Family_history_othersdetails",
    lmp: "LMP", immunization: "immunization_status",
    diet: "Diet", sleep: "Sleep",
    allergies: "Known_allergies_details",
    habits: "Habitat_addiction_yesno", habitsDetails: "Habitat_addiction_others",
    alcohol: "Habitat_addiction_alcohol", smoking: "Habitat_addiction_smoking",
    recDrug: "Habitat_addiction_drug", tobacco: "Habitat_addiction_tobacco",
    // ---- 2026-09-20: the rest of the form a doctor actually dictates ---------------------------
    // Every name below is a real ASSESS_SCHEMA field that had NO path from speech: absent from
    // VOICE_MAP, or present here but with no extractor on either side able to produce it. Each is
    // plain text, a yes/no, or a select the coercion above snaps to a real option — nothing numeric
    // is inferred and nothing is filled unless it was said (see the RULES line in _opd-scribe.js).
    priorInvestigations: "val.investigation_desc",
    maritalStatus: "Single_married", childrenCount: "No_of_children", consanguinity: "Consanguinity",
    appetite: "Appetite", bowels: "Bowels", micturition: "Micturition", micturitionDetails: "Mic_abnorml_details",
    familyPsych: "Family_history_psych", familyOther: "Family_history_others",
    menstrualHistory: "menstrual_history_y_n", menstrualDetails: "Others",
    obstetricHistory: "obstetric_history_yes_no", pregnancyComplications: "pregnancy_comlications",
    contraception: "contracception", lactating: "lactating", dysmenorrhoea: "dysmenorrhoea",
    breastFeeding: "breast_feeding", feedingDuration: "feeding_duration",
    cranialNerves: "cranial_nerves", motorSystem: "motor_sys", sensorySystem: "sensory_sys",
    reflexes: "reflexes", plantars: "plantar", gait: "gait", speech: "speech",
    cerebellar: "cerebellar_sign", jvp: "JVP", skin: "skin", entExam: "ENT_exam",
    musculoskeletal: "musculo_skeletal_system", breastExam: "breast_exam",
    teethExam: "teeth_exam", headNeckExam: "head_neck_exam",
    hernialOrifices: "hernial_orifices", hernialOrificesDetails: "hernial_orifices_details",
    genitalExam: "genital", perinealExam: "external_genitilia_perineum", perRectalExam: "examination",
    differentialDx: "differential_diagnosis", referral: "refered_management_plan"
  };
  // Live BMI (kg/m^2) and Mosteller BSA (m^2):
  // BMI = weight / (height/100)^2; BSA = sqrt((height * weight) / 3600). Returns null if either invalid.
  function calcBmiBsa(heightCm, weightKg) {
    var h = parseFloat(heightCm), w = parseFloat(weightKg);
    if (!(h > 30 && h < 260 && w > 1 && w < 400)) return null;
    var hm = h / 100;
    var bmi = Math.round((w / (hm * hm)) * 10) / 10;
    var bsa = Math.round(Math.sqrt((h * w) / 3600) * 100) / 100;
    return { bmi: String(bmi), bsa: String(bsa) };
  }
  function autoComputeBmiBsa() {
    if (!st || !st.assessVals) return;
    var mBmi = calcBmiBsa(st.assessVals.Height, st.assessVals.Weight);
    if (mBmi) {
      st.assessTouched = st.assessTouched || {};
      if (!st.assessTouched.BMI) { st.assessVals.BMI = mBmi.bmi; putVoiceDom("BMI"); }
      if (!st.assessTouched.bsa) { st.assessVals.bsa = mBmi.bsa; putVoiceDom("bsa"); }
    }
  }
  // Alcohol quantification: "60 ml whisky" -> grams of ethanol + WHO standard drinks (10 g each).
  // grams = volume(ml) x ABV x 0.789 (ethanol density). Returns null if volume or drink-type is missing.
  var ALC_ABV = { whisky: .40, whiskey: .40, rum: .40, vodka: .40, brandy: .40, gin: .40, tequila: .40,
    "feni": .30, wine: .12, champagne: .12, beer: .05, toddy: .05, arrack: .35 };
  function alcoholCalc(detail) {
    var s = String(detail || "").toLowerCase();
    var ml = null, m = s.match(/(\d+(?:\.\d+)?)\s*(ml|milli\w*|cc)\b/);
    if (m) ml = parseFloat(m[1]);
    else { m = s.match(/(\d+(?:\.\d+)?)\s*(l|lit\w*)\b/); if (m) ml = parseFloat(m[1]) * 1000; }
    var abv = 0, type = ""; for (var k in ALC_ABV) if (s.indexOf(k) >= 0) { abv = ALC_ABV[k]; type = k; break; }
    if (!ml || !abv) return null;
    // volume of pure alcohol (ml) = ml x ABV; grams = that x 0.79 (ethanol density); 14 g = 1 standard drink.
    var pureMl = ml * abv, grams = pureMl * 0.79, std = grams / 14;
    return { ml: ml, type: type, pureMl: Math.round(pureMl * 10) / 10, grams: Math.round(grams * 10) / 10, std: Math.round(std * 10) / 10 };
  }
  // Doctor-dictated investigation orders ("let's do CBC, LFT, RFT") -> canonical names for the plan.
  // Short acronyms match word-bounded (so "esr" inside a word can't false-trigger); multi-word panels
  // match as substrings. Deterministic + on-device; a draft the doctor reviews before saving.
  var INV_DICT = [
    ["CBC", ["cbc", "cbp", "complete blood count", "full blood count", "fbc", "hemogram", "haemogram"]],
    ["LFT", ["lft", "liver function"]],
    ["RFT", ["rft", "kft", "renal function", "kidney function"]],
    ["Serum electrolytes", ["serum electrolyte", "electrolyte"]],
    ["Blood sugar", ["blood sugar", "rbs", "fbs", "ppbs", "grbs", "fasting sugar", "random sugar"]],
    ["HbA1c", ["hba1c", "glycated"]],
    ["Lipid profile", ["lipid profile", "lipid panel"]],
    ["Thyroid profile", ["tsh", "thyroid profile", "thyroid function"]],
    ["CRP", ["crp", "c reactive protein", "c-reactive"]],
    ["ESR", ["esr"]],
    ["Urine routine", ["urine routine", "urine r/e", "urine microscopy", "urine examination", "urine analysis"]],
    ["Chest X-ray", ["chest x-ray", "chest x ray", "chest xray", "cxr", "chest radiograph"]],
    ["ECG", ["ecg", "ekg", "electrocardiogram"]],
    ["2D Echo", ["2d echo", "echocardiogram", "echocardiography"]],
    ["USG abdomen", ["usg abdomen", "ultrasound abdomen", "abdominal ultrasound", "abdomen sonography"]],
    ["Blood culture", ["blood culture"]],
    ["Urine culture", ["urine culture"]],
    ["D-dimer", ["d-dimer", "d dimer"]],
    ["Troponin", ["troponin", "trop t", "trop i"]],
    ["ABG", ["abg", "arterial blood gas"]],
    ["PT/INR", ["pt inr", "pt/inr", "prothrombin", "inr"]],
    ["Peripheral smear", ["peripheral smear", "peripheral blood smear"]],
    ["Dengue serology", ["dengue", "ns1"]],
    ["Widal", ["widal"]],
    ["CT scan", ["ct scan", "ct brain", "ct head", "cect", "hrct"]],
    ["MRI", ["mri"]]
  ];
  function detectInvestigations(text) {
    var s = " " + String(text || "").toLowerCase().replace(/[^a-z0-9/ -]+/g, " ") + " ";
    var out = [], seen = {};
    INV_DICT.forEach(function (row) {
      var canon = row[0], al = row[1];
      for (var i = 0; i < al.length; i++) {
        var a = al[i], hit;
        if (/^[a-z0-9/]{1,5}$/.test(a)) hit = new RegExp("(^| )" + a.replace(/\//g, "[/ ]") + "( |$)").test(s);   // short acronym: word-bounded
        else hit = s.indexOf(a) >= 0;
        if (hit) { if (!seen[canon]) { out.push(canon); seen[canon] = 1; } break; }
      }
    });
    return out;
  }
  // PURE: map a spoken/extracted value onto one of a select's own option strings, or "" for no match.
  // Exact (case/punctuation-insensitive) first; then a UNIQUE option that starts with what was said or
  // contains it as a whole word, so "Sick" reaches "Sick / Poor" and "non consanguineous" reaches
  // "Non-consanguineous". Two candidates = ambiguous = nothing. Exposed for tests.
  function _snapOption(opts, value) {
    var s = String(value == null ? "" : value).trim(); if (!s) return "";
    function nrm(x) { return String(x == null ? "" : x).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
    var want = nrm(s), i, o;
    if (!want) return "";
    for (i = 0; i < opts.length; i++) { if (opts[i] && nrm(opts[i]) === want) return opts[i]; }
    var hit = "", n = 0;
    for (i = 0; i < opts.length; i++) {
      o = nrm(opts[i]); if (!o) continue;
      if (o.indexOf(want + " ") === 0 || (" " + o + " ").indexOf(" " + want + " ") >= 0) { hit = opts[i]; n++; }
    }
    return n === 1 ? hit : "";
  }
  // coerce the engine's value to this form's wire value for the target field kind. null = don't set.
  function voiceCoerce(name, value) {
    var k = OPD_KIND[name];
    if (k === "check") return (value === true || value === "true" || value === "Yes" || value === "Y") ? "true"
      : (value === false || value === "false" || value === "No" || value === "N") ? "false" : null;
    if (k === "yesno") return (value === "Yes" || value === true || value === "Y") ? "Y"
      : (value === "No" || value === false || value === "N") ? "N" : null;
    // A <select> only holds one of its own option strings: putVoiceDom assigns el.value, and a browser
    // silently DROPS a value no <option> carries. So "vegetarian" for Diet, or "sick" for General
    // condition, used to blank the field instead of filling it — the extractor had said the right
    // thing and the form showed nothing. Snap to a real option; a value that matches none, or more
    // than one, sets NOTHING (an absent statement must leave the field empty — never a guess).
    if (k === "select" && OPD_OPTS[name]) { var picked = _snapOption(OPD_OPTS[name], value); return picked || null; }
    // null = don't set. Treat empty/whitespace as "no value" too, so a later empty extraction can't
    // silently BLANK a field the doctor already voice-filled (voice writes aren't marked 'touched').
    if (value == null) return null;
    var s = String(value); return s.trim() ? s : null;
  }
  // PURE: fold SMD_AMBIENT updates into assessVals. Skips map-gated (patient-speech) + doctor-edited
  // fields (conflict, never overwrite) + unmapped engine findings. Exposed for tests. No DOM.
  function _voiceMerge(assessVals, touched, updates) {
    var out = {}, k; assessVals = assessVals || {}; touched = touched || {};
    for (k in assessVals) if (assessVals.hasOwnProperty(k)) out[k] = assessVals[k];
    var filled = [], dropped = [], conflicts = [];
    (updates || []).forEach(function (u) {
      if (!u || u.applied === false) return;                 // map-level gate (e.g. patient-reported)
      var name = VOICE_MAP[u.field];
      if (!name) { dropped.push(u.field); return; }           // engine finding opd-emr can't save
      if (touched[name]) { conflicts.push({ name: name, incoming: u.value }); return; }  // manual edit wins
      var wire = voiceCoerce(name, u.value);
      if (wire == null) return;
      out[name] = wire; filled.push(name);
    });
    if (out.Height && out.Weight) {
      var b = calcBmiBsa(out.Height, out.Weight);
      if (b) {
        if (!touched.BMI && !out.BMI) { out.BMI = b.bmi; filled.push("BMI"); }
        if (!touched.bsa && !out.bsa) { out.bsa = b.bsa; filled.push("bsa"); }
      }
    }
    return { vals: out, filled: filled, dropped: dropped, conflicts: conflicts };
  }

  // ---- voice history inference: comorbidities + home drugs said in the consult -----------------------
  // The cloud draft sometimes leaves the Y/N tick-boxes empty even when the doctor said "known diabetic on
  // metformin". This on-device pass reads the English transcript and ticks the matching comorbidity, writes
  // its details and the current medicines. Conservative: a denied condition is never ticked, a drug the
  // doctor is STARTING today is not history, nothing is overwritten that already has a value, and it only
  // ever fills the Y/N + details + medicines fields (vitals stay with the deterministic extractor).
  var HX_CONDS = [
    { id: "dm", n: /\b(diabet\w*|dm|t2dm|t1dm|type\s*(?:2|ii|two|1|i|one)\s*(?:dm|diabetes)|sugar\s+(?:patient|problem|disease)|k\/?c\/?o\s+dm)\b/,
      d: /\b(metformin|glimepiride|gliclazide|glipizide|glibenclamide|insulin|glargine|lantus|mixtard|actrapid|sitagliptin|vildagliptin|teneligliptin|linagliptin|saxagliptin|dapagliflozin|empagliflozin|canagliflozin|pioglitazone|voglibose|acarbose|semaglutide|liraglutide|dulaglutide|glycomet|amaryl|janumet|galvus)\b/ },
    { id: "htn", n: /\b(hypertensi\w*|htn|high\s+(?:bp|blood\s+pressure)|k\/?c\/?o\s+htn)\b/,
      d: /\b(telmisartan|amlodipine|losartan|olmesartan|valsartan|candesartan|irbesartan|enalapril|ramipril|lisinopril|perindopril|hydrochlorothiazide|chlorthalidone|indapamide|nifedipine|cilnidipine|telma|amlong|prazosin)\b/ },
    { id: "cardiac", n: /\b(coronary|cad|ihd|ischemic\s+heart|ischaemic\s+heart|heart\s+attack|myocardial\s+infarction|stent|angioplasty|cabg|bypass\s+surgery|heart\s+failure|chf|cardiomyopathy|atrial\s+fibrillation|afib|rheumatic\s+heart|valvular)\b/,
      d: /\b(clopidogrel|ticagrelor|prasugrel|sacubitril|isosorbide|digoxin|ivabradine|ranolazine)\b/ },
    { id: "asthma", n: /\b(asthma|asthmatic|copd|chronic\s+obstructive)\b/,
      d: /\b(salbutamol|levosalbutamol|formoterol|budesonide|tiotropium|montelukast|seroflo|foracort|ipratropium)\b/ },
    { id: "tb", n: /\b(tuberculosis|tb|koch'?s?|pulmonary\s+tb)\b/,
      d: /\b(rifampicin|rifampin|isoniazid|ethambutol|pyrazinamide|akt|att|anti[\s-]*tubercular)\b/ },
    { id: "thyroid", n: /\b(thyroid|hypothyroid\w*|hyperthyroid\w*|graves)\b/,
      d: /\b(thyroxine|levothyroxine|eltroxin|thyronorm|carbimazole|neomercazole|methimazole)\b/ },
    { id: "epilepsy", n: /\b(epilep\w*|seizure\s+disorder)\b/,
      d: /\b(phenytoin|levetiracetam|valpro\w*|carbamazepine|lamotrigine|oxcarbazepine|topiramate|eptoin|levipil|anti[\s-]*epileptic)\b/ },
    { id: "ckd", n: /\b(ckd|chronic\s+kidney|chronic\s+renal|renal\s+failure|kidney\s+failure|dialysis)\b/, d: null },
    { id: "cld", n: /\b(cirrhosis|chronic\s+liver|hepatitis\s*[bc]|liver\s+disease|hbsag\s+positive)\b/, d: null },
    { id: "cancer", n: /\b(cancer|carcinoma|malignan\w*|lymphoma|leuk(?:a)?emia|myeloma|sarcoma|chemotherapy|chemo)\b/, d: null },
    { id: "cva", n: /\b(stroke|cva|hemiplegia|hemiparesis|paralytic\s+attack|cerebrovascular)\b/, d: null },
    { id: "dyslipidemia", n: /\b(dyslipid\w*|hypercholesterol\w*|high\s+cholesterol|hyperlipid\w*)\b/,
      d: /\b(atorvastatin|rosuvastatin|simvastatin|fenofibrate|ezetimibe|statin)\b/ }
  ];
  var HX_DRUGS = /\b(metformin|glimepiride|gliclazide|glipizide|insulin|sitagliptin|vildagliptin|teneligliptin|dapagliflozin|empagliflozin|pioglitazone|telmisartan|amlodipine|losartan|olmesartan|enalapril|ramipril|atenolol|metoprolol|bisoprolol|carvedilol|hydrochlorothiazide|chlorthalidone|nifedipine|atorvastatin|rosuvastatin|clopidogrel|aspirin|ecosprin|warfarin|apixaban|rivaroxaban|thyroxine|levothyroxine|salbutamol|montelukast|phenytoin|levetiracetam|valproate|carbamazepine|prednisolone|omeprazole|pantoprazole|furosemide|spironolactone|allopurinol|febuxostat|paracetamol|diclofenac|tamsulosin|finasteride|folic\s+acid)\b/g;
  var HX_NEG = /\b(no|not|non|denies|denied|without|nil|negative|never|neither|rule[sd]?\s+out)\b/;
  var HX_START = /\b(start|starting|started|restart\w*|prescrib\w*|advis\w*|add|adding|give|giving|put\s+(?:him|her|them)\s+on|initiat\w*|we\s+will|i\s+will|let'?s|plan|syp|tab\.?\s+to)\b/;
  function _hxSentences(text) {
    return String(text || "").replace(/\s+/g, " ").split(/(?<=[.;?!])\s+|\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  // Is the match at index i inside a negated stretch? Looks back to the sentence start or a " but ".
  function _hxNegated(sent, i) {
    var back = sent.slice(Math.max(0, i - 80), i), cut = Math.max(back.lastIndexOf(" but "), back.lastIndexOf(" however "), back.lastIndexOf(" and has "), back.lastIndexOf(" also has "));
    if (cut >= 0) back = back.slice(cut + 1);
    // "no fever, known diabetic": the comma ends the denial. "no diabetes, hypertension": a bare list
    // item right after the comma carries the denial on.
    var segs = back.split(","), k = segs.length - 1;
    while (k > 0 && /^\s*(?:(?:or|and|nor)\s+)?(?:[a-z\/\-]+\s*){0,3}$/.test(segs[k]) && !/\b(known|has|have|had|on|taking|history|c\/o|k\/c\/o)\b/.test(segs[k])) k--;
    return HX_NEG.test(segs.slice(k).join(","));
  }
  function _hxDrugLine(sent, m) {
    var tail = sent.slice(m.index + m[0].length, m.index + m[0].length + 40);
    var dose = tail.match(/^\s*(\d+(?:\.\d+)?\s*(?:mg|mcg|g|units?|iu|ml)?)?\s*(od|bd|bid|tds|tid|qid|hs|once\s+(?:a\s+)?day|once\s+daily|twice\s+(?:a\s+)?day|twice\s+daily|thrice\s+(?:a\s+)?day|daily|at\s+night|morning|sos)?/i);
    var name = m[0].charAt(0).toUpperCase() + m[0].slice(1).toLowerCase();
    var bits = dose ? [dose[1], dose[2]].filter(function (x) { return x && x.trim(); }).map(function (x) { return x.trim(); }) : [];
    return (name + (bits.length ? " " + bits.join(" ") : "")).replace(/\s+/g, " ");
  }
  // PURE. Returns [{field, value, applied}] in the VOICE_MAP key space (dm, dmDetails, homeMeds ...).
  // `vals` is the current assessVals, used so a value already on the form is never overwritten.
  function _inferHistory(text, vals) {
    vals = vals || {}; var out = [], seen = {}, meds = [], medSeen = {};
    var sents = _hxSentences(text);
    function put(field, value) { if (!seen[field]) { seen[field] = 1; out.push({ field: field, value: value, applied: true }); } }
    sents.forEach(function (sent) {
      var low = sent.toLowerCase(), starting = HX_START.test(low);
      HX_CONDS.forEach(function (c) {
        var yn = VOICE_MAP[c.id], det = VOICE_MAP[c.id + "Details"];
        if (!yn || vals[yn] === "Y" && !det) return;
        var nm = c.n.exec(low), hit = false, neg = false, drug = null;
        if (nm) { neg = _hxNegated(low, nm.index); hit = !neg; }
        if (!hit && !neg && c.d && !starting) { drug = c.d.exec(low); if (drug && !_hxNegated(low, drug.index)) hit = true; }
        if (neg && vals[yn] !== "Y" && !seen[c.id]) { if (!vals[yn]) put(c.id, "No"); return; }
        if (!hit) return;
        if (vals[yn] !== "Y") { seen[c.id] = 1; out = out.filter(function (u) { return u.field !== c.id; }); out.push({ field: c.id, value: "Yes", applied: true }); }
        var dkey = c.id + "Details";
        if (det && !vals[det] && !seen[dkey]) put(dkey, sent.length > 220 ? sent.slice(0, 217) + "..." : sent);
      });
      // Home medicines said in a history sentence (not ones the doctor is prescribing now).
      if (!starting) {
        var re = new RegExp(HX_DRUGS.source, "g"), m;
        while ((m = re.exec(low))) {
          if (_hxNegated(low, m.index)) continue;
          var line = _hxDrugLine(low, m), key = m[0].toLowerCase();
          if (!medSeen[key]) { medSeen[key] = 1; meds.push(line); }
        }
      }
    });
    if (meds.length && !vals.home_medications) out.push({ field: "homeMeds", value: meds.join(", "), applied: true });
    return out;
  }
  function applyInferredHistory(text) {
    if (!text || !st || !st.assessVals) return;
    try { applyVoice({ updates: _inferHistory(text, st.assessVals) }); } catch (e) {}
  }

  // Ambient consultation control bar (shown only when the ambient engine is loaded): start/pause/stop
  // the whole-visit voice consultation, elapsed timer, the language toggle, and a live "filled N ·
  // N suggestions" readout once a refine pass has landed. Nothing is saved until the doctor taps Save
  // to GHIS (fields) or Accept (suggestions) — this bar only ever starts/stops capture.
  function fmtElapsed(ms) { var s = Math.max(0, Math.floor((ms || 0) / 1000)), m = Math.floor(s / 60); s = s % 60; return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; }
  // "Voice Consult" panel — a glowing mic orb (breathes while listening), a live transcript box so
  // the clinician sees words land in real time, language toggle, and pause/stop + a fill readout.
  // Only ever starts/stops capture; nothing is written until Save to GHIS / Accept.
  function consultBar(st) {
    if (!G.SMD_AMBIENT) return "";
    var on = !!st.voiceOn, paused = !!st.voicePaused, processing = !!st.voiceProcessing, lang = st.voiceLang || "auto";
    function lb(v, t) { return '<button class="oe-vc-lang' + (lang === v ? " on" : "") + '" data-oe-act="vlang:' + v + '" aria-pressed="' + (lang === v) + '">' + t + "</button>"; }
    var langs = '<div class="oe-vc-langs">' + lb("auto", "Auto") + lb("en", "EN") + lb("te", "తె") + "</div>";
    var langChip = { auto: "AUTO", en: "EN", te: "TE" }[lang] || "AUTO";
    var tx = st.voiceTranscript || "";
    // "Clinical notes" box = the WHOLE consult transcript, A-to-Z. Persistent: stays below the mic
    // while listening AND after Stop. `edit` (after Stop) makes it an editable textarea with a
    // Copy + "Save to Present history" toolbar so the doctor can correct + keep the note.
    // Q&A view: best-effort Doctor/Patient turns (SMD_DIARIZE), display-only, never touches the EMR.
    // Prefers the English translation (voiceTranscriptEn) where cues are clearest; falls back to raw.
    function qaHtml() {
      var src = st.voiceTranscriptEn || tx;
      // Flag ON + scribe-speaker present: its labelling (which can answer "unknown") replaces the
      // wording-only SMD_DIARIZE guess and adds the one-tap correction. Either missing falls straight
      // back to the previous behaviour.
      if (scribeClinicalOn() && src) {
        var sturns = _speakerTurns(src, st.scribeSpeakerFix);
        if (sturns && sturns.length) return speakerQaHtml(sturns);
      }
      var turns = (G.SMD_DIARIZE && G.SMD_DIARIZE.toQA && src) ? G.SMD_DIARIZE.toQA(src) : [];
      if (!turns.length) return '<div class="oe-vc-box"><div class="oe-vc-tx"><span class="oe-vc-ph">The Q&amp;A view appears once there is some back-and-forth to label.</span></div></div>';
      return '<div class="oe-vc-qa">' + turns.map(function (t) {
        return '<div class="oe-vc-turn ' + (t.speaker === "doctor" ? "dr" : "pt") + '"><span class="oe-vc-who">' + (t.speaker === "doctor" ? "Doctor" : "Patient") + "</span>" + esc(t.text) + "</div>";
      }).join("") + '<div class="oe-vc-qa-note">' + ms("info") + "Auto-labelled from the conversation - may be imperfect. Never changes an EMR field.</div></div>";
    }
    // Bilingual view: the LLM's English translation on top, the ORIGINAL spoken script (e.g. Telugu)
    // below it. Shown once refine has produced voiceTranscriptEn; during live dictation only the raw
    // original exists, so it shows that. The EMR complaint is still extracted in English by the LLM.
    var txEn = (st.voiceTranscriptEn || "").trim();
    function bilingualTx() {
      if (txEn && txEn !== tx.trim()) return '<div class="oe-vc-tx-en">' + esc(txEn) + "</div>" +
        '<div class="oe-vc-tx-orig"><span class="oe-vc-orig-lbl">' + ms("translate") + "Spoken (original)</span>" + esc(tx) + "</div>";
      return esc(tx);
    }
    function notesBox(live, edit) {
      var qa = st.notesView === "qa";
      var tog = tx ? '<span class="oe-vc-vtog">' +
        '<button class="oe-vc-vt' + (qa ? "" : " on") + '" data-oe-act="notes-view:raw">Raw</button>' +
        '<button class="oe-vc-vt' + (qa ? " on" : "") + '" data-oe-act="notes-view:qa">Q&amp;A</button></span>' : "";
      var acts = tx ? '<span class="oe-vc-notes-acts">' +
        (edit ? '<button class="oe-vc-nbtn" data-oe-act="notes-copy" aria-label="Copy VoiceNote">' + ms("content_copy") + "Copy</button>" +
                '<button class="oe-vc-nbtn primary" data-oe-act="notes-save" aria-label="Save transcript to Present history">' + ms("save") + "Save transcript</button>" : "") +
        '<button class="oe-vc-nbtn danger" data-oe-act="notes-clear" aria-label="Clear VoiceNote">' + ms("delete") + "Clear</button></span>" : "";
      // Item 13b: a doctor must never mistake a no-network on-device draft for the full-quality
      // cloud one, so it carries a plain-English badge wherever the note itself is shown.
      var offlineTag = st.scribeOfflineDraft ? '<span class="oe-tag oe-review" title="No internet connection - MaiK drafted this note on your phone instead of MaiK Cloud. Check it carefully.">Drafted on this phone</span>' : "";
      var head = '<div class="oe-vc-notes-h">' + ms("clinical_notes") + "<span>VoiceNote</span>" + offlineTag + tog + acts + "</div>";
      var body = qa ? qaHtml()
        : edit ? ((txEn && txEn !== tx.trim() ? '<div class="oe-vc-tx-en ro">' + esc(txEn) + "</div>" : "") +
                  '<textarea class="oe-vc-edit" id="oeNotesEdit" data-oe-inp="notes" placeholder="Your words will appear here as you speak…">' + esc(tx) + "</textarea>")
        : '<div class="oe-vc-box' + (live ? " live" : "") + '"><div class="oe-vc-tx" id="oeTranscript">' +
          (tx ? bilingualTx() : '<span class="oe-vc-ph">Your words will appear here as you speak…</span>') + "</div></div>";
      return '<div class="oe-vc-notes">' + head + body + "</div>";
    }
    // Dictated investigations as removable chips (source of truth = st.dictatedInv). Tap x to drop it
    // (also strips its line from the Management plan); tap the order glyph to place it in GHIS.
    function invChips() {
      var list = st.dictatedInv || []; if (!list.length) return "";
      var canOrder = !usesLocal(st.source) && !st.noStore;   // GHIS ordering only; local/shared/decision-support have no server to order against
      return '<div class="oe-vc-orders"><div class="oe-vc-orders-h">' + ms("science") + "<span>Investigations advised</span></div><div class=\"oe-vc-chips\">" +
        list.map(function (nm, i) {
          return '<span class="oe-vc-chip2">' + esc(nm) +
            (canOrder ? '<button class="oe-vc-chiporder" data-oe-act="ivorder:' + i + '" title="Order in ' + esc(emrLabel()) + '" aria-label="Order ' + esc(nm) + ' in ' + esc(emrLabel()) + '">' + ms("send") + "</button>" : "") +
            '<button class="oe-vc-chipx" data-oe-act="ivx:' + i + '" title="Remove" aria-label="Remove ' + esc(nm) + '">' + ms("close") + "</button></span>";
        }).join("") + "</div></div>";
    }
    var txBox = notesBox(true);

    // PROCESSING (after Stop) — the last chunk is still transcribing + notes are drafting on-device.
    if (processing) {
      return '<div class="oe-vc processing">' +
        '<div class="oe-vc-head"><span class="oe-vc-eyebrow proc">MaiK Scribe</span></div>' +
        '<div class="oe-vc-procwrap"><span class="oe-vc-spin"></span>' +
          '<div class="oe-vc-proctext"><b>Finishing your dictation…</b><span>Transcribing the last part and drafting notes.</span></div></div>' +
        '<div class="oe-vc-shimmer"><i></i></div>' +
        invChips() +
        (tx ? notesBox(false) : "") +
      "</div>";
    }

    // OFF (idle) — invite to start.
    if (!on) {
      return '<div class="oe-vc idle">' +
        '<div class="oe-vc-head"><span class="oe-vc-eyebrow">MaiK Scribe</span>' + langs + "</div>" + specialtyPicker() + voiceModelPicker() +
        '<button class="oe-vc-orb" data-oe-act="voice-toggle" aria-label="Start MaiK Scribe"><span class="oe-vc-aura"></span><span class="oe-vc-aura d2"></span>' + ms("mic", true) + "</button>" +
        '<div class="oe-vc-status">' + (tx ? "MaiK Scribe completed" : "Start MaiK Scribe") + "</div>" +
        invChips() +
        (tx ? notesBox(false, true) : "") +
        '<div class="oe-vc-sub">Listen &amp; document</div>' +
        '<div class="oe-vc-priv">' + ms("lock") + "<span>Processed on this phone only. Never recorded, saved, or sent to the cloud. Please let the patient know you are taking voice notes.</span></div>" +
      "</div>";
    }

    // ON (listening / paused) — Stitch-style pill + breathing orb + live transcript.
    var bar = '<div class="oe-vc-bar">' +
        '<span class="oe-vc-live"><span class="oe-vc-dot' + (paused ? " paused" : "") + '"></span>' +
          '<span class="oe-vc-livetxt">' + (paused ? "MaiK Scribe paused" : "MaiK Scribe is listening") + "</span></span>" +
        '<span class="oe-vc-meta"><span class="oe-vc-timer" id="oeElapsed">' + esc(fmtElapsed((st._now || now()) - (st.voiceStartedAt || now()))) + "</span>" +
          '<span class="oe-vc-chip" id="oeVcModel" title="On-device model in use">' + esc(st.voiceModel || langChip) + "</span></span>" +
        '<span class="oe-vc-acts">' +
          '<button class="oe-vc-ic" data-oe-act="voice-pause" aria-label="' + (paused ? "Resume" : "Pause") + '">' + ms(paused ? "play_arrow" : "pause") + "</button>" +
          '<button class="oe-vc-ic stop" data-oe-act="voice-stop" aria-label="Stop">' + ms("stop") + "</button></span></div>";
    var readout = (st.scribeStats && st.scribeStats.filled) ? '<div class="oe-vc-readout"><span class="oe-vc-dot ok"></span>' + st.scribeStats.filled + " field" + (st.scribeStats.filled === 1 ? "" : "s") + " filled</div>" : "";
    return '<div class="oe-vc ' + (paused ? "paused" : "listening") + ' on">' + bar +
      '<button class="oe-vc-orb" data-oe-act="voice-pause" aria-label="' + (paused ? "Resume dictation" : "Pause dictation") + '"><span class="oe-vc-aura"></span><span class="oe-vc-aura d2"></span>' + ms("mic", true) + "</button>" +
      '<div class="oe-vc-status2" id="oeVoiceStatus" aria-live="polite" aria-atomic="true">' + esc(paused ? "MaiK Scribe paused" : (st.voiceStatus || "MaiK Scribe is listening")) + "</div>" +
      (paused ? "" : '<div class="oe-vc-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>') +
      txBox + invChips() + readout + langs + voiceModelPicker() +
      '<div class="oe-vc-priv sm">' + ms("lock") + "<span>On-device · not saved or sent to the cloud</span></div>" +
    "</div>";
  }
  function now() { try { return Date.now(); } catch (e) { return 0; } }

  // ---- AI suggestions panel (review-first: Dx / differential / investigations from a refine pass).
  // Nothing here is written to the EMR or an order until the doctor taps Accept on that specific row.
  // One suggestion row: text column (name + optional score chip + optional why) on the left, a compact
  // top-aligned Accept on the right. opts = { label, score, why, accepted }.
  function scribeRow(kind, idx, opts) {
    opts = opts || {};
    return '<div class="oe-ai-row">' +
      '<div class="oe-ai-main"><div class="oe-ai-label">' + esc(opts.label) +
        (opts.score != null ? '<span class="oe-ai-score">' + Math.round(opts.score) + "</span>" : "") + "</div>" +
        (opts.why ? '<div class="oe-ai-why">' + esc(opts.why) + "</div>" : "") +
        (opts.cite ? '<div class="oe-ai-cite" style="font-size:11px;color:#5a7184;margin-top:2px;display:flex;align-items:center;gap:4px">' + ms("menu_book") + esc(opts.cite) + "</div>" : "") + "</div>" +   // Explainable MaiK: guideline/source
      (opts.accepted ? '<span class="oe-ai-added">' + ms("check") + "Added</span>"
        : '<button class="oe-ai-accept" data-oe-act="scribe-accept:' + kind + ":" + idx + '">' + ms("add") + "Accept</button>") +
      "</div>";
  }
  // A suggestion group: header (with an optional "Accept all" for sections where accepting every row is
  // meaningful — investigations, treatment, corrections; NOT the differential or the single provisional).
  function aiGroup(title, rowsHtml, acceptAllKind, count) {
    return '<div class="oe-ai-group"><div class="oe-ai-ghead"><h4>' + title + "</h4>" +
      (acceptAllKind && count > 1 ? '<button class="oe-ai-acceptall" data-oe-act="scribe-acceptall:' + acceptAllKind + '">' + ms("done_all") + "Accept all</button>" : "") +
      "</div>" + rowsHtml + "</div>";
  }
  function correctionLabel(c) { return c.type === "spelling" ? ('Spelling: "' + c.from + '" to "' + c.to + '"') : c.issue; }
  function correctionSub(c) {
    if (c.type === "spelling") return "in " + fieldLabel(c.field);
    return "Move to " + fieldLabel(c.targetField) + ': "' + String(c.from).replace(/\n/g, " / ").slice(0, 60) + '"';
  }
  function suggestionsPanel(st) {
    var s = st.scribeSuggestions; if (!s) return "";
    var body = "";
    // Must-not-miss red flags first — surfaced only, never accepted or written to the chart.
    if (s.redFlags && s.redFlags.length) {
      body += '<div class="oe-ai-redflags">' + ms("warning") + "<div><b>Must-not-miss red flags</b><ul>" +
        s.redFlags.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul></div></div>";
    }
    // smd_calib: not enough information for a working diagnosis at all
    if (s.insufficient) body += '<div class="oe-ai-lowconf" style="font:500 12.5px/1.45 system-ui;padding:9px 11px;border-radius:8px;margin:2px 0 8px;background:#f1f5f9;color:#334155;display:flex;gap:6px;align-items:flex-start">' + ms("help") +
      "<span><b>Not enough information for a working diagnosis yet.</b> The list below is only what these findings are compatible with; no treatment is suggested." +
      ((s.nextFindings && s.nextFindings.length) ? " Most useful next: " + esc(s.nextFindings.slice(0, 5).join(", ")) + "." : "") + "</span></div>";
    // Never-guess: when the top possibilities are genuinely close, say so instead of presenting a confident dx.
    if (s.lowConfidence) body += '<div class="oe-ai-lowconf" style="font:500 12.5px/1.45 system-ui;padding:9px 11px;border-radius:8px;margin:2px 0 8px;background:#fff8e1;color:#7a5b00;display:flex;gap:6px;align-items:flex-start">' + ms("help") + "<span>MaiK is not confident here: the leading possibilities are close. Treat this as a checklist, not an answer; add discriminating findings (exam, labs) to narrow it.</span></div>";
    if (s.provisionalDx) body += aiGroup("Provisional diagnosis", scribeRow("dx", 0, { label: s.provisionalDx, why: s.provisionalWhy, accepted: !!s.acceptedDx }), null, 1);
    if (s.ddx && s.ddx.length) body += aiGroup("Differential", s.ddx.map(function (d, i) { return scribeRow("ddx", i, { label: d.label, score: d.score, why: d.why, accepted: !!(s.acceptedDdx && s.acceptedDdx[i]) }); }).join(""), null, s.ddx.length);
    if (s.investigations && s.investigations.length) body += aiGroup("Investigations to consider", s.investigations.map(function (d, i) { return scribeRow("inv", i, { label: d.label, accepted: !!(s.acceptedInv && s.acceptedInv[i]) }); }).join(""), "inv", s.investigations.length);
    if (s.treatment && s.treatment.length) body += aiGroup("Management / Treatment", s.treatment.map(function (d, i) { return scribeRow("rx", i, { label: d.label, cite: d.cite, accepted: !!(s.acceptedRx && s.acceptedRx[i]) }); }).join(""), "rx", s.treatment.length);
    if (s.corrections && s.corrections.length) body += aiGroup("EMR corrections", s.corrections.map(function (c, i) { return scribeRow("fix", i, { label: correctionLabel(c), why: correctionSub(c), accepted: !!(s.acceptedFix && s.acceptedFix[i]) }); }).join(""), null, s.corrections.length);
    if (!body) return "";
    // Pro (Vertex) upgrade: offer a deeper LLM differential (explicit tap = consent to send the note).
    var pro = (G.SMD_AI && G.SMD_AI.extract && s.source !== "pro")
      ? '<button class="oe-maik-pro" data-oe-act="assess-maik-pro"' + (st.maikProBusy ? " disabled" : "") + ">" + ms(st.maikProBusy ? "hourglass_top" : "auto_awesome") +
        "<span>" + (st.maikProBusy ? "MaiK Pro is thinking" : "Deepen with MaiK Pro") + "<span class=\"oe-maik-pro-note\">" + (st.maikProBusy ? "sending the note to AI" : "sends the note (no name / MR) to AI") + "</span></span></button>"
      : "";
    return '<section class="oe-ai-panel' + (st.scribeAnim ? " smd-in" : "") + '"><h3 class="oe-h3">' + ms("auto_awesome") + "MaiK suggestions" +
      (s.source === "pro" ? '<span class="oe-tag oe-pro">MaiK Pro</span>' : "") +
      '<span class="oe-tag oe-review">Review before use</span></h3>' + body + pro +
      '<div class="oe-ai-disc">' + ms("info") +
      "<span>Decision support only. Provisional and advisory; not a substitute for clinical judgement. Nothing is saved until you Accept and Save. Verify doses, contraindications and local protocol.</span></div>" +
      "</section>";
  }

  // ---- Item 14: one-screen post-consult review ---------------------------------------------------
  // Every field MaiK Scribe filled this consult, in one place: which ones the doctor has since edited
  // ("changed"), which the (optional, feature-detected) server grounding says the transcript does not
  // support ("not found in the recording" - never bulk-accepted), a per-row Accept/Edit/Remove, and a
  // bulk "Accept all confirmed" over only the rows that ARE grounded. Nothing here writes to GHIS -
  // that still needs the doctor's own Save tap; this is a fast visual double-check of what already
  // landed in the form via live dictation (item 12), not a second write path.
  //
  // PURE: build one row per scribe-filled field. `filled` = field names in first-fill order
  // (st.scribeFilledFields); `vals`/`touched` = the live assessment state; `ground` = the OPTIONAL
  // server signal { ungroundedFields?: string[], sources?: {field: falsy|truthy|{supported}} } that
  // another agent may add to the opd-scribe extract - feature-detected field by field. Absence of
  // Complete absence of `ground` (the server sent neither signal at all) means "unknown support",
  // which renders with NO badge (never assume unsupported just because nobody said so yet). Exposed
  // for tests; no DOM.
  //
  // Server contract as actually shipped (functions/api/ai/_opd-scribe.js, Task 6): `sources` is a map
  // {emrFieldKey: "<verbatim transcript sentence>"} the model is instructed to populate for EVERY
  // emrFields key it fills ("if you cannot point to a supporting sentence, do not populate the
  // field") — so once a `sources` map is present at all, a filled field missing FROM it is itself the
  // ungrounded signal, not an unknown one. `verifySources()` (same file) additionally fuzzy-matches
  // each cited sentence against the transcript and returns `{grounded, ungrounded}` field-key arrays;
  // that check is not wired into the HTTP response yet, so `ground.ungroundedFields`/`ground.ungrounded`
  // is read defensively for whenever it is, without this file re-implementing the fuzzy match itself.
  function _buildReviewRows(filled, vals, touched, ground) {
    vals = vals || {}; touched = touched || {};
    var ungrounded = {};
    (ground && (ground.ungroundedFields || ground.ungrounded) || []).forEach(function (f) { ungrounded[f] = true; });
    var sources = (ground && ground.sources) || null;
    function supported(name) {
      if (ungrounded[name]) return false;
      if (sources) {
        if (!Object.prototype.hasOwnProperty.call(sources, name)) return false;   // sources map exists but has no citation for this field
        var s = sources[name];
        if (s === false || s == null || s === "") return false;
        if (typeof s === "object" && !Array.isArray(s) && s.supported === false) return false;
        if (Array.isArray(s) && !s.length) return false;
        return true;
      }
      return null;   // no grounding signal at all -- unknown, not unsupported
    }
    var seen = {}, rows = [];
    (filled || []).forEach(function (name) {
      if (seen[name]) return; seen[name] = 1;
      var val = vals[name];
      if (val == null || val === "") return;             // scribe fill was since cleared -- nothing to review
      rows.push({ field: name, label: fieldLabel(name), value: val, changed: !!touched[name], supported: supported(name) });
    });
    return rows;
  }
  function reviewRow(r) {
    var val = String(r.value == null ? "" : r.value).replace(/\s+/g, " ").trim();
    if (val.length > 90) val = val.slice(0, 90) + "…";
    var badges = (r.changed ? '<span class="oe-rev-changed">' + ms("edit") + "Changed</span>" : "") +
      (r.supported === false ? '<span class="oe-rev-badge">' + ms("help") + "Not found in the recording</span>" : "");
    var right;
    if (r.status) {
      var word = r.status === "rejected" ? "Removed" : r.status === "edited" ? "Edited" : "Confirmed";
      right = '<span class="oe-ai-added">' + ms(r.status === "rejected" ? "close" : "check") + word + "</span>";
    } else {
      right = '<span class="oe-rev-acts">' +
        '<button class="oe-rev-icbtn" data-oe-act="scribe-review-edit:' + esc(r.field) + '" aria-label="Edit ' + esc(r.label) + '">' + ms("edit") + "</button>" +
        '<button class="oe-rev-icbtn danger" data-oe-act="scribe-review-reject:' + esc(r.field) + '" aria-label="Remove ' + esc(r.label) + '">' + ms("close") + "</button>" +
        '<button class="oe-ai-accept" data-oe-act="scribe-review-accept:' + esc(r.field) + '">' + ms("check") + "Accept</button></span>";
    }
    return '<div class="oe-ai-row"><div class="oe-ai-main"><div class="oe-ai-label">' + esc(r.label) + badges + "</div>" +
      '<div class="oe-ai-why">' + (val ? esc(val) : "(blank)") + "</div></div>" + right + "</div>";
  }
  // Shown once the consult has actually finished (not while still listening/finishing up) and there is
  // at least one scribe-filled field left to look at. Collapses naturally as rows resolve to a done
  // state; never re-shows a row that has already been Accepted/Edited/Removed.
  // Kill switch (item 14): DEFAULT ON; localStorage.setItem("smd_scribe_review","off") removes the
  // panel entirely, restoring the previous post-consult screen. Checked after the cheap state guards
  // so a repaint with nothing scribe-filled never touches localStorage.
  function scribeReviewOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_review") === "off") return false; } catch (e) {} return true; }
  function reviewPanel(st) {
    if (!st.scribeFilledFields || !st.scribeFilledFields.length) return "";
    if (st.voiceOn || st.voiceProcessing) return "";
    if (!scribeReviewOn()) return "";
    var rows = _buildReviewRows(st.scribeFilledFields, st.assessVals, st.assessTouched, st.scribeGround);
    if (!rows.length) return "";
    var review = st.scribeReview || {};
    rows.forEach(function (r) { r.status = review[r.field] || null; });
    var pending = rows.filter(function (r) { return !r.status; });
    var confirmable = pending.filter(function (r) { return r.supported !== false; });
    var doneCount = rows.length - pending.length;
    return '<section class="oe-ai-panel oe-rev-panel"><div class="oe-ai-ghead"><h3 class="oe-h3">' + ms("fact_check") +
      "Review MaiK&#39;s draft<span class=\"oe-tag oe-review\">" + doneCount + "/" + rows.length + "</span></h3>" +
      (confirmable.length > 1 ? '<button class="oe-ai-acceptall" data-oe-act="scribe-review-acceptall">' + ms("done_all") + "Accept all confirmed</button>" : "") +
      "</div>" + rows.map(reviewRow).join("") + specialtyMissingHtml(st) +
      '<div class="oe-ai-disc">' + ms("info") + "<span>Everything MaiK filled while you were speaking. Check each line, then Accept, Edit or Remove it - nothing changes in " + esc((st && st.emrLabel) || "GHIS") + " until you Save.</span></div></section>";
  }
  function assessTab(st) {
    if (st.assessLoading) return loadingBox("Loading assessment…");
    if (st.assessErr) return errorBox(st.assessErr);
    var vals = st.assessVals || {};
    var body = ASSESS_SCHEMA.map(function (sec, i) { return assessSection(sec, vals, i === 0); }).join("");   // History expanded, rest collapsed
    // overall required progress -> shown in the sticky save bar
    var reqAll = 0, reqDone = 0;
    ASSESS_SCHEMA.forEach(function (sec) { sec.f.forEach(function (f) { if (f.r) { reqAll++; if (assessGet(vals, f)) reqDone++; } }); });
    var done = reqDone >= reqAll;

    var redFlags = detectTriageRedFlags(vals);
    var triageHtml = "";
    if (redFlags.length) {
      triageHtml = '<div class="oe-ai-redflags" style="background:#fef2f2;margin:8px 0;padding:10px 12px;border-radius:8px;display:flex;align-items:center;justify-content:space-between;gap:10px">' +
        '<div style="display:flex;gap:8px;align-items:flex-start">' +
          '<span class="oe-ico" style="color:#dc2626;font-size:22px">' + ms("warning") + '</span>' +
          '<div><b style="color:#991b1b;font-size:13px">Emergency / Critical Triage Alert</b>' +
            '<ul style="margin:4px 0 0;padding-left:18px;font-size:12.5px;color:#7f1d1d">' +
              redFlags.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join("") +
            '</ul>' +
          '</div>' +
        '</div>' +
        '<button class="oe-btn" data-oe-act="consult-er" style="background:#dc2626;color:#fff;font-weight:600;padding:6px 12px;border-radius:6px;border:none;white-space:nowrap;cursor:pointer">' + ms("emergency") + 'Transfer to ER</button>' +
      '</div>';
    }

    var conflicts = checkAllergyConflicts(vals.Known_allergies_details, vals.management_plan);
    var allergyHtml = "";
    if (conflicts.length) {
      allergyHtml = '<div class="oe-ai-redflags" style="background:#fff7ed;margin:8px 0;padding:10px 12px;border-radius:8px;display:flex;gap:8px;align-items:flex-start">' +
        '<span class="oe-ico" style="color:#ea580c;font-size:22px">' + ms("medication") + '</span>' +
        '<div><b style="color:#9a3412;font-size:13px">Drug-Allergy Conflict Warning</b>' +
          '<div style="font-size:12.5px;color:#7c2d12;margin-top:2px">' +
            conflicts.map(function (c) { return 'Patient has documented allergy to <b>' + esc(c.allergy) + '</b>, but <b>' + esc(c.drug) + '</b> was dictated in the management plan.'; }).join("<br>") +
          '</div>' +
        '</div>' +
      '</div>';
    }

    var notifHtml = '<div id="oeNotif">' + notifiableHtml(vals) + "</div>";
    if (!st.writeOn) return triageHtml + allergyHtml + notifHtml + vitalsSyncBanner() + '<div class="oe-accwrap">' + body + '</div><div class="oe-actions">' + writeNote() + "</div>";
    // Ask MaiK: its own glowing AI banner (Option C), separate from the save actions.
    var maikCta = (maikOn() && G.DX) ?
      '<button class="oe-maik-cta' + (st.maikBusy ? " busy" : "") + '" data-oe-act="assess-maik"' + (st.maikBusy ? " disabled" : "") + ' aria-label="Ask MaiK">' +
        '<span class="oe-maik-glow" aria-hidden="true"></span>' +
        '<span class="oe-maik-ico">' + (st.maikBusy ? ms("hourglass_top") : (typeof window !== "undefined" && window.SMD_MAIK_MARK ? window.SMD_MAIK_MARK.html("mark", { size: 24, color: "#fff" }) : ms("auto_awesome"))) + "</span>" +
        '<span class="oe-maik-txt"><b>' + (st.maikBusy ? "MaiK is thinking" : (typeof window !== "undefined" && window.SMD_MAIK_MARK ? window.SMD_MAIK_MARK.label("Ask MaiK") : "Ask MaiK")) + "</b>" +
        "<span>" + (st.maikBusy ? "Reading your notes" : "Diagnosis, investigations &amp; treatment from your notes") + "</span></span>" +
      "</button>" : "";
    var saveBtn = st.noStore
      ? '<span class="oe-btn ghost" data-oe-act="storage-info" title="This case is not saved" style="cursor:default">' + ms("info") + "Not saved</span>"
      : '<button class="oe-btn primary" data-oe-act="assess-save">' + ms("save") + "Save to " + ((st && st.emrLabel) || "GHIS") + "</button>";
    /* Three states, matching how GHIS actually works:
     *   draft      -> Save (editable; can be saved again and again)
     *   saved      -> Save + Authorise (Authorise is the permanent, locking sign-off)
     *   authorised -> neither. GHIS has locked the record; offering Save would only produce a failure.
     * The Authorise button keys off a real doc id, not "saved in this session", so reopening a patient
     * whose note was saved earlier still offers it. */
    var lock = st.assessAuthorized;
    var bar;
    if (lock) {
      bar = '<div class="oe-savebar locked"><div class="prog done">' + ms("lock") + "<span>Signed off</span></div>" +
        '<div class="oe-lockmsg">' + ms("verified") + "Authorised" + (lock.by ? " by " + esc(lock.by) : "") + (lock.on ? " on " + esc(lock.on) : "") +
        " &middot; locked in " + emrLabel() + "</div></div>";
    } else {
      var authBtn = (!st.noStore && oeDocId())
        ? '<button class="oe-btn authorise" data-oe-act="consult-authorise" title="Sign off in ' + ((st && st.emrLabel) || "GHIS") + ' - this locks the record">' + ms("verified") + "Authorise</button>"
        : "";
      bar = '<div class="oe-savebar"><div class="prog' + (done ? " done" : "") + '" title="' + reqDone + " of " + reqAll + ' required fields filled">' + ms(done ? "check_circle" : "edit_note") + "<span>" + reqDone + "/" + reqAll + "</span></div>" +
        '<button class="oe-btn ghost" data-oe-act="assess-clear" title="Clear every field and save a blank assessment">' + ms("delete_sweep") + "Clear</button>" +
        '<button class="oe-btn ghost" data-oe-act="rx-summary" title="View, print, or share patient consultation summary">' + ms("print") + "Summary</button>" +
        saveBtn + authBtn + "</div>";
    }
    return consultBar(st) + reviewPanel(st) + scribeClinicalPanels(st) + triageHtml + allergyHtml + notifHtml + vitalsSyncBanner() + maikAskBtn(st) + oncoReviewPanel(st) + '<div class="oe-accwrap">' + body + "</div>" + protoBox(st) + maikCta + suggestionsPanel(st) + bar + (st.savedConsult ? postConsultPanel() : "");
  }
  // Review/override panel for a STAGED oncology plan stays where the doctor expects it (above the form).
  function oncoReviewPanel(st) {
    if (!oncoFlagOn() || !st.writeOn || !st.oncoDraft) return "";
    return (G.SMD_ONCOUI && G.SMD_ONCOUI._buildReviewPanel) ? G.SMD_ONCOUI._buildReviewPanel(st.oncoDraft) : "";
  }
  // "Protocols and dose tools": ONE collapsed card under the treatment section. Inside: the dose
  // calculator, the OncoTree navigator, and a search box over a fixed-height scroll box that lists EVERY
  // protocol (clinical KB + oncology regimens), so it never pushes the form down the page.
  function protoBox(ps) {
    var tools = doseCalcBtn(ps) + (oncoFlagOn() && ps.writeOn ? oncoTreeLaunchBtn() : "");
    var clinOn = kbpOn(), oncOn = oncoFlagOn();
    if (!tools && !clinOn && !oncOn) return "";
    var open = !!ps.pbOpen;
    // Load only for the live screen state (as protocolTab does): a render of another state object must not
    // start fetches that later repaint the live screen.
    if (open && ps === st) { try { maybeLoadKbp(); maybeLoadOncoProtocols(true); } catch (e) {} }
    var n = (ps.kbpIndex ? ps.kbpIndex.count : 0) + (oncOn ? (ps.oncoProtocols || []).length : 0);
    return '<details class="oe-acc oe-pbox" data-oe-pb' + (open ? " open" : "") + '><summary class="oe-acc-h"><span class="oe-acc-ic">' + ms("account_tree") + '</span><span class="oe-acc-t">Protocols &amp; dose tools</span>' +
      (n ? '<span class="oe-cnt">' + n + "</span>" : "") + '<span class="oe-chev">' + ms("expand_more") + "</span></summary>" +
      '<div class="oe-acc-body">' + (tools ? '<div class="oe-pb-tools">' + tools + "</div>" : "") +
      (clinOn || oncOn ? searchBox("pb", ps.pbQuery, "Search any protocol: sepsis, pneumonia, hypothermia, drug") +
        '<div class="oe-pb-scroll" id="oe-out-pb">' + (open ? pbResults(ps) : "") + "</div>" : "") + "</div></details>";
  }
  function pbResults(st) {
    return protoResults({ kbpIndex: st.kbpIndex, kbpError: st.kbpError, oncoProtocols: st.oncoProtocols, oncoProtocolsReady: st.oncoProtocolsReady,
      writeOn: st.writeOn, protoBranch: "all", protoBasis: "all", protoQuery: st.pbQuery || "", protoOncoType: "", pbMode: true });
  }
  function renderPbOut() { try { var el = document.querySelector("#smdOpdEmr #oe-out-pb"); if (el) el.innerHTML = pbResults(st); } catch (e) {} }
  // Launch the OncoTree pathway navigator FOR THIS PATIENT (carries patient ctx so its "Continue in
  // treatment workflow" hands the chosen protocol straight back here to compute doses). Nav-flag gated.
  function oncoNavOn() { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_onco_navigator")); } catch (e) { return false; } }
  function oncoTreeLaunchBtn() {
    if (!oncoNavOn() || !(G.SMD_ONCOTREE && G.SMD_ONCOTREE.open)) return "";
    return '<button class="oe-btn ghost oe-onco-tree" data-oe-act="onco-tree-open">' + ms("account_tree") + "Find protocol via OncoTree pathway</button>";
  }
  // Dose calculator for THIS patient (dose-calc.js, flag smd_dose_calc, default OFF). Prefills weight,
  // height, age and sex from the consult; the calculator keeps nothing once closed.
  function doseCalcBtn(st) {
    if (!st.patient || !(G.SMD_DOSECALC && G.SMD_DOSECALC.on && G.SMD_DOSECALC.on())) return "";
    return '<button class="oe-btn ghost oe-dosecalc" data-oe-act="dose-calc-open">' + ms("calculate") + "Dose calculator for this patient</button>";
  }
  function openDoseCalc() {
    if (!(G.SMD_DOSECALC && st.patient)) return;
    var p = st.patient, v = st.assessVals || {}, sx = String(p.sex || p.gender || "");
    var age = parseFloat(String(p.age || "").replace(/[^0-9.]/g, ""));
    G.SMD_DOSECALC.open({ source: p.name || "OPD patient", patient: { weight: v.Weight || "", height: v.Height || "", age: isFinite(age) ? age : "", ageUnit: "years", sex: /^m/i.test(sx) ? "M" : /^f/i.test(sx) ? "F" : "" } });
  }
  // "Let MaiK Ask" — optional AI-guided history taking (flag smd_maik_ask). Shown only when the feature
  // is on AND a complaint is documented (MaiK needs to know what to ask about). Delegates to SMD_MAIKASK.
  function maikAskBtn(st) {
    try { if (!(G.SMD_MAIKASK && G.SMD_MAIKASK.flagOn && G.SMD_MAIKASK.flagOn())) return ""; } catch (e) { return ""; }
    var v = st.assessVals || {}; var complaint = v.Chief_complaints_duration || v.History_present_illness || "";
    if (!String(complaint).trim()) return "";
    return '<button class="oe-maikask" data-oe-act="maik-ask"><span class="oe-maikask-ic">' + ms("record_voice_over") + "</span>" +
      '<span class="oe-maikask-tx"><b>Let MaiK Ask</b><span>MaiK asks the patient the missing history</span></span></button>';
  }
  // After a GHIS save the assessment IS the consult record; offer the two ways to finish: swipe to
  // close the consult (ends it / advances the queue) or the red button to send the patient to Emergency.
  function postConsultPanel() {
    return '<div class="oe-postsave"><div class="oe-postsave-msg">' + ms("check_circle") + "Saved to " + emrLabel() + " Initial Assessment. " + (usesLocal(st.source) ? esc(st.saveNote || "") + " Finish to move the queue on." : "Authorise to sign off and move the queue on.") +
      (oeDocId() ? ' <span class="oe-postsave-id">Record ' + esc(oeDocId()) + "</span>" : "") + "</div>" +
      // Authorise = the doctor's explicit sign-off. It ends the consult, which advances the OPD queue
      // (queue.js listens for smd:consult-end), so sign-off happens here rather than back in GHIS.
      // The swipe below still works; it was the ONLY way to finish before, which is easy to miss.
      '<button class="oe-btn primary" data-oe-act="consult-authorise">' + ms("verified") + (usesLocal(st.source) ? "Finish consult" : "Authorise &amp; sign off") + "</button>" +
      '<div class="oe-swipe" id="oeSwipe" role="button" tabindex="0" aria-label="Close consult: swipe, or press Enter"><div class="oe-swipe-fill"></div><span class="oe-swipe-txt">Swipe to close consult</span><div class="oe-swipe-knob" id="oeSwipeKnob">' + ms("chevron_right") + "</div></div>" +
      '<button class="oe-btn" data-oe-act="rx-share">' + ms("share") + "Share prescription (WhatsApp / print)</button>" +
      (waShareOn() ? '<button class="oe-btn" data-oe-act="wa-followup">' + ms("chat") + "Send follow-up / diet sheet on WhatsApp</button>" : "") +
      rxcButton() +
      '<button class="oe-btn" data-oe-act="rx-refer">' + ms("forward") + "Refer patient</button>" +
      '<button class="oe-btn" data-oe-act="rx-summary">' + ms("description") + "Visit summary</button>" +
      ((G.SMD_FOLLOWCARE && G.SMD_FOLLOWCARE.enabled && G.SMD_FOLLOWCARE.enabled()) ? '<button class="oe-btn" data-oe-act="rx-followup">' + ms("event_repeat") + "Set follow-up</button>" : "") +   // enrol this patient into FollowCare -> pulls them back for a check-in
      '<button class="oe-btn er" data-oe-act="consult-er">' + ms("emergency") + "Send to Emergency (ER)</button></div>";
  }
  // Oncology tab (flag smd_onco_protocols, default OFF): the Tata-style drug x cycle dose matrix
  // (doctor view, READ-ONLY over st.oncoPlan) or, once toggled, the Phase 5 nurse execution view
  // ("Today's Chemotherapy", READ-ONLY over st.oncoPlan + st.oncoCycle - it never calculates a dose).
  // Delegates markup to onco-protocols.js / onco-nurse.js so opd-emr.js stays the shell; inert (not
  // enabled / no plan) never crashes.
  function oncoTab(st) {
    if (!oncoFlagOn()) return section("vaccines", "ONCQIS", "", "", "Oncology protocols are not enabled for this account.");
    var plan = st.oncoPlan;
    // A regimen picked in OncoTree (or applied from the Assessment tab) is STAGED, not a plan: it waits
    // in the review panel on the Assessment tab for Create & Activate. This tab used to say "no plan
    // yet" and nothing else, so the hand-off looked like it had done nothing (owner, 2026-09-26).
    if (!plan && st.oncoDraft) {
      var d = st.oncoDraft.template || {};
      return section("vaccines", "ONCQIS", "",
        '<div class="oe-search-note">' + ms("info") + esc((d.name || d.id || "A regimen") + " is staged for this patient with its computed doses. Review it on the Assessment tab and Create & Activate there; nothing is dosed or administered until you do.") + "</div>" +
        '<button class="oe-btn primary" data-oe-act="tab:assess">' + ms("clinical_notes") + "Review the staged regimen</button>", "");
    }
    if (!plan) return section("vaccines", "ONCQIS", "", "", "No active treatment plan for this patient yet." + (oncoNavOn() && G.SMD_ONCOTREE && G.SMD_ONCOTREE.open ? " Find one with the OncoTree pathway on the Assessment or Protocol tab." : ""));
    var toggle = oncoViewToggle(st);
    var body;
    if (st.oncoView === "nurse") {
      var cycle = st.oncoCycle;
      body = cycle
        ? ((G.SMD_ONCONURSE && G.SMD_ONCONURSE.buildNurseView) ? G.SMD_ONCONURSE.buildNurseView(plan, cycle) : '<div class="oe-empty sm">Nurse view unavailable.</div>')
        : '<div class="oe-empty sm">No cycle ready for administration yet.</div>';
    } else {
      body = (G.SMD_ONCOUI && G.SMD_ONCOUI._buildOncoMatrix) ? G.SMD_ONCOUI._buildOncoMatrix(plan) : '<div class="oe-empty sm">Oncology module unavailable.</div>';
      body += oncoCyclePanelHtml(st);   // doctor-only: create cycle / pre-chemo clearance / confirm to ready
      body += oncoPrintButtonHtml();    // Phase 6: 2-page Protocol PDF, built from this same plan/cycle
      body += oncoEmrButtonHtml(st);    // Phase G: [Add to EMR], only after CONFIRM & ACTIVATE
    }
    return section("vaccines", "ONCQIS", (plan.protocolId || "").toUpperCase(), toggle + body, "");
  }
  // Doctor-only per-cycle control panel (create/clearance/confirm), gated the same way the rest of
  // the write UI is gated (flag + smd_opd_emr_write) - a read-only doctor session sees only the
  // matrix, never these actions. Delegates markup to onco-protocols.js so opd-emr.js stays the shell.
  function oncoCyclePanelHtml(st) {
    if (!oncoFlagOn() || !st.writeOn) return "";
    return (G.SMD_ONCOUI && G.SMD_ONCOUI._buildCyclePanel) ? G.SMD_ONCOUI._buildCyclePanel(st.oncoPlan, st.oncoCycle, st.oncoClearanceDraft) : "";
  }
  // Phase 6: Print/PDF action, doctor view only. Read-only (no fetch, no write) so it is gated by the
  // module flag alone, not st.writeOn - a read-only doctor session can still print what is on screen.
  function oncoPrintButtonHtml() {
    return '<button class="oe-btn ghost oe-onco-print" data-oe-act="onco-print">' + ms("picture_as_pdf") + "Print / PDF</button>";
  }
  // Phase G: [Add to EMR] - doctor, write UI (st.writeOn), and ONLY once the plan is ACTIVE (post
  // CONFIRM & ACTIVATE). It is an explicit action, never fired automatically on activation.
  function oncoEmrButtonHtml(st) {
    var plan = st.oncoPlan || {};
    if (!oncoFlagOn() || !st.writeOn || plan.status !== "active") return "";
    return '<button class="oe-btn primary oe-onco-emr" data-oe-act="onco-add-emr">' + ms("save") + "Add to EMR</button>";
  }
  // Doctor/Nurse toggle for the Oncology tab (st.oncoView "doctor" | "nurse", default doctor). Purely
  // a local view switch - no fetch, mirrors the other data-oe-act toggles in this file.
  function oncoViewToggle(st) {
    var nurse = st.oncoView === "nurse";
    return '<div class="oe-onco-viewtoggle">' +
      '<button class="oe-btn ghost' + (nurse ? "" : " on") + '" data-oe-act="onco-view:doctor">' + ms("person") + "Doctor</button>" +
      '<button class="oe-btn ghost' + (nurse ? " on" : "") + '" data-oe-act="onco-view:nurse">' + ms("healing") + "Nurse</button></div>";
  }
  // ---- Protocol tab: clinical protocols + oncology regimens, one list ------------------------------
  // Clinical protocols come from the Knowledge Library (kb-protocols.js, flag smd_kb_protocols) and
  // open READ-ONLY inside this tab: the Knowledge Library sheet sits below this overlay's z-index.
  // Oncology regimens (/kb/protocols/*.json, flag smd_onco_protocols) keep Assign, which creates a
  // DRAFT plan + a timeline entry; the ONCQIS tab still owns dose-lock + administration.
  // Filter by branch (All / each clinical subject / Oncology, with a cancer-type picker) and search
  // across titles, abbreviations, cancer type and regimen drugs. Search and the cancer-type picker
  // repaint only #oe-out-proto, so the input keeps focus and the keyboard stays open.
  function kbpOn() { try { return !!G.SMD_KBPROTO && (!G.SMD_KBPROTO_FLAGS || G.SMD_KBPROTO_FLAGS.on()); } catch (e) { return false; } }
  var ONCO_ABBR = { nsclc: "Non-small cell lung cancer", sclc: "Small cell lung cancer", dlbcl: "Diffuse large B-cell lymphoma", amyloidosis_al: "AL amyloidosis" };
  function oncoDiseaseLabel(id) {
    if (!id) return "";
    if (ONCO_ABBR[id]) return ONCO_ABBR[id];
    var t = String(id).replace(/_/g, " ");
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function oncoSearchText(p) {
    var arr = function (v) { return [].concat(v || []).join(" "); };
    return [p.name, p.id, p.diseaseId, oncoDiseaseLabel(p.diseaseId), ONCO_ABBR[p.diseaseId] ? p.diseaseId : "", p.histology, arr(p.stage), arr(p.treatmentSetting), arr(p.intentOptions),
      (p.drugs || []).map(function (d) { return (d && (d.name || d.id)) || ""; }).join(" "), "oncology chemotherapy regimen cancer"].join(" ").toLowerCase();
  }
  function oncoMatches(p, q) {
    var toks = String(q || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return true;
    var t = oncoSearchText(p);
    return toks.every(function (k) { return t.indexOf(k) >= 0; });
  }
  // Loads are side effects of rendering the LIVE tab only (never a test's own state object).
  function maybeLoadKbp() {
    if (!kbpOn() || st.kbpIndex || st.kbpLoading) return;
    var ready = G.SMD_KBPROTO.index && G.SMD_KBPROTO.index();
    if (ready) { st.kbpIndex = ready; return; }
    var mine = st; st.kbpLoading = true; st.kbpError = false;
    G.SMD_KBPROTO.loadIndex().then(function (idx) {
      if (mine !== st) return; st.kbpIndex = idx; st.kbpLoading = false; if (st.tab === "protocol") paint(); else renderPbOut();
    }, function () {
      if (mine !== st) return; st.kbpLoading = false; st.kbpError = true; if (st.tab === "protocol") paint(); else renderPbOut();
    });
  }
  function protocolTab(ps) {
    if (ps === st) { try { maybeLoadKbp(); maybeLoadOncoProtocols(true); } catch (e) {} }
    var clinOn = kbpOn(), oncOn = oncoFlagOn();
    if (!clinOn && !oncOn) return section("account_tree", "Protocol", "", "", "Protocols are not enabled for this account.");
    if (ps.protoOpenId) return section("account_tree", "Protocol", "", protoReader(ps), "");
    var idx = clinOn ? ps.kbpIndex : null, onc = oncOn ? (ps.oncoProtocols || []) : [];
    var br = ps.protoBranch || "all", basis = ps.protoBasis || "all";
    // Oncology regimens are built on NCCN / international references, so they count as International.
    var clinIn = idx ? idx.protocols.filter(function (p) { return basis === "all" || p.basis === basis; }) : [];
    var oncIn = basis === "india" ? [] : onc;
    var per = {}; clinIn.forEach(function (p) { per[p.subject] = (per[p.subject] || 0) + 1; });
    var total = (idx ? idx.count : 0) + onc.length;
    var chip = function (key, label, n) {
      var on = br === key;
      return '<button type="button" class="oe-proto-chip" data-oe-act="proto-branch:' + esc(key) + '" aria-pressed="' + on + '">' + esc(label) + (n != null ? " <small>" + n + "</small>" : "") + "</button>";
    };
    var chips = chip("all", "All", (clinIn.length + oncIn.length) || null) + (oncOn && (oncIn.length || br === "oncology") ? chip("oncology", "Oncology", oncIn.length || null) : "") +
      (idx ? idx.subjects.filter(function (sj) { return per[sj.key] || br === sj.key; }).map(function (sj) { return chip(sj.key, sj.label, per[sj.key] || 0); }).join("") : "");
    var seg = function (key, label, n) {
      return '<button type="button" class="oe-proto-seg" data-oe-act="proto-basis:' + key + '" aria-pressed="' + (basis === key) + '">' + esc(label) + (n != null ? " <small>" + n + "</small>" : "") + "</button>";
    };
    var bases = (idx && idx.bases) || [];
    // Labels only: with counts, "International" is cut off on a phone (counts are on the branch chips).
    var basisBar = bases.length ? '<div class="oe-proto-basis" role="group" aria-label="Guideline basis">' + seg("all", "All") +
      bases.map(function (b) { return seg(b.key, b.label); }).join("") + "</div>" : "";
    var note = br === "oncology"
      ? "Oncology regimens: verify doses, BSA/AUC/carboplatin target, eligibility and local protocol before administering. Assign attaches the regimen to this patient as a draft and records it in the timeline."
      : br === "all"
        ? "Reference protocols: verify every dose against the cited reference and your local protocol." + (oncOn ? " Assign (oncology only) attaches a draft plan to this patient and records it in the timeline." : "")
        : "Reference protocols compiled from the cited guidelines. Verify every dose against the reference and your local protocol.";
    var typePicker = "";
    if (br === "oncology" && onc.length) {
      var seen = {}, types = [];
      onc.forEach(function (p) { if (p.diseaseId && !seen[p.diseaseId]) { seen[p.diseaseId] = 1; types.push(p.diseaseId); } });
      types.sort(function (a, b) { return oncoDiseaseLabel(a).localeCompare(oncoDiseaseLabel(b)); });
      typePicker = '<select class="oe-proto-type" data-oe-inp="proto-type" aria-label="Cancer type"><option value="">All cancer types</option>' +
        types.map(function (t) { return '<option value="' + esc(t) + '"' + (ps.protoOncoType === t ? " selected" : "") + ">" + esc(oncoDiseaseLabel(t)) + "</option>"; }).join("") + "</select>";
    }
    return section("account_tree", "Protocol", total ? total + " protocols" : "",
      '<div class="oe-search-note" style="margin:0 0 8px">' + ms("info") + esc(note) + "</div>" +
      searchBox("proto", ps.protoQuery, "Search condition, cancer or drug") + basisBar +
      '<div class="oe-proto-branches" role="group" aria-label="Filter by branch">' + chips + "</div>" + typePicker +
      (br === "oncology" && ps.writeOn ? oncoTreeLaunchBtn() : "") +
      '<div class="oe-searchout" id="oe-out-proto">' + protoResults(ps) + "</div>", "");
  }
  function clinRow(p, idx, canAssign) {
    var subj = ((idx.subjects || []).filter(function (x) { return x.key === p.subject; })[0] || {}).label || p.subject;
    var body = '<span class="oe-proto-t">' + esc(p.title) + '</span><span class="oe-proto-m">' + esc(subj) + " · " + esc(p.population) +
      (p.basis ? ' <span class="oe-proto-bpill oe-b-' + esc(p.basis) + '">' + (p.basis === "india" ? "India" : "International") + "</span>" : "") + "</span>" +
      '<span class="oe-proto-s">' + esc(p.summary) + "</span>";
    // Assign, beside Open, exactly like an oncology regimen: it opens the protocol with its instruction
    // tick list ready, so a clinical protocol reaches the case sheet the same way a regimen does.
    if (!canAssign) return '<button type="button" class="oe-proto-row" data-oe-act="proto-open:' + esc(p.id) + '"><span class="oe-proto-b">' + body + "</span>" + ms("chevron_right") + "</button>";
    return '<div class="oe-proto-row static"><button type="button" class="oe-proto-b" data-oe-act="proto-open:' + esc(p.id) + '">' + body + "</button>" +
      '<button type="button" class="oe-btn primary oe-proto-as" data-oe-act="proto-as-open:' + esc(p.id) + '">' + ms("assignment_turned_in") + "Assign</button></div>";
  }
  function oncoRow(p, writeOn, pb) {
    var intents = [].concat(p.intentOptions || p.treatmentIntent || []).filter(Boolean);
    var meta = [oncoDiseaseLabel(p.diseaseId), intents.join("/")].filter(Boolean).map(esc).join(" · ");
    var right = writeOn && pb
      ? '<button class="oe-btn primary" data-oe-act="onco-apply:' + esc(p.id) + '" style="flex:0 0 auto">' + ms("add") + "Apply</button>"
      : writeOn
      ? '<button class="oe-btn primary" data-oe-act="proto-assign:' + esc(p.id) + '" style="flex:0 0 auto">' + ms("assignment_turned_in") + "Assign</button>"
      : '<span class="oe-search-note" style="margin:0">view only</span>';
    return '<div class="oe-proto-row static"><span class="oe-proto-b"><span class="oe-proto-t">' + esc(p.name || p.id) + "</span>" +
      (meta ? '<span class="oe-proto-m">' + meta + "</span>" : "") + "</span>" + right + "</div>";
  }
  function protoResults(ps) {
    var br = ps.protoBranch || "all", q = String(ps.protoQuery || "").trim(), basis = ps.protoBasis || "all";
    var clinOn = kbpOn(), oncOn = oncoFlagOn(), idx = clinOn ? ps.kbpIndex : null, html = "", shown = 0, waiting = false;
    var canAssign = protoAssignOn() && !!ps.writeOn;
    if (clinOn && br !== "oncology") {
      if (idx) {
        var clin = G.SMD_KBPROTO._searchIndex(idx, q, br === "all" ? "all" : br, basis);
        shown += clin.length;
        if (clin.length) {
          html += '<div class="oe-proto-grp">Clinical protocols · ' + clin.length + "</div>";
          if (br === "all" && !q) {
            idx.subjects.forEach(function (sj) {
              var rows = clin.filter(function (p) { return p.subject === sj.key; });
              if (rows.length) html += '<div class="oe-proto-sub">' + esc(sj.label) + "</div>" + rows.map(function (p) { return clinRow(p, idx, canAssign); }).join("");
            });
          } else html += clin.map(function (p) { return clinRow(p, idx, canAssign); }).join("");
        }
      } else if (ps.kbpError) { waiting = true; html += '<div class="oe-search-note err">' + ms("error") + "Clinical protocols could not be loaded. Check your connection and reopen this tab.</div>"; }
      else { waiting = true; html += '<div class="oe-search-note">' + ms("hourglass_top") + "Loading clinical protocols…</div>"; }
    }
    if (oncOn && basis !== "india" && (br === "all" || br === "oncology")) {
      var onc = (ps.oncoProtocols || []).filter(function (p) { return oncoMatches(p, q) && (br !== "oncology" || !ps.protoOncoType || p.diseaseId === ps.protoOncoType); });
      shown += onc.length;
      if (onc.length) html += '<div class="oe-proto-grp">Oncology regimens · ' + onc.length + "</div>" + onc.map(function (p) { return oncoRow(p, ps.writeOn, ps.pbMode); }).join("");
      else if (!ps.oncoProtocolsReady) { waiting = true; html += '<div class="oe-search-note">' + ms("hourglass_top") + "Loading oncology regimens…</div>"; }
    }
    if (!shown && !waiting) return '<div class="oe-search-note">' + ms("search_off") + (q ? "No protocol matches “" + esc(q) + "”. Try another term or branch." : "No protocols in this branch yet.") + "</div>";
    return html;
  }
  function protoReader(ps) {
    var back = '<button type="button" class="oe-btn ghost oe-proto-back" data-oe-act="proto-close" aria-label="Back to protocols">' + ms("arrow_back") + "All protocols</button>";
    if (ps.protoDocErr) return back + '<div class="oe-search-note err">' + ms("error") + esc(ps.protoDocErr) + "</div>";
    if (!ps.protoDoc || !G.SMD_KBPROTO || !G.SMD_KBPROTO.readerHTML) return back + '<div class="oe-search-note">' + ms("hourglass_top") + "Loading protocol…</div>";
    return back + protoAssignHtml(ps) + '<div class="kbp-embed kblib-tool-protocols">' + G.SMD_KBPROTO.readerHTML(ps.protoDoc, { idPrefix: "oeKbp", openAttr: function (id) { return 'data-oe-act="proto-open:' + esc(id) + '"'; } }) + "</div>";
  }
  /* ---- Assign a clinical protocol to the open patient (flag smd_protocol_assign, default ON) ------
   * The owner's ask (2026-09-26): "protocols cant be assigned like oncology protocols". An oncology
   * regimen attaches a draft plan server-side; a clinical protocol has no plan object, so it is
   * assigned the way the specialty kit adds findings: the doctor ticks the instructions that apply and
   * they are appended to the case sheet (Management plan, and lifestyle lines to Diet & lifestyle
   * advice) as editable text. Nothing is prescribed, ordered or saved until the assessment is saved.
   * The tick list and the composed text are pure and live in kb-protocols.js (assignLines/assignText).
   */
  function protoAssignOn() {
    try {
      if (!kbpOn() || !(G.SMD_KBPROTO && G.SMD_KBPROTO.assignText)) return false;
      return !(G.SMD_KBPROTO_FLAGS && G.SMD_KBPROTO_FLAGS.assignOn) || G.SMD_KBPROTO_FLAGS.assignOn();
    } catch (e) { return false; }
  }
  // The ids the doctor has ticked: an explicit choice wins, otherwise the line's own default.
  function protoSelIds(p, sel) {
    sel = sel || {};
    return ((G.SMD_KBPROTO && G.SMD_KBPROTO.assignLines && G.SMD_KBPROTO.assignLines(p)) || [])
      .filter(function (l) { return sel[l.id] !== undefined ? !!sel[l.id] : l.on; }).map(function (l) { return l.id; });
  }
  function protoAssignHtml(ps) {
    if (!protoAssignOn()) return "";
    var p = ps.protoDoc, open = ps.protoAssign && ps.protoAssign.id === ps.protoOpenId;
    // Read-only consult: no Assign here either, exactly as the list rows and the oncology rows behave.
    if (!open) return ps.writeOn ? '<button type="button" class="oe-btn primary oe-proto-asbtn" data-oe-act="proto-as-open:' + esc(ps.protoOpenId) + '">' +
      ms("assignment_turned_in") + "Assign to this patient</button>" : "";
    var can = !!ps.writeOn && !ps.assessAuthorized && !!ps.assessLoaded;
    var note = !ps.writeOn ? "Open the patient in write mode to add these to the case sheet."
      : ps.assessAuthorized ? "This assessment is authorised and locked, so nothing can be added to it."
        : !ps.assessLoaded ? "Waiting for the assessment to load." : "";
    return G.SMD_KBPROTO.assignHTML(p, ps.protoAssign.sel, {
      act: function (cmd) { return 'data-oe-act="' + esc(cmd) + '"'; },
      inp: function (name) { return 'data-oe-inp="' + esc(name) + '"'; },
      edits: ps.protoAssign.edits, editing: ps.protoAssign.editing,
      disabled: !can, note: note
    });
  }
  function openProtoAssign(id) {
    if (!protoAssignOn()) return;
    st.protoAssign = { id: id, sel: {}, edits: {}, editing: "" };
    if (st.protoOpenId === id && st.protoDoc) { paint(); canvasTop(0); return; }
    openKbProtocol(id);
  }
  function toggleProtoAssignLine(lineId) {
    var a = st.protoAssign, p = st.protoDoc; if (!a || !p) return;
    var line = ((G.SMD_KBPROTO.assignLines(p) || []).filter(function (l) { return l.id === lineId; })[0]);
    if (!line) return;
    var cur = a.sel[lineId] !== undefined ? !!a.sel[lineId] : line.on;
    a.sel[lineId] = !cur;
    paint();
  }
  function toggleProtoAssignEdit(lineId) {
    var a = st.protoAssign; if (!a) return;
    a.editing = a.editing === lineId ? "" : lineId;
    paint();
    if (a.editing) { try { var el = document.querySelector('#smdOpdEmr [data-oe-inp="proto-as-txt:' + a.editing + '"]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } } catch (e) {} }
  }
  function undoProtoAssignEdit(lineId) {
    var a = st.protoAssign; if (!a || !a.edits) return;
    delete a.edits[lineId]; paint();
  }
  // all: true = tick everything, false = clear, null = back to the protocol's own defaults.
  function bulkProtoAssign(all) {
    var a = st.protoAssign, p = st.protoDoc; if (!a || !p) return;
    if (all === null) { a.sel = {}; a.edits = {}; a.editing = ""; paint(); return; }
    var sel = {};
    (G.SMD_KBPROTO.assignLines(p) || []).forEach(function (l) { sel[l.id] = !!all; });
    a.sel = sel; paint();
  }
  function applyProtoAssign() {
    var p = st.protoDoc, a = st.protoAssign;
    if (!p || !a || !protoAssignOn()) return;
    if (!st.writeOn) { toast("Open the patient in write mode to add a protocol to the case sheet."); return; }
    if (st.assessAuthorized) { toast("This assessment is authorised and locked in " + emrLabel() + "."); return; }
    if (!st.assessLoaded || st.assessLoading) { toast("The assessment is still loading. Try again in a moment."); return; }
    var res = G.SMD_KBPROTO.assignText(p, protoSelIds(p, a.sel), a.edits);
    if (!res.count) { toast("Tick at least one instruction first."); return; }
    st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
    res.blocks.forEach(function (b) { appendPlan(b.field, b.text); });
    try { addToTimeline("note", "Protocol added to the case sheet: " + (p.title || p.id) + " (" + res.count + " instructions)"); } catch (e) {}
    st.protoAssign = null; st.protoOpenId = ""; st.protoDoc = null; st.tab = "assess";
    paint(); canvasTop(0);
    toast(res.count + " instruction" + (res.count === 1 ? "" : "s") + " added to " +
      res.blocks.map(function (b) { return b.label; }).join(" and ") + ". Edit them and save the assessment to keep them.");
  }
  function renderProtoOut() { try { var el = document.querySelector("#smdOpdEmr #oe-out-proto"); if (el) el.innerHTML = protoResults(st); } catch (e) {} }
  function canvasTop(v) { try { var c = document.querySelector("#smdOpdEmr .oe-canvas"); if (c) c.scrollTop = v || 0; } catch (e) {} }
  function openKbProtocol(id) {
    if (!id || !G.SMD_KBPROTO || !G.SMD_KBPROTO.loadProtocol) return;
    try { var c = document.querySelector("#smdOpdEmr .oe-canvas"); st.protoListScroll = c ? c.scrollTop : 0; } catch (e) {}
    var mine = st; st.protoOpenId = id; st.protoDoc = null; st.protoDocErr = "";
    if (st.tab === "assess") { st.protoFromAssess = true; st.tab = "protocol"; }
    paint(); canvasTop(0);
    G.SMD_KBPROTO.loadProtocol(id).then(function (p) {
      if (mine !== st || st.protoOpenId !== id) return; st.protoDoc = p; paint(); canvasTop(0);
    }, function () {
      if (mine !== st || st.protoOpenId !== id) return; st.protoDocErr = "This protocol could not be loaded. Check your connection and try again."; paint();
    });
  }
  function closeKbProtocol() {
    st.protoOpenId = ""; st.protoDoc = null; st.protoDocErr = ""; st.protoAssign = null;
    if (st.protoFromAssess) { st.protoFromAssess = false; st.tab = "assess"; st.pbOpen = true; }
    paint(); canvasTop(st.protoListScroll);
  }
  function assignProtocol(id) {
    var p = (st.oncoProtocols || []).filter(function (x) { return String(x.id) === String(id); })[0];
    if (!p) { toast("Protocol not found."); return; }
    if (!st.writeOn) { toast("Open the patient in write mode to assign a protocol."); return; }
    if (!confirmed('Assign "' + (p.name || p.id) + '" to this patient? It attaches as a draft plan and is recorded in the timeline. Verify doses before administering.')) return;
    var body = { hospitalId: st.hospitalId || "", ghisPatientId: (st.patient && st.patient.mrn) || "", protocolId: p.id,
      intent: (p.treatmentIntent && [].concat(p.treatmentIntent)[0]) || "", patientParams: {}, template: p };
    toast("Assigning protocol…");
    oncoPost("/plan", body).then(function (res) {
      if (res.status === 501 || res.d.error === "onco_write_disabled") { toast("Oncology writes are not enabled yet."); return; }
      if (!res.ok || res.d.ok === false || !res.d.plan) { toast("Could not assign the protocol. Please try again."); return; }
      st.oncoPlan = res.d.plan;
      try { addToTimeline("medication", "Oncology protocol assigned: " + (p.name || p.id)); } catch (e) {}
      toast("Protocol assigned and recorded in the timeline.");
      st.tab = "profile"; paint();   // back to OPD profile / timeline
    }).catch(function () { toast("Could not complete the request. Please try again."); });
  }

  // ---- Specialty kit tab (specialty-kits.js, window.SMD_KITS; flag smd_specialty_kits, default ON) ----
  // The kit is a structured specialty history/exam form plus tools (pregnancy dating, WHO growth, ...).
  // It never saves anything itself: "Add" appends composed text to an Initial Assessment field (and
  // fills the odd single-value field, e.g. LMP), exactly as if the doctor had typed it, so the normal
  // Save to GHIS/EMR path saves it. Kit state lives in memory per consult (kitKey), never in storage.
  function kitsOn() { try { return !!(G.SMD_KITS && G.SMD_KITS.on && G.SMD_KITS.on()); } catch (e) { return false; } }
  var kitSeq = 0, kitLastKey = "";
  function kitKey() {
    if (!st.kitKey) {
      if (kitLastKey && G.SMD_KITS && G.SMD_KITS.forget) G.SMD_KITS.forget(kitLastKey);   // previous consult's kit values go
      st.kitKey = kitLastKey = "opd-" + (++kitSeq);
    }
    return st.kitKey;
  }
  function kitTab(st) {
    if (!kitsOn()) return errorBox("Specialty kits are turned off on this device.");
    return '<div class="oe-kit">' + G.SMD_KITS.html({ host: kitHost, key: kitKey(), defaultKit: G.SMD_KITS.mySpecialty() || scribeSpecialtyId() }) + "</div>";
  }
  // Notifiable disease reminder (C6): the provisional diagnosis names a condition India requires to be
  // reported (IDSP/IHIP, Ni-kshay). Data: kb/specialty-kits/src/data-notifiable.json via SMD_KITS.
  function notifiableHtml(vals) {
    if (!kitsOn() || !G.SMD_KITS.notifiable) return "";
    var dx = String((vals && vals.provisional_diagnosis) || "").trim(); if (!dx) return "";
    var hits = G.SMD_KITS.notifiable(dx);
    if (!hits.length && !st._kitsLoadAsked && G.SMD_KITS.loadKits && !(G.SMD_KITS.kits() || []).length) {
      st._kitsLoadAsked = true; var mine = st;
      G.SMD_KITS.loadKits().then(function () { if (mine === st) refreshNotifiable(); }, function () {});
    }
    if (!hits.length) return "";
    return '<div class="oe-notif" role="note">' + ms("campaign") + "<div><b>Notifiable disease: " + esc(hits.map(function (h) { return h.label; }).join(", ")) + "</b>" +
      hits.map(function (h) { return "<p>" + esc(h.report) + "</p>"; }).join("") + "</div></div>";
  }
  function refreshNotifiable() { try { var el = document.getElementById("oeNotif"); if (el) el.innerHTML = notifiableHtml(st.assessVals); } catch (e) {} }
  function kitAppend(field, text) {
    if (OPD_KIND[field] === "textarea") { appendPlan(field, text); return; }
    var cur = String(st.assessVals[field] || "").trim();            // single-line field: no newlines
    if (cur.indexOf(text) !== -1) return;
    st.assessVals[field] = cur ? cur.replace(/[\s;]+$/, "") + "; " + text : text;
    st.assessTouched[field] = true;
  }
  var kitHost = {
    kind: "opd",
    canWrite: function () { return !!st.writeOn && !st.assessAuthorized; },
    writeNote: function () { return st.assessAuthorized ? "This assessment is authorised and locked in " + emrLabel() + "." : "Open the patient in write mode to add kit findings to the assessment."; },
    ready: function () { return !!st.assessLoaded && !st.assessLoading && !st.assessErr; },
    readyNote: function () { return st.assessErr ? "The assessment could not be loaded, so kit findings cannot be added yet." : "Loading the assessment…"; },
    addLabel: function () { return "Add"; },
    // The form's own label ("Present history", "Nutrition"). Not fieldLabel(): opd-emr.js declares that
    // name twice and the later, DOM-reading one wins, which off the Assessment tab returns the raw key.
    fieldLabel: function (n) { return OPD_LABEL[n] || String(n).replace(/_/g, " "); },
    insert: function (field, text, sets) {
      st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
      if (text) kitAppend(field, text);
      var n = 0;
      Object.keys(sets || {}).forEach(function (name) { var v = voiceCoerce(name, sets[name]); if (v != null) { st.assessVals[name] = v; st.assessTouched[name] = true; n++; } });
      paint();
      toast("Added to " + kitHost.fieldLabel(field) + (n ? " and " + n + " more field" + (n > 1 ? "s" : "") : "") + ". Save the assessment to keep it.");
    },
    // Export to EMR: several results at once, one repaint, one toast. The sheet closes.
    insertMany: function (list) {
      st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
      var fields = [];
      (list || []).forEach(function (it) {
        if (it.text) { kitAppend(it.field, it.text); if (fields.indexOf(it.field) < 0) fields.push(it.field); }
        Object.keys(it.sets || {}).forEach(function (name) { var v = voiceCoerce(name, it.sets[name]); if (v != null) { st.assessVals[name] = v; st.assessTouched[name] = true; if (fields.indexOf(name) < 0) fields.push(name); } });
      });
      st.toolSheet = null; paint();
      toast("Exported to " + fields.map(function (f) { return kitHost.fieldLabel(f); }).join(", ") + ". Save the assessment to keep it.");
    },
    repaint: function () { if (st.tab === "kit" || st.toolSheet) paint(); },
    protocol: function (id, opts) { st._protoInit = true; st.tab = "protocol"; paint(); if (opts && opts.assign && protoAssignOn()) openProtoAssign(id); else openKbProtocol(id); },
    canAssignProtocol: function () { return protoAssignOn(); },
    // Calculators render in the MEDCALC overlay (z 870), under this overlay (12010): lift it for the
    // rest of this consult (html.oe-kit-calc in specialty-kits.css; removed by close()).
    calculator: function (id) { if (!(G.MEDCALC && G.MEDCALC.open)) { toast("Calculators are not available."); return; } document.documentElement.classList.add("oe-kit-calc"); G.MEDCALC.open(id); },
    canDictate: function () { return !st.voiceOn && !st.voiceProcessing && !st.fieldMic; },
    icd: function () { if (!(G.SMD_ICD && G.SMD_ICD.open)) { toast("ICD search is not available."); return; } document.documentElement.classList.add("oe-kit-calc"); G.SMD_ICD.open(); },
    investigate: function (q) { st.tab = "inv"; st.invQuery = q; paint(); runSearch("inv"); },
    // Order set (B6): queue the tests on the Investigations tab (same shelf as dictated tests, with the
    // same "Ix:" plan line); each is still searched and ordered by the doctor. Nothing is ordered here.
    queueTests: function (tests, label) {
      st.dictatedInv = st.dictatedInv || []; var added = 0, plan = kitHost.canWrite() && kitHost.ready();
      (tests || []).forEach(function (n) { if (st.dictatedInv.indexOf(n) < 0) { st.dictatedInv.push(n); added++; } if (plan) appendPlan("management_plan", "Ix: " + n); });
      st.tab = "inv"; paint();
      toast(added ? added + " tests queued from " + label + ". Tap each one to search and order it." : "These tests are already queued.");
    },
    openTab: function (t) { if (t === "immun" && !immunFlagOn()) { toast("The Immunisation tab is turned off on this device."); return; } switchTab(t); },
    setScribe: function (id) { if (scribeClinicalOn() && G.SMD_SCRIBETPL && G.SMD_SCRIBETPL.list && G.SMD_SCRIBETPL.list().some(function (x) { return x.id === id; })) { try { if (G.localStorage) G.localStorage.setItem(_specialtyKey(st && st.author), id); } catch (e) {} } },
    patient: function () { return { sex: (st.patient && st.patient.sex) || "", age: (st.patient && st.patient.age) || "" }; },
    // Kit history (kits-share.js): the record number, sent only in a POST body and hashed on the server.
    patientKey: function () { return (st.patient && st.patient.mrn) || ""; },
    // For clinical-docs.js prefill (certificates, referral letter): kept in memory, printed only by the doctor.
    consult: function () { return { patient: { name: (st.patient && st.patient.name) || "", age: (st.patient && st.patient.age) || "", sex: (st.patient && st.patient.sex) || "" }, vals: st.assessVals || {} }; }
  };

  function _render(state) {
    var st = state || {}, active = st.tab || "profile", body;
    if (st.loading) body = loadingBox();
    else if (st.error) body = errorBox(st.error);
    else {
      var head = patientHead(st.patient || {}, st.phone);
      if (active === "inv") body = head + invTab(st);
      else if (active === "meds") body = head + medsTab(st);
      else if (active === "assess") body = head + assessTab(st);
      else if (active === "note") body = head + noteTab(st);
      else if (active === "protocol") body = head + protocolTab(st);
      else if (active === "onco") body = head + oncoTab(st);
      else if (active === "immun") body = head + immunTab(st);
      else if (active === "kit") body = head + kitTab(st);
      else body = head + profileTab(st);
    }
    var app = '<div class="oe-app">' + header() + recordingBanner(st) + tabsNav(active) + '<div class="oe-canvas">' + body + "</div></div>" + toolFab(st) + toolSheetHtml(st);
    if (st.report && st.report.open) return app + reportView(st.report);   // report drawer overlays the workspace
    if (st.doseDrawer) return app + ((G.SMD_ONCOUI && G.SMD_ONCOUI.doseDrawerView) ? G.SMD_ONCOUI.doseDrawerView(st.doseDrawer) : "");   // dose drawer, cloned from the report-drawer pattern
    return app;
  }

  // ---- overlay + controller ----------------------------------------------------------------
  function flagOn() { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_opd_emr")); } catch (e) { return false; } }
  function writeFlagOn() { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_opd_emr_write")); } catch (e) { return false; } }
  // Kill switch for immunisation capture. def:true, because this tab only exists inside the OPD EMR
  // surface, which is itself gated. Turn it off with localStorage smd_opd_immunization=0.
  function immunFlagOn() { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_opd_immunization")); } catch (e) { return true; } }
  function oncoFlagOn() { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_onco_protocols")); } catch (e) { return false; } }
  // EXPERIMENTAL test flag (default OFF): when ON, the workbench ALSO accepts experimental grounded
  // protocols (lifecycleState:draft + experimental:true). "active" is never set by promotion, so real
  // clinical activation stays a separate human decision - this only opens the owner/device test path.
  function oncoProtoLibOn() { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_onco_protolib")); } catch (e) { return false; } }
  // Owner, 2026-09-28: review status no longer restricts Apply. Any protocol that has not been
  // retired (retired / superseded / deprecated) can be applied; every dose, evidence, clearance,
  // VERIFY and physician-confirmation check in the activation gate still applies.
  var ONCO_RETIRED = { retired: 1, superseded: 1, deprecated: 1, withdrawn: 1 };
  function oncoUsable(p) { return !!(p && !ONCO_RETIRED[String(p.lifecycleState || "")]); }
  function toast(m) { try { (G.toast || G.SMD_toast) && (G.toast || G.SMD_toast)(m); } catch (e) {} }
  function root() { var el = document.getElementById("smdOpdEmr"); if (!el) { el = document.createElement("div"); el.id = "smdOpdEmr"; document.body.appendChild(el); } return el; }
  var st = freshState();
  function freshState() { return { loading: true, error: "", tab: "profile", writeOn: false, patient: {}, hospitalId: "", labs: [], radiology: [], medications: [], phone: "", invQuery: "", invResults: [], invDraft: {}, medQuery: "", medResults: [], medDraft: {}, assessLoaded: false, assessLoading: false, assessErr: "", assessVals: {}, report: null, scribeSuggestions: null, scribeStats: null, scribeFilledFields: [], scribeGround: null, scribeOfflineDraft: false, scribeReview: {}, scribeDrugFixes: [], scribeDrugFixUndone: {}, scribeDrugFixSrc: "", scribeRx: null, scribeSafety: null, scribeIcd: null, scribeSpeakerFix: {}, scribeDraft: null, fieldMic: null, savedConsult: false, dictatedInv: [], voiceTranscript: "", voiceTranscriptEn: "", notesView: "raw", _notesSavedText: "", oncoPlan: null, doseDrawer: null, oncoProtocols: [], oncoProtocolsLoaded: false, oncoProtocolsReady: false, protoQuery: "", protoBasis: "all", protoBranch: "all", protoOncoType: "", protoOpenId: "", protoDoc: null, protoDocErr: "", protoAssign: null, protoListScroll: 0, kbpIndex: null, kbpLoading: false, kbpError: false, oncoDraft: null, oncoOverrideDraft: {}, oncoView: "doctor", oncoCycle: null, oncoAdminDraft: {}, oncoClearanceDraft: {}, rx2Draft: null }; }
  /* Keep the scroll position across a repaint.
   *
   * Every action in a consultation repaints the whole overlay with one innerHTML swap, and the new
   * .oe-canvas starts at scrollTop 0 - so each tap threw the doctor back to the top of the note and
   * they scrolled down again, mid-consultation, every time. queue.js paint() already does exactly
   * this for .q-canvas; this is the same fix for the EMR's own scroller.
   *
   * Restored synchronously, before the browser paints, so there is no visible jump. Guarded on a
   * non-zero top so genuinely re-opening a note still starts at the beginning. */
  function paint() {
    var r = root();
    var prev = r.querySelector(".oe-canvas"), top = prev ? prev.scrollTop : 0;
    var prevTabs = r.querySelector(".oe-tabs"), tabsLeft = prevTabs ? prevTabs.scrollLeft : 0;
    r.innerHTML = _render(st);
    if (top) { var next = r.querySelector(".oe-canvas"); if (next) next.scrollTop = top; }
    // Nine tabs overflow a phone: keep the strip where it was, and bring the active tab into view
    // (a tab opened from a shortcut, e.g. the Specialty kit's investigation link, may be off-screen).
    try {
      var tabs = r.querySelector(".oe-tabs"), on = tabs && tabs.querySelector(".oe-tab.on");
      if (tabs) { tabs.scrollLeft = tabsLeft; if (on && (on.offsetLeft < tabs.scrollLeft || on.offsetLeft + on.offsetWidth > tabs.scrollLeft + tabs.clientWidth)) tabs.scrollLeft = Math.max(0, on.offsetLeft - 12); }
    } catch (e) {}
    try { initCloseSwipe(); } catch (e) {}
  }
  function paintKeepFocus(kind) {
    paint();
    try { var el = document.querySelector('#smdOpdEmr [data-oe-inp="' + kind + '-q"]'); if (el) { el.focus(); var v = el.value; el.value = ""; el.value = v; } } catch (e) {}
  }
  // Update ONLY the search-results container — never repaints the whole tab, so the search input keeps
  // focus and the soft keyboard stays open while typing (a full paint() closed the Android keyboard).
  function renderSearchOut(kind) {
    try {
      var el = document.getElementById("oe-out-" + kind);
      if (!el) return;   // container not in the DOM (tab not shown) -> nothing to do
      el.innerHTML = resultList(kind, kind === "inv" ? st.invResults : st.medResults) + searchStatus(st, kind);
    } catch (e) {}
  }

  function ghisAuth() {
    var t = ""; try { t = (G.GHIS && G.GHIS.getToken && G.GHIS.getToken()) || ""; } catch (e) {}
    var base = "/api/ghis"; try { base = (G.GHIS && G.GHIS.getProxyBase && G.GHIS.getProxyBase()) || base; } catch (e) {}
    return { token: t, base: base };
  }
  function authHeaders(extra) { var a = ghisAuth(), h = extra || {}; if (a.token) h.Authorization = "Bearer " + a.token; return h; }

  // ---- mirror each OPD action into the patient's visit-summary timeline (so the summary = the whole visit) ----
  // The queue timeline is a StewardMD (Firebase-authed) endpoint, NOT GHIS — so it needs the Firebase token +
  // the stewardmd.in base in-app (relative /api hits the Capacitor local origin). Best-effort; silent on failure.
  function qBase() { try { var h = (G.location && G.location.hostname) || ""; return /(^|\.)stewardmd\.in$/i.test(h) ? "" : "https://stewardmd.in"; } catch (e) { return "https://stewardmd.in"; } }
  function fbTok() { try { var u = (G.SMD_AUTH && G.SMD_AUTH.currentUser) || (G.firebase && G.firebase.auth && G.firebase.auth().currentUser); return (u && u.getIdToken) ? u.getIdToken() : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  // `who` is the visit a GHIS answer belongs to (postWrite): the doctor may have opened somebody else while waiting for it.
  function addToTimeline(kind, text, vals, signOff, order, rx, who) {
    var v = who || st, ticketId = v.ticketId, sessionId = v.sessionId;
    if (!ticketId || !sessionId || !text) return;   // only when opened from a queue ticket
    fbTok().then(function (t) {
      if (!t) return;
      var body = { sessionId: sessionId, ticketId: ticketId, kind: kind, text: String(text).slice(0, 1000) };
      // The doctor's Authorise, only after GHIS confirmed it. Distinct from a content save on purpose:
      // it carries no fields, and it must never be mistaken for one.
      if (signOff) body.signOff = true;
      // The structured fields travel WITH the summary text. The timeline keeps its text line; where
      // a tenant has opted a clinical write into the WardSynQ record (currently: vitals, kind
      // "assessment", an investigation order on a kind "note", and a prescription on a kind
      // "medication"), the server maps the structured payload into the canonical record and the
      // text line is untouched either way.
      if (vals) body.vals = vals;
      // What distinguishes an investigation order from every other kind:"note" line. Without it the
      // server treats this as a plain note and files nothing, which is exactly the old behaviour.
      if (order) body.order = order;
      // Likewise for a prescription against every other kind:"medication" line.
      if (rx) body.rx = rx;
      fetch(qBase() + "/api/queue/timeline", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return null; }); })
        .then(function (d) {
          // Off/shadow (every tenant today): the response is {ok:true, ...} and nothing changes here.
          // A tenant running the clinical record as authoritative can refuse this write; that must
          // not vanish silently, or "authoritative" would mean nothing a doctor could act on.
          if (d && d.ok === false && d.error === "record_refused") toast("Saved to " + emrLabel() + ". Could not also save to the clinical record - " + ((d.wardsynq && d.wardsynq.error) || "try again") + ".");
        }).catch(function () {});
    }).catch(function () {});
  }
  // The catalogue is static and public (no PHI, no session) - fetched once per app load and cached on st.
  function loadVaccineCatalogue() {
    if (st.vaccineCatalogue || st._vacLoading) return;
    st._vacLoading = true;
    fetch(qBase() + "/api/queue/vaccines")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { st._vacLoading = false; if (d && d.ok && d.catalogue) { st.vaccineCatalogue = d.catalogue; if (st.tab === "immun") paint(); } })
      .catch(function () { st._vacLoading = false; });
  }

  // Record a vaccination. The server re-validates the code against the IG's value set and builds the
  // stored payload, so this only has to send what the clinician chose - it never composes the coding
  // itself. A rejected code surfaces as a message rather than a silent no-op.
  function recordImmunisation() {
    var d = st.immunDraft || {};
    if (!d.vaccineCode) { toast("Choose a vaccine first."); return; }
    if (!st.ticketId || !st.sessionId) { toast("Open the patient from the queue to record a vaccination."); return; }
    if (!confirm("Record this vaccination in the patient's visit record?")) return;
    fbTok().then(function (t) {
      if (!t) { toast("Please sign in again."); return; }
      return fetch(qBase() + "/api/queue/timeline", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t },
        body: JSON.stringify({
          sessionId: st.sessionId, ticketId: st.ticketId, kind: "immunization",
          vaccineCode: d.vaccineCode, doseNumber: d.doseNumber, lotNumber: d.lotNumber,
          occurrenceDateTime: d.occurrenceDateTime, note: d.note,
        }),
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (res) {
        if (!res.ok || !res.j || !res.j.ok) {
          var e = (res.j && res.j.error) || "failed";
          toast(e === "unknown_vaccine_code" ? "That vaccine is not in the national code list."
            : e === "future_date" ? "A vaccination cannot be dated in the future."
            : e === "bad_dose" ? "Check the dose number."
            : e === "bad_date" ? "Check the date."
            : "Could not record the vaccination.");
          return;
        }
        st.immunDraft = {}; loadTimeline(); toast("Vaccination recorded."); paint();
      });
    }).catch(function () { toast("Could not record the vaccination."); });
  }

  function assessSummary(v) {
    v = v || {}; var p = [];
    if (v.Chief_complaints_duration) p.push("Complaints: " + v.Chief_complaints_duration);
    if (v.provisional_diagnosis) p.push("Provisional diagnosis: " + v.provisional_diagnosis);
    if (v.management_plan) p.push("Plan: " + v.management_plan);
    return p.length ? p.join("\n") : "Initial assessment completed.";
  }

  // ---- Clinic timeline (source local/shared): the full chronological footprint (Homi-Bhabha-style),
  // grouped by date, newest first — every consult the doctor saved, with time + who entered it. --------
  function fmtClinicDate(ts) { var d = new Date(ts || 0); if (!ts || isNaN(d.getTime())) return "Undated"; function p(n) { return (n < 10 ? "0" : "") + n; } return p(d.getDate()) + "-" + p(d.getMonth() + 1) + "-" + d.getFullYear(); }
  function fmtClinicTime(ts) { var d = new Date(ts || 0); if (!ts || isNaN(d.getTime())) return ""; function p(n) { return (n < 10 ? "0" : "") + n; } return p(d.getHours()) + ":" + p(d.getMinutes()); }
  function clinicNoteText(e) {
    var v = (e && e.vals) || {}, p = [];
    if (v.Chief_complaints_duration) p.push(v.Chief_complaints_duration);
    if (v.History_present_illness) p.push("HPI: " + v.History_present_illness);
    if (v.provisional_diagnosis) p.push("Dx: " + v.provisional_diagnosis);
    if (v.management_plan) p.push("Plan: " + v.management_plan);
    if (!p.length) { for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k) && typeof v[k] === "string" && v[k].trim() && k.indexOf("_yesNo") < 0) { p.push(v[k].trim()); if (p.length >= 3) break; } } }
    return p.join("\n") || "Assessment saved.";
  }
  function loadClinicTimeline() {
    st.timeline = [];
    try {
      var tl = (_localStore && _localStore.timeline) ? _localStore.timeline(st.patient.mrn) : [];
      st.timeline = (tl || []).map(function (e) { return { ts: e.ts || 0, kind: e.kind || "note", by: e.author || "", text: (e.text != null && e.text !== "") ? e.text : clinicNoteText(e) }; });
    } catch (x) {}
    st.timelineLoading = false;
    if (st.tab === "profile") paint();
  }
  // GHIS/hospital: crawl the patient's Opcard history (past OPD visits' clinical notes) from GHIS itself,
  // render in the SAME footprint UI. Read-only, live from GHIS — nothing is stored by StewardMD.
  function loadGhisHistory() {
    st.timeline = []; st.timelineLoading = true; if (st.tab === "profile") paint();
    var a = ghisAuth();
    var q = "?patientId=" + encodeURIComponent((st.patient && st.patient.mrn) || "") + "&visitId=" + encodeURIComponent(st.visitId || "") + "&episodeId=" + encodeURIComponent(st.episodeId || "");
    var forPatient = st;   // guard: don't paint patient A's history timeline onto patient B if the doctor switched mid-fetch
    fetch(a.base + "/history" + q, { headers: authHeaders(), credentials: "include" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }, function () { return { ok: false, d: {} }; }); })
      .then(function (res) {
        if (st !== forPatient) return;
        st.timelineLoading = false;
        var ents = (res.d && res.d.entries) || [], nowTs = now();
        st.timeline = ents.map(function (e, i) { return { ts: e.ts || (nowTs - i * 60000), by: e.by || "", kind: "note", text: e.text || "" }; });
        if (st.tab === "profile") paint();
      })
      .catch(function () { if (st !== forPatient) return; st.timelineLoading = false; if (st.tab === "profile") paint(); });
  }
  function clinicTimelineSection(s) {
    var tl = s.timeline || [];
    var head = '<div class="oe-h3">' + ms("history") + 'Timeline<span class="oe-sub">' + tl.length + " consult" + (tl.length === 1 ? "" : "s") + "</span>" +
      (tl.length ? '<button class="oe-sum-btn" data-oe-act="summarise" title="Summarise this patient\'s whole record">' + ms("auto_awesome") + "Summarise</button>" : "") + "</div>";
    if (!tl.length) return '<section class="oe-sec">' + head + '<div class="oe-ct-empty">No consults recorded yet. Save an assessment to start this patient\'s timeline.</div></section>';
    var groups = [], byDate = {};
    tl.forEach(function (e) { var d = fmtClinicDate(e.ts); if (!byDate[d]) { byDate[d] = []; groups.push(d); } byDate[d].push(e); });
    var body = groups.map(function (d) {
      var rows = byDate[d].map(function (e) {
        var note = String(e.text || "—").split("\n").map(function (ln) { return esc(ln); }).join("<br>");
        return '<div class="oe-ct-entry"><div class="oe-ct-meta">' + esc(fmtClinicTime(e.ts)) + (e.by ? ' · <b>' + esc(e.by) + "</b>" : "") + '</div><div class="oe-ct-note">' + note + "</div></div>";
      }).join("");
      return '<div class="oe-ct-day"><div class="oe-ct-date">' + esc(d) + "</div>" + rows + "</div>";
    }).join("");
    return (s.clinicSummary ? summaryCard(s.clinicSummary) : "") + '<section class="oe-sec">' + head + '<div class="oe-ct">' + body + "</div></section>";
  }
  // On-device patient summary (free tier): a deterministic overview of the whole timeline — problems, meds,
  // latest plan, pending follow-ups — for a patient with many consults. (Deeper AI summary = Pro/MaiK, later.)
  function buildClinicSummary(tl) {
    tl = tl || []; if (!tl.length) return null;
    var dates = tl.map(function (e) { return e.ts; }).filter(Boolean).sort(function (a, b) { return a - b; });
    var range = dates.length ? (fmtClinicDate(dates[0]) + (dates.length > 1 && fmtClinicDate(dates[0]) !== fmtClinicDate(dates[dates.length - 1]) ? " to " + fmtClinicDate(dates[dates.length - 1]) : "")) : "";
    var problems = {}, meds = {}, followups = [];
    var medRe = /\b(?:tab|cap|syp|syr|inj|oint|t|c)\.?\s+([A-Za-z][A-Za-z0-9\-]{2,})/gi;
    tl.forEach(function (e) {
      var txt = String(e.text || "");
      txt.split("\n").forEach(function (ln) {
        ln = ln.trim();
        var m = /^(?:dx|diagnosis|impression|provisional[ _]diagnosis)\s*[:\-]\s*(.+)/i.exec(ln);
        if (m && m[1].trim()) problems[m[1].trim().toLowerCase()] = m[1].trim();
        if (/\b(review|r\/w|follow[\s-]?up|f\/u)\b/i.test(ln)) followups.push(ln);
      });
      var MED_STOP = { cough: 1, cold: 1, pain: 1, fever: 1, rest: 1, sos: 1, bd: 1, tds: 1, od: 1, hs: 1, syp: 1, susp: 1, drops: 1, review: 1 };
      var mm; medRe.lastIndex = 0; while ((mm = medRe.exec(txt))) { var dr = mm[1]; if (dr && !MED_STOP[dr.toLowerCase()]) meds[dr.toLowerCase()] = dr; }
    });
    function vals(o) { var a = []; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) a.push(o[k]); return a; }
    var latest = tl[0], planM = /plan\s*[:\-]\s*(.+)/i.exec(String((latest && latest.text) || ""));
    return { consults: tl.length, range: range, problems: vals(problems).slice(0, 8), meds: vals(meds).slice(0, 12),
      latestPlan: planM ? planM[1].trim() : "", latestBy: (latest && latest.by) || "", followups: followups.slice(0, 4) };
  }
  function summaryCard(s) {
    if (!s) return "";
    var closeBtn = '<button class="oe-sum-x" data-oe-act="summarise-close" title="Close">' + ms("close") + "</button>";
    if (s.loading) return '<section class="oe-sec oe-sum-card"><div class="oe-h3">' + ms("auto_awesome") + 'Patient overview<span class="oe-sub">Summarising…</span>' + closeBtn + '</div><div class="oe-sum-b"><div class="oe-sum-none">MaiK is summarising this patient\'s record…</div></div></section>';
    if (s.ai) return '<section class="oe-sec oe-sum-card"><div class="oe-h3">' + ms("auto_awesome") + 'Patient overview<span class="oe-sub">by MaiK</span>' + closeBtn + '</div><div class="oe-sum-b"><div class="oe-sum-txt">' + esc(s.text).replace(/\n/g, "<br>") + '</div><div class="oe-sum-note">Summarised by MaiK (Pro). Verify against the record.</div></div></section>';
    function chips(arr) { return arr.length ? '<div class="oe-sum-chips">' + arr.map(function (x) { return '<span class="oe-sum-chip">' + esc(x) + "</span>"; }).join("") + "</div>" : '<div class="oe-sum-none">Not documented</div>'; }
    return '<section class="oe-sec oe-sum-card"><div class="oe-h3">' + ms("auto_awesome") + "Patient overview<span class=\"oe-sub\">" + s.consults + " consult" + (s.consults === 1 ? "" : "s") + (s.range ? " &middot; " + esc(s.range) : "") + "</span>" + closeBtn + "</div>" +
      '<div class="oe-sum-b">' +
        '<div class="oe-sum-lbl">Active problems</div>' + chips(s.problems) +
        '<div class="oe-sum-lbl">Medications</div>' + chips(s.meds) +
        (s.latestPlan ? '<div class="oe-sum-lbl">Latest plan</div><div class="oe-sum-txt">' + esc(s.latestPlan) + "</div>" : "") +
        (s.followups.length ? '<div class="oe-sum-lbl">Follow-up</div><div class="oe-sum-txt">' + s.followups.map(esc).join("<br>") + "</div>" : "") +
        (s.capNote ? '<div class="oe-sum-note">' + esc(s.capNote) + "</div>" : "") +
        '<div class="oe-sum-note">On-device overview from this patient\'s record.</div>' +
      "</div></section>";
  }
  // Pro: send the whole timeline to MaiK for a deeper AI summary (module "summary", 15/day cap server-side).
  // Through SMD_AI.summary (2026-09-11), never a raw fetch: the answer-engine chooser decides whether
  // this runs on Gemini, on the on-device model (windowed over the 4K context), or is refused with a
  // named reason. The raw fetch here was the one MaiK call the "On-device" picker could not see.
  function maikSummarise(tl) {
    var text = tl.map(function (e) { return fmtClinicDate(e.ts) + (e.by ? " (" + e.by + ")" : "") + ": " + String(e.text || "").replace(/\s*\n\s*/g, "; "); }).join("\n").slice(0, 14000);
    if (!(G.SMD_AI && G.SMD_AI.summary)) return Promise.resolve(null);
    return G.SMD_AI.summary(text).then(function (r) {
      if (r && r.text && !r.error) return { text: r.text, engine: r.engine || "cloud" };
      if (r && r.error === "quota" && (r.reason === "module-daily" || r.over)) return { over: true };
      if (r && (r.error === "LOCAL_CAPABILITY_REQUIRED" || r.error === "kb-only")) return { capability: r.message || "On-device summary is not available with the selected model." };
      return null;
    }, function () { return null; });
  }
  function summariseClinic() {
    var tl = st.timeline || []; if (!tl.length) { toast("No consults to summarise yet."); return; }
    var pro = false; try { pro = !!(window.SMD_PRO && SMD_PRO.isProSync && SMD_PRO.isProSync()); } catch (e) {}
    if (pro) {
      st.clinicSummary = { loading: true }; paint();
      maikSummarise(tl).then(function (r) {
        if (r && r.text) st.clinicSummary = { ai: true, text: r.text, consults: tl.length };
        else { st.clinicSummary = buildClinicSummary(tl); if (st.clinicSummary && r && r.over) st.clinicSummary.capNote = "Daily MaiK summary limit reached (15/day): showing the on-device overview.";
               else if (st.clinicSummary && r && r.capability) st.clinicSummary.capNote = r.capability + " Showing the deterministic overview."; }
        paint();
      }, function () { st.clinicSummary = buildClinicSummary(tl); paint(); });
      return;
    }
    st.clinicSummary = buildClinicSummary(tl); paint();
  }

  // free-text field edits update state silently (no repaint) so focus/caret are never lost mid-typing.
  function setField(inp, val) {
    var map = { "inv-dx": ["invDraft", "diagnosis"], "med-dose": ["medDraft", "dose"], "med-route": ["medDraft", "route"], "med-form": ["medDraft", "form"], "med-qty": ["medDraft", "qty"], "med-freq": ["medDraft", "frequency"], "med-dur": ["medDraft", "duration"], "med-remarks": ["medDraft", "remarks"],
      "cinv-name": ["invDraft", "name"], "cinv-note": ["invDraft", "note"], "crx-drug": ["medDraft", "drug"], "crx-dose": ["medDraft", "dose"], "crx-freq": ["medDraft", "frequency"], "crx-dur": ["medDraft", "duration"], "crx-rem": ["medDraft", "remarks"],
      "imm-vac": ["immunDraft", "vaccineCode"], "imm-dose": ["immunDraft", "doseNumber"], "imm-lot": ["immunDraft", "lotNumber"],
      "imm-when": ["immunDraft", "occurrenceDateTime"], "imm-note": ["immunDraft", "note"] };
    if (map[inp]) { st[map[inp][0]] = st[map[inp][0]] || {}; st[map[inp][0]][map[inp][1]] = val; return; }
    if (inp.indexOf("assess:") === 0) {
      var an = inp.slice(7);
      st.assessVals = st.assessVals || {};
      st.assessVals[an] = val;
      if (an === "provisional_diagnosis") refreshNotifiable();
      st.assessTouched = st.assessTouched || {};
      // Item 15: the FIRST manual edit of a field the scribe filled is a correction signal worth
      // logging (field key + action only - see logScribeFeedback). Gated on the touched flag not yet
      // being set, so this fires once per field per consult, not once per keystroke.
      // scribeFeedbackOn() is LAST in the chain on purpose: off means off (no st.scribeReview write
      // either), without reading localStorage on every keystroke in every field.
      var wasScribeFilled = !st.assessTouched[an] && !!st.scribeFilledFields && st.scribeFilledFields.indexOf(an) >= 0 && scribeFeedbackOn();
      st.assessTouched[an] = true;
      if (wasScribeFilled) {
        st.scribeReview = st.scribeReview || {};
        if (!st.scribeReview[an]) { st.scribeReview[an] = "edited"; logScribeFeedback(an, "edited"); }
      }
      if (an === "Height" || an === "Weight") {
        var mBmi = calcBmiBsa(st.assessVals.Height, st.assessVals.Weight);
        if (mBmi) {
          if (!st.assessTouched.BMI) { st.assessVals.BMI = mBmi.bmi; putVoiceDom("BMI"); }
          if (!st.assessTouched.bsa) { st.assessVals.bsa = mBmi.bsa; putVoiceDom("bsa"); }
        }
      }
      return;
    }
    // Oncology override staging (Phase 4): silent, no repaint (mirrors the assess: fields above) so
    // typing a dose/reason never loses focus. Nothing is recorded into st.oncoDraft.overrides until
    // the doctor taps "Save override" (oncoSaveOverride), which requires the reason to be non-empty.
    if (inp.indexOf("onco-ov-val:") === 0) { var dv = inp.slice(12); st.oncoOverrideDraft = st.oncoOverrideDraft || {}; st.oncoOverrideDraft[dv] = st.oncoOverrideDraft[dv] || {}; st.oncoOverrideDraft[dv].val = val; return; }
    if (inp.indexOf("onco-ov-reason:") === 0) { var dr = inp.slice(15); st.oncoOverrideDraft = st.oncoOverrideDraft || {}; st.oncoOverrideDraft[dr] = st.oncoOverrideDraft[dr] || {}; st.oncoOverrideDraft[dr].reason = val; return; }
    // Nurse administration staging (Phase 5): keyed by the SAME "<cycleId>:<drugId>" string the
    // [Start] button's data-oe-act carries, so oncoStart() reads it back with zero re-parsing.
    // Silent (no repaint) - same reason as the override inputs above.
    if (inp.indexOf("onco-admin-dose:") === 0) { var adk = inp.slice(16); st.oncoAdminDraft = st.oncoAdminDraft || {}; st.oncoAdminDraft[adk] = st.oncoAdminDraft[adk] || {}; st.oncoAdminDraft[adk].dose = val; return; }
    if (inp.indexOf("onco-admin-reaction:") === 0) { var ark = inp.slice(20); st.oncoAdminDraft = st.oncoAdminDraft || {}; st.oncoAdminDraft[ark] = st.oncoAdminDraft[ark] || {}; st.oncoAdminDraft[ark].reaction = val; return; }
    // Doctor pre-chemo clearance staging (Phase 5 gap-fix): the overall status <select>; silent
    // (no repaint) like every other draft field above - the [Resolve clearance] tap is what submits it.
    if (inp === "onco-clr-status") { st.oncoClearanceDraft = st.oncoClearanceDraft || {}; st.oncoClearanceDraft.status = val; return; }
  }
  // Remember whether the protocol box is open, so a repaint (every tap repaints) does not collapse it.
  function onToggle(e) {
    var el = e.target; if (!el || !el.hasAttribute || !el.hasAttribute("data-oe-pb")) return;
    st.pbOpen = !!el.open;
    if (st.pbOpen) { try { maybeLoadKbp(); maybeLoadOncoProtocols(true); renderPbOut(); } catch (x) {} }
  }
  function onInput(e) {
    var el = e.target, inp = el.getAttribute && el.getAttribute("data-oe-inp"); if (!inp) return;
    if (inp === "pb-q") { st.pbQuery = el.value; renderPbOut(); return; }
    if (inp === "proto-q") { st.protoQuery = el.value; renderProtoOut(); return; }   // local filter, no network, keep focus
    if (inp === "proto-type") { st.protoOncoType = el.value; renderProtoOut(); return; }
    if (inp === "scribe-spec") return setScribeSpecialty(el.value);
    if (inp === "voice-model") return setOpdVoiceModel(el.value);
    if (inp.indexOf("proto-as-txt:") === 0) {   // silent: a repaint per keystroke would close the keyboard
      var a = st.protoAssign; if (a) { a.edits = a.edits || {}; a.edits[inp.slice(13)] = el.value; }
      return;
    }
    if (inp === "inv-q") { st.invQuery = el.value; scheduleSearch("inv"); return; }
    if (inp === "med-q") { st.medQuery = el.value; scheduleSearch("med"); return; }
    if (inp === "notes") { st.voiceTranscript = el.value; _lastFullTranscript = el.value; return; }   // doctor edits the clinical-notes transcript after Stop
    if (inp.indexOf("rx2-tick:") === 0) { var dt = rx2DraftForPatient(st.rx2Draft, (st.patient || {}).mrn); if (dt && dt.lines[+inp.slice(9)]) { dt.lines[+inp.slice(9)].checked = !!el.checked; paint(); } return; }
    if (inp.indexOf("rx2-edit:") === 0) { var de = rx2DraftForPatient(st.rx2Draft, (st.patient || {}).mrn); if (de && de.lines[+inp.slice(9)]) rx2SetLineText(de.lines[+inp.slice(9)], el.value); return; }
    if (inp.indexOf("rx2-rem:") === 0) { var dr2 = rx2DraftForPatient(st.rx2Draft, (st.patient || {}).mrn); if (dr2 && dr2.lines[+inp.slice(8)]) dr2.lines[+inp.slice(8)].remarks = el.value; return; }
    if (inp === "rx2-lang") { rx2Set("smd_opd_rx_lang", el.value || ""); rx2EnsurePrintLang(el.value || "", function () { paint(); }); return; }
    setField(inp, el.type === "checkbox" ? (el.checked ? "true" : "false") : el.value);   // radios carry Y/N in value
  }
  var searchTimer = null;
  function scheduleSearch(kind) { if (searchTimer) clearTimeout(searchTimer); searchTimer = setTimeout(function () { runSearch(kind); }, 250); }
  // GHIS's search matches full service names, not abbreviations (measured: "cbc" -> 0 rows, "complete
  // blood count" -> 1). Expand the common ones a clinician types so the search actually finds them.
  var INV_ABBREV = { cbc: "complete blood count", cbp: "complete blood", hemogram: "complete blood count",
    lft: "liver function", rft: "renal function", kft: "kidney function", rbs: "random blood sugar",
    fbs: "fasting blood sugar", ppbs: "postprandial blood sugar", grbs: "random blood sugar", hba1c: "glycosylated",
    tsh: "thyroid stimulating", esr: "erythrocyte sedimentation", crp: "c reactive protein", ecg: "electrocardiogram",
    ekg: "electrocardiogram", cxr: "chest x ray", usg: "ultrasound", lipid: "lipid profile", "pt inr": "prothrombin",
    inr: "prothrombin", bun: "blood urea", "urine r/e": "urine routine", "2d echo": "echocardiogram" };
  function expandQuery(kind, q) { if (kind !== "inv") return q; var k = String(q || "").toLowerCase().trim(); return INV_ABBREV[k] || q; }
  // MaikOS unified catalog: the org's own billing-tariff catalog (kind:"investigation" or
  // "medication" rows), Firebase-authed, via GET /api/queue/inv-catalog?kind=. Same catalog
  // mechanism for both - investigation ordering and prescribing both need SOMETHING to search that
  // isn't GHIS's, which is meaningless for a hospital with no GHIS. Every non-GHIS source
  // (wardsynq, personal-clinic local/shared, decision-support) searches here; GHIS keeps its
  // hospital lookup in runSearch below. The org travels as ?orgId= as well as ?sessionId= so an
  // on-device record with no queue session in scope still resolves its own catalog.
  function runWardsynqCatalogSearch(kind, q) {
    var key = kind === "inv" ? "invResults" : "medResults", mkey = kind + "SearchMsg", tariffKind = kind === "inv" ? "investigation" : "medication";
    st[key] = []; st[mkey] = "searching"; renderSearchOut(kind);
    fbTok().then(function (t) {
      if (!t) { st[key] = []; st[mkey] = "login"; renderSearchOut(kind); return; }
      fetch(qBase() + "/api/queue/inv-catalog?kind=" + tariffKind + "&sessionId=" + encodeURIComponent(st.sessionId || "") + "&orgId=" + encodeURIComponent(st.orgId || st.hospitalId || "") + "&q=" + encodeURIComponent(q), { headers: { Authorization: "Bearer " + t } })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }, function () { return { ok: r.ok, d: {} }; }); })
        .then(function (res) {
          if (!res.ok || (res.d && res.d.error)) { st[key] = []; st[mkey] = "error"; }
          else { st[key] = (res.d && res.d.rows) || []; st[mkey] = st[key].length ? "" : "none"; }
          renderSearchOut(kind);
        })
        .catch(function () { st[key] = []; st[mkey] = "error"; renderSearchOut(kind); });
    }).catch(function () { st[key] = []; st[mkey] = "error"; renderSearchOut(kind); });
  }
  function runSearch(kind) {
    var q = kind === "inv" ? st.invQuery : st.medQuery, key = kind === "inv" ? "invResults" : "medResults", mkey = kind + "SearchMsg";
    if (!q || q.length < 2) { st[key] = []; st[mkey] = ""; renderSearchOut(kind); return; }
    if (st.source === "wardsynq") { runWardsynqCatalogSearch(kind, q); return; }
    // MaikOS unified catalog: every non-GHIS source (personal-clinic local/shared, decision-support
    // with no store, any future native source) searches the org's own tariff catalog — the same
    // ONE catalog the web Admin configures — instead of hitting the "not available" wall.
    if (st.source && st.source !== "ghis") { runWardsynqCatalogSearch(kind, q); return; }
    st[key] = []; st[mkey] = "searching"; renderSearchOut(kind);
    var a = ghisAuth(), path = kind === "inv" ? "/inv-search" : "/drug-search", qsend = expandQuery(kind, q);
    fetch(a.base + path + "?q=" + encodeURIComponent(qsend), { headers: authHeaders(), credentials: "include" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d || {} }; }, function () { return { ok: r.ok, status: r.status, d: {} }; }); })
      .then(function (res) {
        if (res.status === 401 || (res.d && res.d.error === "login_required")) { st[key] = []; st[mkey] = "login"; }
        else if (!res.ok || (res.d && res.d.error)) { st[key] = []; st[mkey] = "error"; }
        else { st[key] = (res.d && res.d.rows) || []; st[mkey] = st[key].length ? "" : "none"; }
        renderSearchOut(kind);
      })
      .catch(function () { st[key] = []; st[mkey] = "error"; renderSearchOut(kind); });
  }
  // Visible search feedback (was silent: a dead GHIS session / parse-miss looked like a broken search).
  function searchStatus(st, kind) {
    var m = kind === "inv" ? st.invSearchMsg : st.medSearchMsg;
    if (!m) return "";
    if (m === "searching") return '<div class="oe-search-note">' + ms("hourglass_top") + "Searching " + esc((st && st.emrLabel) || "GHIS") + "…</div>";
    if (m === "none") return '<div class="oe-search-note">' + ms("search_off") + "No matches. Try a different term or spelling.</div>";
    if (m === "offghis") return '<div class="oe-search-note">' + ms("info") + "Search looks up hospital (GHIS) services, not available for this record.</div>";
    if (m === "login") return '<div class="oe-search-note err">' + ms("lock") + "Ward Sync (GHIS) session is not active. <button class=\"oe-linkbtn\" data-oe-act=\"ghis-reconnect\">Reconnect</button> to search.</div>";
    return '<div class="oe-search-note err">' + ms("error") + "Search failed. Check your connection and try again.</div>";
  }

  function onClick(e) {
    var b = e.target.closest && e.target.closest("[data-oe-act]"); if (!b) return;
    var a = b.getAttribute("data-oe-act"), i = a.indexOf(":"), cmd = i < 0 ? a : a.slice(0, i), arg = i < 0 ? "" : a.slice(i + 1);
    if (cmd === "close") return close();
    if (cmd === "tab") return switchTab(arg);
    if (cmd === "lab" || cmd === "rad") return openReport(cmd, arg);
    if (cmd === "report-close") { st.report = null; paint(); return; }
    if (cmd === "kit-tool") return openToolSheet(arg);
    if (cmd === "kit-export") return exportToEmr("each");
    if (cmd === "kit-export-one") return exportToEmr("one");
    if (cmd === "kit-tool-close") { st.toolSheet = null; paint(); return; }
    if (cmd === "labtrend") return openLabTrend(arg);
    if (cmd === "trend-close") { st.trend = null; paint(); return; }
    if (cmd === "inv-pick") { var s = st.invResults[+arg]; if (s) { st.invDraft = { service: s, diagnosis: (st.invDraft && st.invDraft.diagnosis) || "", emergency: false }; st.invResults = []; st.invQuery = ""; paint(); } return; }
    if (cmd === "inv-clear") { st.invDraft = {}; paint(); return; }
    if (cmd === "inv-emg") { st.invDraft = st.invDraft || {}; st.invDraft.emergency = !st.invDraft.emergency; paint(); return; }
    if (cmd === "inv-order") return submitInvOrder();
    if (cmd === "ivorder") {
      var nm = st.dictatedInv && st.dictatedInv[+arg];
      if (nm) {
        switchTab("inv");
        st.invQuery = expandQuery("inv", nm);
        scheduleSearch("inv");
      }
      return;
    }
    if (cmd === "ivx") {
      if (st.dictatedInv) {
        st.dictatedInv.splice(+arg, 1);
        paint();
      }
      return;
    }
    if (cmd === "med-pick") return pickDrug(+arg);
    if (cmd === "scribe-rx-order") return scribeRxOrder(+arg);
    if (cmd === "med-clear") { st.medDraft = {}; paint(); return; }
    if (cmd === "med-rx") return submitPrescribe();
    if (cmd === "ghis-reconnect") {
      var kind = st.tab === "meds" ? "med" : "inv";
      if (G.GHIS && G.GHIS.ensureSession) { G.GHIS.ensureSession().then(function (ok) { if (ok) runSearch(kind); }); }
      else if (G.openGHIS) { try { G.openGHIS(); } catch (e) {} }
      return;
    }
    if (cmd === "assess-save") return submitAssessment();
    if (cmd === "summarise") return summariseClinic();
    if (cmd === "summarise-close") { st.clinicSummary = null; paint(); return; }
    if (cmd === "clinic-inv-add") {
      var iv = st.invDraft || {}; if (!String(iv.name || "").trim()) return;
      try { if (_localStore && _localStore.addInvestigation) _localStore.addInvestigation(st.patient.mrn, { name: iv.name, note: iv.note }, { author: st.author || "" }); } catch (e) {}
      st.invDraft = {}; loadTimeline(); toast("Investigation added to the record."); paint(); return;
    }
    if (cmd === "clinic-rx-add") {
      var rx = st.medDraft || {}; if (!String(rx.drug || "").trim()) return;
      try { if (_localStore && _localStore.addPrescription) _localStore.addPrescription(st.patient.mrn, { drug: rx.drug, dose: rx.dose, freq: rx.frequency, duration: rx.duration, remarks: rx.remarks }, { author: st.author || "" }); } catch (e) {}
      st.medDraft = {}; loadTimeline(); toast("Medication added to the record."); paint(); return;
    }
    if (cmd === "immun-add") return recordImmunisation();
    if (cmd === "assess-maik") return askMaik();
    if (cmd === "maik-ask") return maikAsk();
    if (cmd === "assess-maik-pro") return askMaikPro();
    if (cmd === "assess-clear") return clearAssessment();
    if (cmd === "storage-info") return;   // passive "Not saved" note (decision-support only) — no action
    if (cmd === "voice-toggle") { if (!st.voiceOn) askScribeConsent(startVoice); return; }
    if (cmd === "voice-pause") return togglePauseVoice();
    if (cmd === "voice-stop") return stopVoice();
    if (cmd === "vlang") { st.voiceLang = arg; if (st.voiceOn) { stopVoice(); } else { paint(); } return; }
    if (cmd === "scribe-accept") { var p = String(arg).split(":"); return scribeAccept(p[0], +p[1]); }
    if (cmd === "scribe-acceptall") return scribeAcceptAll(arg);
    if (cmd === "scribe-review-accept") return scribeReviewAccept(arg);
    if (cmd === "scribe-review-reject") return scribeReviewReject(arg);
    if (cmd === "scribe-review-edit") return scribeReviewEdit(arg);
    if (cmd === "scribe-review-acceptall") return scribeReviewAcceptAll();
    if (cmd === "scribe-drugfix-undo") return scribeDrugFixUndo(arg);
    if (cmd === "scribe-drug-pick") return scribeDrugPick(arg);
    if (cmd === "scribe-rx-pad") return scribeRxToPad();
    if (cmd === "scribe-icd") return scribeIcdAccept(arg);
    if (cmd === "scribe-speaker") return scribeSpeakerFix(arg);
    if (cmd === "scribe-spec") return setScribeSpecialty(arg);
    if (cmd === "fieldmic") return toggleFieldMic(arg);
    if (cmd === "icdsearch") return openIcdSearchForField(arg);
    if (cmd === "icdsuggest") return openIcdSuggestForField(arg);
    if (cmd === "icdaccept") return acceptIcdSuggestion(+arg);
    if (cmd === "consult-authorise") return authoriseConsult();
    if (cmd === "consult-er") return consultToER();
    if (cmd === "rx2-paper") { rx2Set("smd_opd_rx_paper", arg === "A5" ? "A5" : "A4"); paint(); return; }
    if (cmd === "rx2-repeat") return rx2LoadRepeat();
    if (cmd === "rx2-fav-ins") return rx2InsertFav(arg);
    if (cmd === "rx2-tpl") return rx2InsertTemplate(arg);
    if (cmd === "rx2-star") { var dl = rx2DraftForPatient(st.rx2Draft, (st.patient || {}).mrn); if (dl && rx2SaveFav(dl.lines[+arg])) { toast("Saved as a favourite for you on this device."); paint(); } return; }
    if (cmd === "rx2-star-row") { var rl = (_localStore && _localStore.listPrescriptions) ? _localStore.listPrescriptions(st.patient.mrn)[+arg] : null; if (rl && rx2SaveFav(rx2MakeLine(rl))) { toast("Saved as a favourite for you on this device."); paint(); } return; }
    if (cmd === "rx2-star-med") { var ml = (st.medications || [])[+arg]; if (ml && rx2SaveFav(rx2MakeLine(ml))) { toast("Saved as a favourite for you on this device."); paint(); } return; }
    if (cmd === "rx2-choice") { var cp = String(arg).split(":"), dl2 = rx2DraftForPatient(st.rx2Draft, (st.patient || {}).mrn); if (dl2 && dl2.lines[+cp[0]]) { rx2PickChoice(dl2.lines[+cp[0]], +cp[1]); paint(); } return; }
    if (cmd === "rx2-save") return rx2SaveTicked();
    if (cmd === "rx2-discard") { st.rx2Draft = null; paint(); return; }
    if (cmd === "rx-rxchoice") return openRxChoice(st);
    if (cmd === "rx-share") return shareRx();
    if (cmd === "rx-refer") return shareReferral();
    if (cmd === "rx-summary") return shareSummary();
    if (cmd === "wa-followup") return shareFollowUp();
    if (cmd === "rx-followup") { if (G.SMD_FOLLOWCARE && G.SMD_FOLLOWCARE.openEnroll) G.SMD_FOLLOWCARE.openEnroll({ name: (st.patient && st.patient.name) || "", phone: st.phone || "", diagnosisText: (st.assessVals && st.assessVals.provisional_diagnosis) || "" }); return; }
    if (cmd === "onco-cell") return oncoCellClick(arg);
    if (cmd === "onco-drawer-close") { st.doseDrawer = null; paint(); return; }
    if (cmd === "proto-assign") return assignProtocol(arg);
    if (cmd === "proto-open") return openKbProtocol(arg);
    if (cmd === "proto-close") return closeKbProtocol();
    if (cmd === "proto-as-open") return openProtoAssign(arg);
    if (cmd === "proto-as-line") return toggleProtoAssignLine(arg);
    if (cmd === "proto-as-edit") return toggleProtoAssignEdit(arg);
    if (cmd === "proto-as-undo") return undoProtoAssignEdit(arg);
    if (cmd === "proto-as-all") return bulkProtoAssign(true);
    if (cmd === "proto-as-none") return bulkProtoAssign(false);
    if (cmd === "proto-as-reset") return bulkProtoAssign(null);
    if (cmd === "proto-as-cancel") { st.protoAssign = null; paint(); return; }
    if (cmd === "proto-as-apply") return applyProtoAssign();
    if (cmd === "proto-basis") { st.protoBasis = arg || "all"; if (st.protoBasis === "india" && st.protoBranch === "oncology") { st.protoBranch = "all"; st.protoOncoType = ""; } paint(); return; }
    if (cmd === "proto-branch") { st.protoBranch = arg || "all"; if (st.protoBranch !== "oncology") st.protoOncoType = ""; paint(); return; }
    if (cmd === "onco-apply") return oncoApply(arg);
    if (cmd === "onco-tree-open") return openOncoTree();
    if (cmd === "dose-calc-open") return openDoseCalc();
    if (cmd === "onco-override") return oncoSaveOverride(arg);
    if (cmd === "onco-create") return oncoCreateAndActivate();
    if (cmd === "onco-add-emr") return oncoAddToEmr();
    if (cmd === "onco-view") { st.oncoView = arg; paint(); return; }
    if (cmd === "onco-start") return oncoStart(arg);
    if (cmd === "onco-complete") return oncoComplete(arg);
    if (cmd === "onco-cycle-create") return oncoCreateCycle(+arg);
    if (cmd === "onco-clr-toggle") { st.oncoClearanceDraft = st.oncoClearanceDraft || {}; st.oncoClearanceDraft.checks = st.oncoClearanceDraft.checks || {}; st.oncoClearanceDraft.checks[arg] = !st.oncoClearanceDraft.checks[arg]; paint(); return; }
    if (cmd === "onco-clr-resolve") return oncoResolveClearance(arg);
    if (cmd === "onco-cycle-confirm") return oncoConfirmCycleReady(arg);
    if (cmd === "onco-print") return oncoPrintProtocol();
    if (cmd === "ivx") { var xi = +arg, xn = (st.dictatedInv || [])[xi]; if (xn != null) { st.dictatedInv.splice(xi, 1); stripPlanLine(xn); paint(); } return; }
    if (cmd === "ivorder") { var on = (st.dictatedInv || [])[+arg]; if (on != null) { st.tab = "inv"; st.invQuery = on; paint(); runSearch("inv"); } return; }
    /* Picking a template re-renders the headings and nothing else. Any text already typed under the
     * previous template's headings is NOT carried across: the sections mean different things, and
     * silently moving a paragraph from "Examination" to "Plan" would put words in a clinician's note
     * that they did not write there. */
    if (cmd === "ntpick") { st.noteTplId = (document.getElementById("oe-nt-pick") || {}).value || ""; st.noteMsg = ""; paint(); return; }
    if (cmd === "ntsave") { saveNote(); return; }
    if (cmd === "notes-copy") return copyNotes();
    if (cmd === "notes-save") return saveNotesToHistory();
    if (cmd === "notes-clear") return clearNotes();
    if (cmd === "notes-view") { st.notesView = (arg === "qa") ? "qa" : "raw"; paint(); return; }
  }
  // Drop one dictated-investigation's line from the Management plan (paired with removing its chip).
  function stripPlanLine(name) {
    if (!(st.assessVals && st.assessVals.management_plan)) return;
    var kept = st.assessVals.management_plan.split("\n").filter(function (l) { return l.trim() !== ("Ix: " + name); });
    st.assessVals.management_plan = kept.join("\n"); putVoiceDom("management_plan");
  }
  // Clear the VoiceNote (transcript + English translation + voice-derived suggestions/investigations)
  // so the next dictation starts clean. Keeps EMR fields the doctor already accepted.
  function clearNotes() {
    if (!(st.voiceTranscript || st.voiceTranscriptEn || (st.dictatedInv || []).length)) { paint(); return; }
    if (!confirmed("Clear this VoiceNote (transcript + translation)? EMR fields you've already accepted are kept.")) return;
    st.voiceTranscript = ""; st.voiceTranscriptEn = ""; st.scribeSuggestions = null; st.scribeStats = null; st.dictatedInv = []; st._notesSavedText = "";
    st.scribeFilledFields = []; st.scribeGround = null; st.scribeOfflineDraft = false; st.scribeReview = {};
    st.scribeDrugFixes = []; st.scribeDrugFixUndone = {}; st.scribeDrugFixSrc = ""; st.scribeDrugHints = []; st.scribeDrugPicked = {}; st.scribeRx = null; st.scribeSafety = null; st.scribeIcd = null; st.scribeSpeakerFix = {};
    st.scribeDraft = null;                                   // and the delta refine starts from zero again
    try { _lastFullTranscript = ""; _priorTranscript = ""; _lastRefinedTranscript = ""; _lastFullRefined = ""; _sentUpTo = 0; _sentCovered = ""; } catch (e) {}
    st.notesView = "raw";
    paint();
    try { toast("VoiceNote cleared"); } catch (e) {}
  }
  function copyNotes() {
    var t = st.voiceTranscript || ""; if (!t) { toast("Nothing to copy"); return; }
    // The native Android WebView denies the async Clipboard API ("Write permission denied"), so fall back
    // to the legacy textarea + execCommand path — it works here because copyNotes runs inside the Copy
    // tap (a user gesture), which is exactly what execCommand("copy") requires.
    function legacyCopy() {
      try {
        var ta = document.createElement("textarea");
        ta.value = t; ta.setAttribute("readonly", "");
        ta.style.position = "fixed"; ta.style.top = "0"; ta.style.left = "0"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.focus(); ta.select();
        try { ta.setSelectionRange(0, t.length); } catch (e) {}
        var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        if (ok) { try { window.SMD_HAPTICS && SMD_HAPTICS.success(); } catch (e0) {} }
        toast(ok ? "Notes copied" : "Copy not available on this device");
      } catch (e) { toast("Copy not available on this device"); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { try { window.SMD_HAPTICS && SMD_HAPTICS.success(); } catch (e0) {} toast("Notes copied"); }, legacyCopy);
        return;
      }
    } catch (e) {}
    legacyCopy();
  }
  // Fold the whole consult transcript into the assessment's Present history (append, never overwrite),
  // then jump to the Assessment tab so the doctor sees it landed.
  // PURE + idempotent: fold the consult note `t` into existing Present-history `cur`. If a prior Save
  // already folded a block (`prev`) in, drop that exact block first so re-saving refreshes rather than
  // duplicates. Returns null when there's nothing to save. Exposed for tests.
  function mergeNoteIntoHistory(cur, prev, t) {
    t = String(t == null ? "" : t).trim(); if (!t) return null;
    cur = String(cur || ""); prev = String(prev || "");
    if (prev && cur.indexOf(prev) >= 0) cur = cur.replace(prev, "").replace(/\n{2,}/g, "\n").trim();
    return { text: cur ? (cur.replace(/\s+$/, "") + "\n" + t) : t, saved: t };
  }
  function saveNotesToHistory() {
    var m = mergeNoteIntoHistory(st.assessVals && st.assessVals.History_present_illness, st._notesSavedText, st.voiceTranscript);
    if (!m) { toast("Nothing to save"); return; }
    st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
    st.assessVals.History_present_illness = m.text; st._notesSavedText = m.saved;
    st.assessTouched.History_present_illness = true;
    toast("Saved to Present history");
    switchTab("assess");
  }

  // A1: the first time the Protocol tab opens in a consult, start on the doctor's own specialty branch.
  function protoDefaultBranch() {
    if (st._protoInit) return; st._protoInit = true;
    try { if (st.protoBranch === "all" && kitsOn()) { var mk = G.SMD_KITS.kit(G.SMD_KITS.mySpecialty()); if (mk && mk.subject) st.protoBranch = mk.subject; } } catch (e) {}
  }
  function switchTab(t) { if (t === "protocol") protoDefaultBranch(); st.tab = t; paint(); if (t === "meds" && rx2On()) rx2LoadLangs(); if (t === "assess") { if (!st.assessLoaded || st.assessErr) loadAssessment(); maybeLoadOncoProtocols(); } if (t === "kit" && !st.assessLoaded && !st.assessLoading) loadAssessment(); if (t === "note") loadNoteTemplates(); if (t === "immun") loadVaccineCatalogue(); }

  // Tap a dose-matrix cell: build the drawer PURELY from the plan already in state - no fetch, no
  // write. drugId may itself contain ":" so re-join everything after the cycle number.
  function oncoCellClick(arg) {
    var parts = String(arg || "").split(":"), cycleNo = +parts[0], drugId = parts.slice(1).join(":");
    var plan = st.oncoPlan || {}, tmpl = plan.lockedTemplate || {};
    var drug = (tmpl.drugs || []).filter(function (d) { return d && d.id === drugId; })[0] || null;
    var doses = (plan.confirmedDoses && plan.confirmedDoses.length) ? plan.confirmedDoses : (plan.calculatedDoses || []);
    var lineage = doses.filter(function (d) { return d && d.drugId === drugId; })[0] || null;
    st.doseDrawer = { cycleNo: cycleNo, drugId: drugId, drug: drug, lineage: lineage };
    paint();
  }

  // ---- Phase 4: apply protocol, review + override, create & activate (suggest-and-confirm) --------
  // Resilient manifest+template fetch, ONCE per profile open: offer nothing on any failure (never a
  // half-loaded protocol list). Static repo JSON, same trust tier as kb/treatments - no auth header.
  // anyMode: the Protocol tab lists regimens in read-only mode too (rows then say "view only"); the
  // Assess-tab apply panel still loads only in write mode.
  function maybeLoadOncoProtocols(anyMode) {
    if (!oncoFlagOn() || (!st.writeOn && !anyMode) || st.oncoProtocolsLoaded) return;
    st.oncoProtocolsLoaded = true;
    var idxUrl = "/kb/protocols/index.json";
    ((window.SMD_CONTENT && SMD_CONTENT.fetchJSON)
      ? SMD_CONTENT.fetchJSON(idxUrl, { optional: true })
      : fetch(idxUrl).then(function (r) { return r.ok ? r.json() : null; }))
      .then(function (manifest) {
        var list = (manifest && (manifest.protocols || manifest)) || [];
        var active = list.filter(oncoUsable);
        return Promise.all(active.map(function (p) {
          var pUrl = "/kb/protocols/" + encodeURIComponent(p.id) + ".json";
          return ((window.SMD_CONTENT && SMD_CONTENT.fetchJSON)
            ? SMD_CONTENT.fetchJSON(pUrl, { optional: true })
            : fetch(pUrl).then(function (r) { return r.ok ? r.json() : null; })).catch(function () { return null; });
        }));
      })
      .then(function (templates) {
        st.oncoProtocols = (templates || []).filter(oncoUsable);   // re-filter defensively
        st.oncoProtocolsReady = true;
        paint();
      })
      .catch(function () { st.oncoProtocols = []; st.oncoProtocolsReady = true; paint(); });
  }
  // Open the OncoTree navigator WITH this patient's context; its "Continue in treatment workflow"
  // returns the chosen protocol here via the smd-oncotree-select CustomEvent (receiveOncoTreeProtocol).
  function openOncoTree() {
    if (!(G.SMD_ONCOTREE && G.SMD_ONCOTREE.open)) { toast("OncoTree is not available."); return; }
    var v = st.assessVals || {};
    G.SMD_ONCOTREE.open({
      fromEmr: true,
      patientId: (st.patient && st.patient.mrn) || null,
      name: (st.patient && st.patient.name) || null,
      heightCm: v.Height || null,
      weightKg: v.Weight || null,
      diagnosis: v.Diagnosis || ""
    });
  }
  // Receive a protocol chosen in OncoTree and stage its dose PREVIEW for the open patient. No activation:
  // oncoApply only computes + stages a draft; the create/confirm gate + server QUEUE_ONCO_WRITE still own
  // activation. Guarded so a stray event with no patient profile open (e.g. OncoTree from Home) is ignored.
  // Every bail used to be SILENT, so "Continue in treatment workflow" looked like it did nothing
  // (owner, 2026-09-26: "not able to assign a protocol via oncotree"). Each one now says why; the
  // gates themselves are unchanged.
  function receiveOncoTreeProtocol(detail) {
    if (!detail || !detail.protocolId) return;
    if (!st.patient || !(st.patient.mrn || st.patient.name)) return;         // OncoTree opened from Home: nothing to stage here
    if (!oncoFlagOn()) { toast("Oncology protocols are not enabled for this account."); return; }
    if (!st.writeOn) { toast("Open the patient in write mode to bring a regimen into this chart."); return; }
    // Patient-switch race guard (R1): if the event names a patient, it must be the one open now, so a
    // stale/duplicate event after a switch can never stage protocol-for-A onto patient B.
    if (detail.patient && detail.patient.patientId && st.patient.mrn && detail.patient.patientId !== st.patient.mrn) return;
    var id = detail.protocolId;
    var have = (st.oncoProtocols || []).some(function (p) { return p && p.id === id; });
    if (!have && detail.template && oncoUsable(detail.template)) st.oncoProtocols = (st.oncoProtocols || []).concat([detail.template]);
    st.tab = "assess";
    if (oncoApply(id)) return;   // paints the review panel with the computed doses
    var t = detail.template || (st.oncoProtocols || []).filter(function (p) { return p && p.id === id; })[0];
    var name = (t && (t.name || t.id)) || "That regimen";
    paint();
    toast(t && !oncoUsable(t)
      ? name + " is not an active regimen yet, so it cannot be assigned from here."
      : name + " could not be loaded into this chart. Open it from the Protocol tab instead.");
  }
  // Apply an ACTIVE protocol: snapshot params from the EMR already in state (Height/Weight -> BSA;
  // age/creatinine not yet captured on this form - never-invent, the dose engine warns instead of
  // guessing), compute the lineage, and STAGE it. Purely local - no fetch, no write.
  function oncoApply(protocolId) {
    var proto = (st.oncoProtocols || []).filter(function (p) { return p && p.id === protocolId && oncoUsable(p); })[0];
    if (!proto) return false;   // defensive - only active (or experimental-when-flagged) protocols are ever offered
    var v = st.assessVals || {};
    var height = parseFloat(v.Height), weight = parseFloat(v.Weight);
    var params = {
      height: (isFinite(height) && height > 0) ? height : null,
      weight: (isFinite(weight) && weight > 0) ? weight : null,
      age: null, sex: null, creatinine: null
    };
    if (G.SMD_ONCODOSE && params.height && params.weight) params.bsa = G.SMD_ONCODOSE.bsaMosteller(params.height, params.weight);
    var calculatedDoses = (G.SMD_ONCODOSE && G.SMD_ONCODOSE.planDoses) ? G.SMD_ONCODOSE.planDoses(proto, params) : [];
    st.oncoDraft = { protocolId: proto.id, template: proto, params: params, intent: (proto.intentOptions && proto.intentOptions[0]) || "", calculatedDoses: calculatedDoses, overrides: [] };
    st.oncoOverrideDraft = {};
    paint();
    return true;
  }
  // Save a typed override for one drug line. Override-needs-reason is enforced by SMD_ONCOUI._stageOverride
  // (mirrors the server's _recordOverride) - a reasonless save is rejected and toasted, never staged.
  function oncoSaveOverride(drugId) {
    var draft = st.oncoDraft; if (!draft) return;
    var pending = (st.oncoOverrideDraft && st.oncoOverrideDraft[drugId]) || {};
    var existing = (draft.overrides || []).filter(function (o) { return o && o.drugId === drugId; })[0];
    var lin = (draft.calculatedDoses || []).filter(function (d) { return d && d.drugId === drugId; })[0] || {};
    var was = existing ? existing.was : lin.final;
    var nowVal = null;
    if (pending.val != null && pending.val !== "") { var n = Number(pending.val); if (isFinite(n)) nowVal = n; }
    var next = (G.SMD_ONCOUI && G.SMD_ONCOUI._stageOverride) ? G.SMD_ONCOUI._stageOverride(draft.overrides, { drugId: drugId, was: was, now: nowVal, reason: pending.reason }) : null;
    if (!next) { toast("A reason is required to override this dose."); return; }
    draft.overrides = next;
    paint();
  }
  // Firebase-authed POST to the onco routes (functions/api/queue/[[path]].js resolveActor) - NOT the
  // GHIS proxy postWrite() targets; the onco routes authenticate the doctor via their StewardMD
  // Firebase session (same token addToTimeline() already uses), never GHIS.
  function oncoPost(path, body, extraHeaders) {
    return fbTok().then(function (t) {
      var h = { "Content-Type": "application/json" }; if (t) h.Authorization = "Bearer " + t;
      if (extraHeaders) Object.keys(extraHeaders).forEach(function (k) { if (extraHeaders[k]) h[k] = extraHeaders[k]; });
      return fetch(qBase() + "/api/queue/onco" + path, { method: "POST", headers: h, credentials: "include", body: JSON.stringify(body) });
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, ok: r.ok, d: d || {} }; }, function () { return { status: r.status, ok: r.ok, d: {} }; }); });
  }
  // Firebase-authed GET to the onco routes (mirrors oncoPost's auth, no body). Read-side counterpart
  // that lets a NURSE session (no EMR_TREAT) actually fetch a cycle - the gap this phase closes.
  /* The OPD note composer, 2026-09-08. The server half has existed since #906/#932 - org templates
   * that supply HEADINGS and never content, a composer that writes no text of its own, and a note
   * that is never auto-signed - and it was reachable from the ward chart and from nowhere in OPD.
   * This is the OPD screen for it, and it computes nothing: every rule belongs to note-templates.js.
   *
   * THE TEMPLATE SUPPLIES HEADINGS, NOT WORDS. Nothing here prefills a section, offers a default
   * phrase or suggests text. A note whose sentences a system wrote is a note nobody actually
   * examined the patient to produce, and the clinician's name goes on it regardless.
   *
   * A SECTION LEFT EMPTY IS RECORDED AS NOT RECORDED, by the server, in its own words - never as an
   * empty string, which reads as "examined and normal" to the next person to open the chart. */
  function wardGet(path) {
    return fbTok().then(function (t) {
      var h = {}; if (t) h.Authorization = "Bearer " + t;
      return fetch(qBase() + "/api/queue/ward/" + path, { headers: h, credentials: "include" });
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function wardPost(path, body) {
    return fbTok().then(function (t) {
      var h = { "Content-Type": "application/json" }; if (t) h.Authorization = "Bearer " + t;
      return fetch(qBase() + "/api/queue/ward/" + path, { method: "POST", headers: h, credentials: "include", body: JSON.stringify(body) });
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  function loadNoteTemplates() {
    if (st.tplLoaded || st.tplLoading) return;
    st.tplLoading = true;
    wardGet("templates?orgId=" + encodeURIComponent(st.hospitalId || "")).then(function (d) {
      st.tplLoading = false; st.tplLoaded = true;
      st.templates = (d && d.ok && d.templates) || [];
      /* An empty list is STATED rather than shown as an empty dropdown: "this hospital has not
       * configured any" and "they failed to load" look identical otherwise, and only one of them is
       * something a clinician should wait for. */
      st.tplErr = (d && d.ok) ? "" : ((d && d.detail) || "Templates could not be loaded.");
      if (st.tab === "note") paint();
    }).catch(function () {
      st.tplLoading = false; st.tplLoaded = true; st.templates = [];
      st.tplErr = "Templates could not be loaded.";
      if (st.tab === "note") paint();
    });
  }

  function saveNote() {
    var tplId = st.noteTplId || "";
    if (!tplId) { st.noteMsg = "Choose a template first."; paint(); return; }
    /* A note belongs to a VISIT. Opened from a search rather than from the queue there is no ticket,
     * so there is no encounter to file it against - and the server derives the encounter from the
     * ticket precisely so this client never computes one. Refused with the reason rather than posted
     * against a guessed id, which would file the note under an encounter that does not exist. */
    if (!st.ticketId) { st.noteMsg = "This patient was not opened from today's queue, so there is no visit to file a note against. Open them from the queue."; paint(); return; }
    var tpl = (st.templates || []).filter(function (t) { return t.id === tplId; })[0];
    var sections = {};
    ((tpl && tpl.sections) || []).forEach(function (s) {
      var el = document.getElementById("oe-nt-" + s.key);
      if (el && el.value.trim()) sections[s.key] = el.value.trim();
    });
    st.noteSaving = true; st.noteMsg = ""; paint();
    wardPost("note", { orgId: st.hospitalId || "", templateId: tplId, ticketId: st.ticketId || "", sections: sections })
      .then(function (d) {
        st.noteSaving = false;
        /* Never "signed". writeTemplatedNote does not sign, and a screen that said so would be
         * claiming an authorisation the record does not carry. */
        st.noteMsg = (d && d.ok) ? "Note saved to the record. It is not signed." : ((d && d.detail) || "The note was not saved.");
        if (d && d.ok) st.noteSavedId = d.noteId || null;
        paint();
      })
      .catch(function () { st.noteSaving = false; st.noteMsg = "The note was not saved."; paint(); });
  }

  function noteTab(st) {
    if (st.tplLoading) return loadingBox("Loading templates…");
    var tpl = (st.templates || []).filter(function (t) { return t.id === st.noteTplId; })[0];
    var opts = '<option value="">Choose a template…</option>' +
      (st.templates || []).map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === st.noteTplId ? " selected" : "") + ">" + esc(t.title || t.id) + "</option>";
      }).join("");

    var body = !st.templates || !st.templates.length
      ? '<p class="oe-empty">' + esc(st.tplErr || "This hospital has not configured any note templates. Nothing here writes headings of its own.") + "</p>"
      : '<label class="oe-field">Template<select id="oe-nt-pick" class="oe-inp" data-e-act="ntpick">' + opts + "</select></label>" +
        (tpl
          ? ((tpl.sections || []).map(function (s) {
              return '<label class="oe-field">' + esc(s.title || s.key) + (s.required ? " *" : "") +
                '<textarea id="oe-nt-' + esc(s.key) + '" class="oe-inp" rows="3"></textarea></label>';
            }).join("") +
            '<div class="oe-actions"><button class="oe-btn primary" data-e-act="ntsave"' + (st.noteSaving ? " disabled" : "") + ">" +
            (st.noteSaving ? "Saving…" : "Save note") + "</button></div>" +
            /* Said on the screen, every time, because it is the difference between a note and a
             * signed note and nothing else on this page says which this is. */
            '<p class="oe-note">' + ms("info") + "The headings come from your hospital. Nothing is written for you, a section you leave empty is recorded as not recorded, and saving does not sign the note.</p>")
          : '<p class="oe-empty">Choose a template to see its headings.</p>') +
        (st.noteMsg ? '<p class="oe-note">' + ms("info") + esc(st.noteMsg) + "</p>" : "");

    return '<section class="oe-sec"><h3>Consultation note</h3>' + body + "</section>";
  }

  function oncoGet(path) {
    return fbTok().then(function (t) {
      var h = {}; if (t) h.Authorization = "Bearer " + t;
      return fetch(qBase() + "/api/queue/onco" + path, { method: "GET", headers: h, credentials: "include" });
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, ok: r.ok, d: d || {} }; }, function () { return { status: r.status, ok: r.ok, d: {} }; }); });
  }
  // Real nurse/doctor read (GAP-1 fix): fetch one cycle + its append-only admin records over
  // GET /onco/cycle. The test/Phase-5 injection seam (opts.oncoCycle in openProfile, below) stays
  // untouched for existing tests; this is the path a session with NO local memory of the cycle (a
  // fresh device/reload - the real-world nurse case) must use instead. adminRecords is folded onto
  // administrationSequence so onco-nurse.js's giveList/adminTable (unchanged, still pure) read ground
  // truth exactly like they already do for a locally-appended record.
  function loadOncoCycle(cycleId) {
    if (!cycleId) return;
    oncoGet("/cycle?cycleId=" + encodeURIComponent(cycleId)).then(function (res) {
      if (!res.ok || res.d.ok === false || !res.d.cycle) return;
      var cyc = res.d.cycle;
      cyc.administrationSequence = res.d.adminRecords || cyc.administrationSequence || [];
      st.oncoCycle = cyc;
      // Never clobber an already-loaded FULL plan (it carries lockedTemplate.drugs the give-list
      // needs) - only seed a minimal stand-in when nothing else populated st.oncoPlan at all.
      if (!st.oncoPlan && res.d.plan) {
        st.oncoPlan = { protocolId: res.d.plan.protocolId, ghisPatientId: res.d.plan.ghisPatientId, intent: res.d.plan.intent,
          confirmedDoses: cyc.confirmedDoses || [],
          // the fetched nurse-safe template carries drug names/routes/days + premeds so the give-list
          // renders on a fresh nurse device (it has NO dose formulas); fall back to the header only.
          lockedTemplate: res.d.plan.lockedTemplate || { name: res.d.plan.name, cycleLengthDays: res.d.plan.cycleLengthDays } };
      }
      paint();
    }).catch(function () {});
  }
  // The ONLY place that writes a treatment plan. One confirm() gate covers the whole create-then-
  // activate sequence; nothing is posted before the tap, and on tap exactly these two calls fire, in
  // order: create the plan (draft), then confirm it (draft -> active) with any staged overrides.
  function oncoCreateAndActivate() {
    var draft = st.oncoDraft; if (!draft) return;
    if ((draft.overrides || []).some(function (o) { return !o || !String(o.reason || "").trim(); })) return;   // defensive; button is already disabled here
    if (!confirmed("Create and activate this treatment plan for the patient?")) return;
    var body = { hospitalId: st.hospitalId || "", ghisPatientId: st.patient.mrn || "", protocolId: draft.protocolId, intent: draft.intent || "", patientParams: draft.params || {} };
    oncoPost("/plan", body).then(function (res) {
      if (res.status === 501 || res.d.error === "onco_write_disabled") { toast("This is being set up and is not live yet."); return; }
      if (!res.ok || res.d.ok === false || !res.d.plan) { toast("Could not create the treatment plan. Please try again."); return; }
      var planId = res.d.plan.planId;
      // physicianConfirmed:true is the doctor's explicit CONFIRM & ACTIVATE (this tap already passed the
      // confirmed() gate above); the server pre-activation gate requires it, so activation is never automatic.
      return oncoPost("/plan/confirm", { planId: planId, overrides: draft.overrides || [], physicianConfirmed: true }).then(function (res2) {
        if (res2.d && typeof res2.d.error === "string" && res2.d.error.indexOf("activation_blocked") === 0) { toast("Cannot activate yet: complete doses, evidence, clearance info and resolve any VERIFY first."); return; }
        if (!res2.ok || res2.d.ok === false) { toast("Plan created but could not confirm. Please retry the confirm."); return; }
        st.oncoDraft = null; st.oncoOverrideDraft = {}; st.oncoPlan = res2.d.plan || res.d.plan;
        toast("Treatment plan created and activated.");
        paint();
      });
    }).catch(function () { toast("Could not complete the request. Please try again."); });
  }

  // ---- Phase G: [Add to EMR] - structured EMR write of the ACTIVATED plan --------------------------
  // EXPLICIT physician action, one confirm() gate then exactly one POST. Never automatic: it can only be
  // reached from the button, which only renders once plan.status === "active" (post CONFIRM & ACTIVATE).
  // Sends the GHIS session token in its own header (X-Ghis-Token) - the route needs GHIS auth to write.
  function oncoAddToEmr() {
    var plan = st.oncoPlan; if (!plan || plan.status !== "active") return;
    if (!confirmed("Add this activated treatment plan to the patient's EMR?")) return;
    var g = ghisAuth();
    oncoPost("/plan/emr", {
      planId: plan.planId,
      diagnosis: (st.assessVals && st.assessVals.provisional_diagnosis) || "",
      patientName: (st.patient && st.patient.name) || "",
    }, { "X-Ghis-Token": g.token }).then(function (res) {
      if (res.status === 501 || res.d.error === "onco_write_disabled" || res.d.error === "emr_write_disabled") { toast("This is being set up and is not live yet."); return; }
      if (res.status === 401 || res.d.error === "ghis_auth_required") { toast("Connect to the hospital EMR (Ward Sync) first."); return; }
      if (!res.ok || res.d.ok === false) { toast("Could not add to EMR. Please try again."); return; }
      var emr = res.d.emr || {};
      toast(emr.pdfAttached ? "Added to EMR (protocol sheet attached)." : (emr.pdf ? "Protocol sheet ready to attach to the EMR." : "Added to EMR."));
    }).catch(function () { toast("Could not complete the request. Please try again."); });
  }

  // ---- Phase 5: nurse execution - start a drug (record administration), complete the cycle ---------
  // Staged confirm: the actual-dose/reaction inputs are staged silently (setField, above) into
  // st.oncoAdminDraft keyed by the SAME "<cycleId>:<drugId>" string the [Start] button carries; the
  // tap itself is the ONE confirm() gate, then exactly one POST to /onco/admin fires. No dose is ever
  // computed here - `actual` is whatever the nurse typed (or null), never derived from the plan.
  function oncoStart(arg) {
    var i = String(arg || "").indexOf(":"), cycleId = i < 0 ? arg : arg.slice(0, i), drugId = i < 0 ? "" : arg.slice(i + 1);
    var cycle = st.oncoCycle; if (!cycle || cycle.cycleId !== cycleId) return;
    var draft = (st.oncoAdminDraft && st.oncoAdminDraft[arg]) || {};
    var actual = null;
    if (draft.dose != null && draft.dose !== "") { var n = Number(draft.dose); if (isFinite(n)) actual = n; }
    if (!confirmed("Record this dose as given?")) return;
    var now = Date.now();
    oncoPost("/admin", { cycleId: cycleId, planId: st.oncoPlan && st.oncoPlan.planId, drugId: drugId,
      actual: actual, administered: true, startTime: now, endTime: now, reaction: draft.reaction || "" })
      .then(function (res) {
        if (res.status === 501 || res.d.error === "onco_write_disabled") { toast("This is being set up and is not live yet."); return; }
        if (!res.ok || res.d.ok === false || !res.d.admin) { toast("Could not record the administration. Please try again."); return; }
        cycle.administrationSequence = (cycle.administrationSequence || []).concat([res.d.admin]);
        if (st.oncoAdminDraft) delete st.oncoAdminDraft[arg];
        toast("Administration recorded.");
        paint();
      }).catch(function () { toast("Could not complete the request. Please try again."); });
  }
  // [Complete cycle]: one confirm() gate, then exactly one POST to /onco/cycle/complete
  // (administering -> done, guarded server-side by _canTransition).
  function oncoComplete(cycleId) {
    var cycle = st.oncoCycle; if (!cycle || cycle.cycleId !== cycleId) return;
    if (!confirmed("Complete this chemotherapy cycle?")) return;
    oncoPost("/cycle/complete", { cycleId: cycleId }).then(function (res) {
      if (res.status === 501 || res.d.error === "onco_write_disabled") { toast("This is being set up and is not live yet."); return; }
      if (!res.ok || res.d.ok === false || !res.d.cycle) { toast("Could not complete the cycle. Please try again."); return; }
      st.oncoCycle = res.d.cycle;
      toast("Cycle completed.");
      paint();
    }).catch(function () { toast("Could not complete the request. Please try again."); });
  }

  // ---- Phase 5 gap-fix: DOCTOR cycle management (create / pre-chemo clearance / confirm to ready).
  // Every write here is one confirm() gate then exactly one POST, mirroring oncoCreateAndActivate/
  // oncoStart/oncoComplete above. Doctor-only (server-gated CAPS.EMR_TREAT) - the nurse view never
  // renders this panel (oncoCyclePanelHtml is only called from the doctor branch of oncoTab).
  function oncoCreateCycle(cycleNo) {
    var plan = st.oncoPlan; if (!plan || !cycleNo) return;
    if (!confirmed("Create cycle " + cycleNo + " for this treatment plan?")) return;
    oncoPost("/cycle", { planId: plan.planId, cycleNo: cycleNo }).then(function (res) {
      if (res.status === 501 || res.d.error === "onco_write_disabled") { toast("This is being set up and is not live yet."); return; }
      if (!res.ok || res.d.ok === false || !res.d.cycle) { toast("Could not create the cycle. Please try again."); return; }
      st.oncoCycle = res.d.cycle;
      st.oncoClearanceDraft = {};
      toast("Cycle " + cycleNo + " created.");
      paint();
    }).catch(function () { toast("Could not complete the request. Please try again."); });
  }
  // [Resolve clearance]: sends the doctor's per-check attestation (toggled "on" -> "ok", untouched ->
  // "not_reviewed") + the chosen overall status. `by` is deliberately NOT sent - the server always
  // derives it from the authenticated actor (functions/api/queue/[[path]].js), never a client value.
  function oncoResolveClearance(cycleId) {
    var cycle = st.oncoCycle; if (!cycle || cycle.cycleId !== cycleId) return;
    var draft = st.oncoClearanceDraft || {};
    var status = draft.status || "";
    if (!status) { toast("Select a clearance status first."); return; }
    var tmpl = (st.oncoPlan && st.oncoPlan.lockedTemplate) || {};
    var names = tmpl.clearanceChecks || [];
    var checks = names.map(function (name) { return { name: name, status: (draft.checks && draft.checks[name]) ? "ok" : "not_reviewed" }; });
    if (!confirmed('Resolve pre-chemo clearance as "' + status + '"?')) return;
    oncoPost("/cycle/clearance", { cycleId: cycleId, checks: checks, status: status }).then(function (res) {
      if (res.status === 501 || res.d.error === "onco_write_disabled") { toast("This is being set up and is not live yet."); return; }
      if (!res.ok || res.d.ok === false || !res.d.cycle) { toast("Could not resolve clearance. Please try again."); return; }
      st.oncoCycle = res.d.cycle;
      toast("Clearance resolved: " + status + ".");
      paint();
    }).catch(function () { toast("Could not complete the request. Please try again."); });
  }
  // [Confirm cycle to ready]: belt-and-suspenders - the button itself is already disabled (see
  // onco-protocols.js _buildCyclePanel) unless cycle.clearance.status === "cleared"; this guard is a
  // second, independent check on the SAME state, never a way around the server's real gate
  // (confirmCycle throws clearance_not_resolved regardless of what the client sends).
  function oncoConfirmCycleReady(cycleId) {
    var cycle = st.oncoCycle; if (!cycle || cycle.cycleId !== cycleId) return;
    if (!cycle.clearance || cycle.clearance.status !== "cleared") return;
    if (!confirmed("Confirm this cycle as ready for administration?")) return;
    oncoPost("/cycle/confirm", { cycleId: cycleId }).then(function (res) {
      if (res.status === 501 || res.d.error === "onco_write_disabled") { toast("This is being set up and is not live yet."); return; }
      if (!res.ok || res.d.ok === false || !res.d.cycle) { toast("Could not confirm the cycle. Please try again."); return; }
      st.oncoCycle = res.d.cycle;
      toast("Cycle confirmed and ready for administration.");
      paint();
    }).catch(function () { toast("Could not complete the request. Please try again."); });
  }

  // ---- Phase 6: Protocol PDF (reuses the ThoreX print pipeline unchanged) --------------------------
  // Built PURELY from what is already in state (st.oncoPlan / st.oncoCycle - the exact same objects
  // the matrix and nurse view already read); no fetch, no write. onco-protocol-report.js reads every
  // dose off the plan/cycle itself (single source of truth, never recomputed here).
  function oncoPrintProtocol() {
    var plan = st.oncoPlan; if (!plan) return;
    var R = G.SMD_ONCOREPORT;
    if (!R || !R.buildProtocolSheet) { toast("Print is not available on this build."); return; }
    var html = R.buildProtocolSheet(plan, {
      cycle: st.oncoCycle,
      patientName: (st.patient && st.patient.name) || "",
      diagnosis: (st.assessVals && st.assessVals.provisional_diagnosis) || "",
    });
    oncoExportHtmlDoc(html, "StewardMD-" + (plan.protocolId || "protocol") + "-" + (plan.planId || ""));
  }
  // Fallback: share the HTML document as a file (older builds without the native PDF renderer).
  // Copied from thorex-screens.js's nativeShareHtml (same Filesystem/Share dance, oncology strings).
  function oncoShareHtml(html, filename) {
    try {
      var P = G.Capacitor && G.Capacitor.Plugins;
      if (P && P.Filesystem && P.Filesystem.writeFile && P.Filesystem.getUri && P.Share && P.Share.share) {
        var name = filename + ".html";
        P.Filesystem.writeFile({ path: name, data: html, directory: "CACHE", encoding: "utf8" })
          .then(function () { return P.Filesystem.getUri({ path: name, directory: "CACHE" }); })
          .then(function (r) { return P.Share.share({ title: "StewardMD - Protocol sheet", files: [r.uri], dialogTitle: "Save as PDF / Print / Share" }); })
          .catch(function () { toast("Export unavailable on this device."); });
        return;
      }
    } catch (e) {}
    toast("Export not available on this device.");
  }
  // Write the finished HTML document out. Native -> render a REAL PDF (VisionOcr.htmlToPdf) and share
  // it; fall back to sharing the HTML file if the native renderer is not present. Web -> hidden-iframe
  // print (the browser print dialog offers "Save as PDF"). Copied verbatim (~15 lines) from
  // thorex-screens.js's exportHtmlDoc - the ~15-line dual-path pipeline the plan called for reusing.
  // The native path is device-only (per the iOS build gotcha); this file only wires it, never tests it.
  /* ── RxChoice™ in the OPD consult (rxchoice-ui.js, flag smd_rxchoice) ───────────────────────────
   * The same opt-in layer the prescription pad offers, over the consult's OWN medication list. It
   * reads what has been prescribed and shows products from the StewardMD Drug Database carrying the
   * same therapy at different prices. It writes NOTHING back into the EMR: the OPD medication fields
   * are a write-back surface that is server-gated (QUEUE_EMR_WRITE, with PRESCRIBE server-blocked),
   * so a brand chosen here is recorded in the RxChoice audit trail and shown to the doctor, and the
   * doctor changes the order themselves if they want it. Inert with the flag off: no button renders.
   *
   * In OPD a medication is a single text string ("Tab Paracetamol 650", or a GHIS drug name), which
   * is also the product name, so it is passed as BOTH the drug and the brand - the brand-name
   * endpoint is what resolves it to a database record. A line it cannot resolve says so per line. */
  function rxcAvailable() { try { return !!(G.SMD_RXCHOICE_FLAGS && G.SMD_RXCHOICE_FLAGS.on() && G.SMD_RXCHOICE_UI && G.SMD_RXCHOICE_UI.available()); } catch (e) { return false; } }
  function rxcButton() {
    return rxcAvailable() ? '<button class="oe-btn" data-oe-act="rx-rxchoice">' + ms("savings") + "RxChoice\u2122 - same therapy, smarter price</button>" : "";
  }
  /* One RxChoice line per prescribed medication. Sources, in order: the assessment plan's "Rx:" lines
   * (what the doctor wrote this visit), else the medication list on record, else the open draft. */
  function rxcLines(st) {
    var out = [];
    var split = function (text) {
      // "Tab Paracetamol 650 1 tab TDS 5 days" -> product text + the dose/freq/duration tail.
      var t = String(text || "").trim(), low = t.toLowerCase();
      var fm = low.match(/\b(od|bd|bid|tds|tid|qid|qds|hs|sos|prn|q4h|q6h|q8h|q12h)\b/);
      var dm = low.match(/(\d+(?:\.\d+)?)\s*(days?|weeks?|months?)/);
      var dzm = t.match(/(\d+(?:\.\d+)?\s*(?:ml|tabs?|tablets?|caps?|capsules?|puffs?|drops?))/i);
      var head = t;
      if (fm) head = t.slice(0, fm.index).trim();
      head = head.replace(/(\d+(?:\.\d+)?\s*(?:ml|tabs?|tablets?|caps?|capsules?|puffs?|drops?))\s*$/i, "").trim();
      return { product: head || t, dose: dzm ? dzm[1] : "", freq: fm ? fm[1].toUpperCase() : "", duration: dm ? (dm[1] + " " + dm[2]) : "" };
    };
    var plan = rxLinesFromPlan(st.assessVals || {}).rx;
    plan.forEach(function (l) { var p = split(l); out.push({ drug: p.product, brand: p.product, dose: p.dose, freq: p.freq, duration: p.duration }); });
    if (!out.length) (st.medications || []).forEach(function (m) {
      var nm = String(m.drugText || m.drug || "").trim(); if (!nm) return;
      out.push({ drug: nm, brand: nm, dose: m.dosage || m.dose || "", freq: m.frequency || "", duration: m.duration || "" });
    });
    // Clinic (local/shared) patients keep their prescriptions in the on-device store, not in GHIS.
    if (!out.length && typeof usesLocal === "function" && usesLocal(st.source) && _localStore && _localStore.listPrescriptions) {
      try {
        (_localStore.listPrescriptions((st.patient || {}).mrn) || []).forEach(function (x) {
          var nm = String(x.drug || "").trim(); if (!nm) return;
          out.push({ drug: nm, brand: nm, dose: x.dose || "", freq: x.freq || "", duration: x.duration || "" });
        });
      } catch (e) {}
    }
    if (!out.length) {
      var d = st.medDraft || {};
      var nm2 = String((d.drug && d.drug.name) || d.drug || "").trim();
      if (nm2) out.push({ drug: nm2, brand: nm2, dose: d.dose || d.qty || "", freq: d.frequency || "", duration: d.duration || "" });
    }
    return out;
  }
  function openRxChoice(st) {
    if (!rxcAvailable()) return;
    var lines = rxcLines(st);
    if (!lines.length) { try { G.toast && G.toast("Prescribe a medication first"); } catch (e) {} return; }
    // onSelect is deliberately absent: there is no EMR field for RxChoice to write. The panel records
    // the doctor's choice in its own audit trail and shows it; the order itself stays the doctor's.
    G.SMD_RXCHOICE_UI.open({ lines: lines, prescriptionId: (typeof oeDocId === "function" ? oeDocId() : null) || null });
  }

  // ---- One-tap prescription sheet: build a branded Rx from the consult, share to WhatsApp / print / PDF.
  // Reuses oncoExportHtmlDoc (native real-PDF share sheet -> WhatsApp, else share-HTML, else web print). No
  // server, no PHI in logs: the doctor picks WhatsApp in the OS share sheet. ----
  function waShareOn() {
    return !!(G.SMD_WA_SHARE && G.SMD_WA_SHARE.on && G.SMD_WA_SHARE.on());
  }
  function waDeid(text, ptName) {
    if (!text) return "";
    if (G.SMD_WA_SHARE_CORE && G.SMD_WA_SHARE_CORE.deidentifyText) {
      return G.SMD_WA_SHARE_CORE.deidentifyText(text, { patientName: ptName || "", redactFn: G.SMD_redactPHI });
    }
    return String(text);
  }
  function clinicMedsList(ps) {
    if (usesLocal(ps.source) && _localStore && _localStore.listPrescriptions && ps.patient && ps.patient.mrn) {
      return (_localStore.listPrescriptions(ps.patient.mrn) || []).map(function (x) {
        return [x.drug, x.dose, x.freq, x.duration].filter(Boolean).join(" ");
      }).filter(Boolean);
    }
    return [];
  }
  function clinicMeta() {
    try { return (G.SMD_RX && G.SMD_RX.getClinic && G.SMD_RX.getClinic()) || {}; } catch (e) { return {}; }
  }
  function rxLinesFromPlan(v) {
    var plan = String((v && v.management_plan) || ""), rx = [], ix = [], adv = [];
    plan.split(/\n+/).forEach(function (l) {
      l = l.trim(); if (!l) return;
      if (/^Rx:\s*/i.test(l)) rx.push(l.replace(/^Rx:\s*/i, ""));
      else if (/^Ix:\s*/i.test(l)) ix.push(l.replace(/^Ix:\s*/i, ""));
      else adv.push(l);
    });
    return { rx: rx, ix: ix, adv: adv };
  }
  /* ---- Stage 2 prescription (flag smd_opd_rx2, default OFF) -----------------------------------
   * Letterhead, paper, second print language, repeat-last-visit and favourites/templates.
   * With the flag off, rxSheetHtml and the Medications tabs render exactly as before. */
  var _rx2Prof = { degree: "", speciality: "" };
  try { if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("smd:profile-loaded", function (e) { var d = (e && e.detail) || {}; _rx2Prof = { degree: d.degree || "", speciality: d.speciality || "" }; }); } catch (e) {}
  function rx2On() {
    try { if (G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool) return !!G.SMD_QUEUE_FLAGS.bool("smd_opd_rx2"); } catch (e) {}
    try { return !!(G.localStorage && G.localStorage.getItem("smd_opd_rx2") === "1"); } catch (e) { return false; }
  }
  function rx2Get(k) { try { return (G.localStorage && G.localStorage.getItem(k)) || ""; } catch (e) { return ""; } }
  function rx2Set(k, v) { try { if (G.localStorage) G.localStorage.setItem(k, String(v)); } catch (e) {} }
  function rx2Paper() { return rx2Get("smd_opd_rx_paper") === "A5" ? "A5" : "A4"; }
  function rx2Lang() { var v = rx2Get("smd_opd_rx_lang"); return v && v !== "en" ? v : ""; }
  function rx2Sign() { try { return (G.SMD_RX && G.SMD_RX.getSign && G.SMD_RX.getSign()) || ""; } catch (e) { return ""; } }
  function rx2Verified() { try { return !!(G.SMD_RX && G.SMD_RX._verifiedSync && G.SMD_RX._verifiedSync()); } catch (e) { return false; } }
  function rx2RegNo() { try { return (G.SMD_RX && G.SMD_RX._regNoSync && G.SMD_RX._regNoSync()) || ""; } catch (e) { return ""; } }
  function rx2Qual(ps) {
    var q = (ps && (ps.qualification || ps.doctorQualification)) || "";
    if (!q) q = [_rx2Prof.degree, _rx2Prof.speciality].filter(Boolean).join(", ");
    return q;
  }
  /* Exact-match translation only: a heading or instruction is translated only when its English
   * text matches a reviewed catalogue string word for word. Anything else stays English. */
  function rx2TrExact(enText, lang) {
    if (!lang || !enText || !(G.WSQI18n && G.WSQI18n._catalogs && G.WSQI18n.t)) return null;
    var en = G.WSQI18n._catalogs.en || {}, k, hit = null;
    for (k in en) { if (Object.prototype.hasOwnProperty.call(en, k) && en[k] === enText) { hit = k; break; } }
    if (!hit) return null;
    var out = null; try { out = G.WSQI18n.t(hit, null, lang); } catch (e) {}
    return out && out !== enText ? String(out) : null;
  }
  function rx2InstrFor(line, lang) {
    if (!lang || !line || typeof line !== "object" || !(G.WSQI18n && G.WSQI18n._catalogs && G.WSQI18n.t)) return [];
    var out = [], en = G.WSQI18n._catalogs.en || {}, k;
    var fields = [line.instruction, line.instructions, line.freq, line.frequency];
    fields.forEach(function (field) {
      var want = String(field == null ? "" : field).trim().toLowerCase();
      if (!want) return;
      for (k in en) {
        if (!Object.prototype.hasOwnProperty.call(en, k) || k.indexOf("rx.instr.") !== 0) continue;
        var enStr = String(en[k] || "");
        if (enStr && enStr.trim().toLowerCase() === want) {
          var tr = null; try { tr = G.WSQI18n.t(k, null, lang); } catch (e) {}
          if (tr && tr !== enStr && out.indexOf(String(tr)) < 0) out.push(String(tr));
        }
      }
    });
    return out;
  }
  function rx2MedName(m) {
    if (m == null) return "";
    if (typeof m !== "object") return String(m);
    return String(m.drugText || m.drug || m.name || m.text || "");
  }
  function rx2TranslatedBlock(meds, lang) {
    if (!lang || !(G.WSQI18n && G.WSQI18n._catalogs)) return "";
    var e2 = function (s) { return String(s == null ? "" : s).replace(/[&<>]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]; }); };
    var head = rx2TrExact("Medications", lang);
    var perMed = (meds || []).map(function (m) {
      var trs = rx2InstrFor(m, lang);
      if (!trs.length) return "";
      return '<div class="p-tr-med"><div class="p-tr-name">' + e2(rx2MedName(m)) + "</div><ul>" + trs.map(function (t) { return "<li>" + e2(t) + "</li>"; }).join("") + "</ul></div>";
    }).filter(Boolean);
    if (!head && !perMed.length) return "";
    var auth = rx2TrExact("The English prescription is the authoritative one. Medicine names, doses, diagnoses, results and anything else your care team recorded are printed in English only.", lang);
    return '<aside class="p-tr" lang="' + e2(lang) + '">' + (auth ? '<p class="p-tr-auth">' + e2(auth) + "</p>" : "") +
      (head ? "<h3>" + e2(head) + "</h3>" : "") + perMed.join("") + "</aside>";
  }
  var _rx2LangLoading = false, _rx2LangTried = false;
  function rx2LoadLangs() {
    if (!rx2On() || _rx2LangTried) return Promise.resolve(false);
    _rx2LangTried = true;
    return new Promise(function (resolve) {
      rx2EnsurePrintLang(rx2Lang(), function () {
        var ok = !!(G.WSQI18n && G.WSQI18n.languages);
        st.rx2LangError = !ok;
        paint();
        resolve(ok);
      });
    });
  }
  function rx2EnsurePrintLang(lang, cb) {
    cb = cb || function () {};
    if (G.WSQI18n && G.WSQPrint) { if (lang && G.WSQPrint.ensureLoaded) G.WSQPrint.ensureLoaded(lang, cb); else cb(); return; }
    if (_rx2LangLoading || typeof document === "undefined" || !document.createElement) { cb(); return; }
    _rx2LangLoading = true;
    var load = (G.smdLazy) ? G.smdLazy : function (src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; (document.head || document.documentElement).appendChild(s); }); };
    load("/wardsynq/site/i18n.js?v=68").then(function () { return load("/wardsynq/site/print-lang.js?v=30"); }).then(function () {
      _rx2LangLoading = false;
      if (lang && G.WSQPrint && G.WSQPrint.ensureLoaded) G.WSQPrint.ensureLoaded(lang, cb); else cb();
    }, function () { _rx2LangLoading = false; cb(); });
  }
  /* Favourites: this doctor, this device. Only drug, dose, frequency and duration are stored. */
  function rx2FavKey() {
    var who = "doctor"; try { who = (G.SMD_ACCOUNT && G.SMD_ACCOUNT.uid && G.SMD_ACCOUNT.uid()) || (st && st.author) || "doctor"; } catch (e) {}
    return "smd_opd_rxfav_" + String(who).replace(/[^\w.-]+/g, "_");
  }
  function rx2Favs() { try { var a = JSON.parse(rx2Get(rx2FavKey()) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function rx2Effective(l) {
    if (!l) return { drug: "", dose: "", freq: "", duration: "", text: "", remarks: "", instruction: "" };
    if (l.edited) return { drug: String(l.text || "").trim(), dose: "", freq: "", duration: "", text: String(l.text || ""), remarks: String(l.remarks || ""), instruction: String(l.instruction || "") };
    return { drug: String(l.drug || l.text || ""), dose: String(l.dose || ""), freq: String(l.freq || l.frequency || ""), duration: String(l.duration || ""), text: String(l.text || rx2LineText(l)), remarks: String(l.remarks || ""), instruction: String(l.instruction || "") };
  }
  function rx2SetLineText(l, text) { if (!l) return; l.text = String(text == null ? "" : text); l.edited = true; delete l.drugId; }
  function rx2PickChoice(l, idx) { var c = l && l.rx2Choices && l.rx2Choices[+idx]; if (!c) return; l.drugId = String(c.id || ""); l.drug = String(c.name || l.drug || ""); l.saveError = ""; l.rx2Choices = null; }
  function rx2SaveFav(line) {
    if (!line) return false;
    var eff = rx2Effective(line);
    var item = { drug: String(eff.drug || "").trim(), dose: String(eff.dose || "").trim(), freq: String(eff.freq || "").trim(), duration: String(eff.duration || "").trim() };
    if (!item.drug) return false;
    var a = rx2Favs(), dup = a.some(function (x) { return x.drug === item.drug && x.dose === item.dose && x.freq === item.freq && x.duration === item.duration; });
    if (!dup) { a.push(item); rx2Set(rx2FavKey(), JSON.stringify(a)); }
    return true;
  }
  function rx2LineText(l) { return [l.drug || l.text || "", l.dose || "", l.freq || l.frequency || "", l.duration || ""].filter(Boolean).join(" "); }
  function rx2MakeLine(x) {
    var rem = String((x && (x.remarks != null ? x.remarks : x.remark)) || "");
    var instr = String((x && (x.instruction || x.instructions || x.adminInstructions || x.adminInstr)) || "");
    if (instr && rem.indexOf(instr) < 0) rem = rem ? instr + ". " + rem : instr;
    var l = { drug: String((x && (x.drug || x.drugText || x.text)) || ""), dose: String((x && (x.dose || x.dosage)) || ""), freq: String((x && (x.freq || x.frequency)) || ""), duration: String((x && x.duration) || ""), instruction: instr, remarks: rem, checked: false, edited: false };
    if (x && (x.drugId || x.id)) l.drugId = String(x.drugId || x.id);
    l.text = rx2LineText(l);
    return l;
  }
  function rx2Draft(label, lines, patientMrn) {
    return { label: String(label || ""), patientMrn: String(patientMrn || ""), lines: (lines || []).map(rx2MakeLine).filter(function (l) { return !!l.text; }) };
  }
  function rx2DraftForPatient(draft, mrn) {
    if (!draft) return null;
    if (!draft.patientMrn || !mrn || draft.patientMrn !== String(mrn)) return null;
    return draft;
  }
  function rx2InsertFav(i) {
    var mrn = (st.patient || {}).mrn || "";
    if (!mrn) { toast("This patient has no ID yet"); return; }
    var fv = rx2Favs()[+i]; if (fv) { st.rx2Draft = rx2Draft("Favourite", [fv], mrn); paint(); }
  }
  function rx2InsertTemplate(i) {
    var mrn = (st.patient || {}).mrn || "";
    if (!mrn) { toast("This patient has no ID yet"); return; }
    var tp = rx2Templates()[+i]; if (tp) { st.rx2Draft = rx2Draft("Template: " + (tp.name || ""), tp.lines || [], mrn); paint(); }
  }
  var RX2_MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  /* GHIS dates are day-first (DD-MON-YYYY, e.g. "01-Aug-2026 10:00"). Parse explicitly, never Date.parse. */
  function rx2ParseDateTime(s) {
    if (s == null || s === "") return 0;
    var str = String(s).trim(), m, d, mo, y, hh = 0, mi = 0;
    m = /^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(str);
    if (m) { mo = RX2_MON[m[2].slice(0, 3).toLowerCase()]; if (mo == null) return 0; d = +m[1]; y = +m[3]; hh = +(m[4] || 0); mi = +(m[5] || 0); }
    else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(str))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; hh = +(m[4] || 0); mi = +(m[5] || 0); }
    else if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(str))) { d = +m[1]; mo = +m[2] - 1; y = +m[3]; hh = +(m[4] || 0); mi = +(m[5] || 0); }
    else return 0;
    if (!(d >= 1 && d <= 31 && mo >= 0 && mo <= 11 && hh <= 23 && mi <= 59)) return 0;
    var dt = new Date(y, mo, d, hh, mi);
    return (dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d) ? dt.getTime() : 0;
  }
  function rx2TsOf(x) { var ts = x && Number(x.ts); return (ts && isFinite(ts)) ? ts : rx2ParseDateTime(x && x.dateTime); }
  /* Previous visit only: the most recent calendar day before today in this patient's own list. */
  function rx2PreviousVisit(list, nowMs) {
    var now = new Date(nowMs || Date.now()); if (isNaN(now.getTime())) now = new Date();
    var todayKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate(), days = {}, order = [];
    (list || []).forEach(function (x) {
      var ts = rx2TsOf(x);
      var d = ts ? new Date(ts) : null; if (!d || isNaN(d.getTime())) return;
      var key = d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
      if (key === todayKey) return;
      if (!days[key]) { days[key] = { ts: ts, date: d, lines: [] }; order.push(key); }
      if (ts > days[key].ts) days[key].ts = ts;
      days[key].lines.push(x);
    });
    if (!order.length) return null;
    order.sort(function (a, b) { return days[b].ts - days[a].ts; });
    var best = days[order[0]];
    var label = ""; try { label = best.date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); } catch (e) { label = fmtClinicDate(best.ts); }
    return { dateLabel: label, lines: best.lines.slice().sort(function (a, b) { return rx2TsOf(a) - rx2TsOf(b); }) };
  }
  function rx2CheckLines(lines, ps) {
    var out = [], texts = (lines || []).map(function (l) { var e = rx2Effective(l); return [e.text || rx2LineText(l), e.remarks].filter(Boolean).join(" "); }).filter(Boolean);
    if (!texts.length) return out;
    var allergies = (ps && ps.assessVals && ps.assessVals.Known_allergies_details) || "";
    try {
      if (typeof checkAllergyConflicts !== "function") throw new Error("missing");
      checkAllergyConflicts(allergies, texts.join("\n")).forEach(function (c) {
        out.push({ severity: "high", drug: c.drug, message: "Documented allergy to " + c.allergy + ", but " + c.drug + " is in this draft. Check before saving." });
      });
    } catch (e) { out.push({ severity: "high", drug: "", message: "Allergy check could not run. Check by hand." }); }
    try {
      if (!(G.SMD_SCRIBESAFETY && G.SMD_SCRIBESAFETY.check)) throw new Error("missing");
      var rows = (lines || []).map(function (l) { var e = rx2Effective(l); return { drug: e.drug, dose: e.dose, freq: e.freq, duration: e.duration, remarks: e.remarks, instruction: e.instruction }; });
      var sf = _scribeSafetyCheck(rows, _scribeSafetyCtx(ps || {}));
      if (!sf || !Array.isArray(sf.findings)) throw new Error("missing");
      if (sf.failedEngines && sf.failedEngines.length) out.push({ severity: "high", drug: "", message: "Interaction check could not run. Check by hand." });
      _safetyRows(sf.findings).forEach(function (f) { out.push(f); });
    } catch (e) { out.push({ severity: "high", drug: "", message: "Interaction check could not run. Check by hand." }); }
    return out;
  }
  function rx2Templates() { try { return (G.SMD_RX && G.SMD_RX._templates && G.SMD_RX._templates()) || []; } catch (e) { return []; } }
  function rx2PanelHtml(s) {
    if (!rx2On()) return "";
    var paper = rx2Paper(), lang = rx2Lang(), favs = rx2Favs(), tpls = rx2Templates();
    var langOpts = '<option value="">English only</option>';
    var langs = [];
    try { if (G.WSQI18n && G.WSQI18n.languages) langs = G.WSQI18n.languages().filter(function (l) { return l.code !== "en"; }); } catch (e) {}
    if (langs.length) langOpts += langs.map(function (l) { return '<option value="' + esc(l.code) + '"' + (l.code === lang ? " selected" : "") + ">English and " + esc(l.name) + "</option>"; }).join("");
    else if (lang) langOpts += '<option value="' + esc(lang) + '" selected>' + esc(lang) + "</option>";
    var favBtns = favs.length ? favs.map(function (f, i) { return '<button type="button" class="oe-btn" style="min-height:44px" data-oe-act="rx2-fav-ins:' + i + '">' + ms("star") + esc(rx2LineText(f)) + "</button>"; }).join("") : '<span class="oe-note">No favourites yet. Star a medicine line to save one here.</span>';
    var tplBtns = tpls.length ? tpls.map(function (t, i) { return '<button type="button" class="oe-btn" style="min-height:44px" data-oe-act="rx2-tpl:' + i + '">' + ms("prescriptions") + esc(t.name || "Template") + " (" + ((t.lines || []).length) + ")</button>"; }).join("") : "";
    return '<div class="oe-draft"><div class="oe-draft-h">' + ms("prescriptions") + "<b>Prescription options</b></div>" +
      '<div class="oe-checks" role="group" aria-label="Paper size"><span>Paper</span>' +
      ["A4", "A5"].map(function (p) { return '<button type="button" class="oe-btn' + (paper === p ? " primary" : "") + '" style="min-height:44px" data-oe-act="rx2-paper:' + p + '" aria-pressed="' + (paper === p) + '">' + p + "</button>"; }).join("") + "</div>" +
      '<label class="oe-field"><span>Print language</span><select class="oe-inp" data-oe-inp="rx2-lang" style="min-height:44px">' + langOpts + "</select></label>" + (s && s.rx2LangError ? '<p class="oe-note" role="alert">Other languages could not be loaded</p>' : "") +
      '<button type="button" class="oe-btn" style="min-height:44px" data-oe-act="rx2-repeat">' + ms("history") + "Repeat last visit medicines</button>" +
      '<div class="oe-checks">' + favBtns + "</div>" + (tplBtns ? '<div class="oe-checks">' + tplBtns + "</div>" : "") +
      "</div>" + rx2DraftHtml(s);
  }
  function rx2DraftHtml(s) {
    var d = rx2DraftForPatient(s && s.rx2Draft, s && s.patient && s.patient.mrn);
    if (!d || !d.lines.length) return "";
    var findings = rx2CheckLines(d.lines, s);
    var rows = d.lines.map(function (l, i) {
      return '<div class="oe-row static"><label class="oe-check" style="min-height:44px"><input type="checkbox" data-oe-inp="rx2-tick:' + i + '"' + (l.checked ? " checked" : "") + "><span>Use</span></label>" +
        '<span class="oe-row-b"><input class="oe-inp" data-oe-inp="rx2-edit:' + i + '" value="' + esc(l.text) + '" aria-label="Medicine ' + (i + 1) + '"><input class="oe-inp" data-oe-inp="rx2-rem:' + i + '" value="' + esc(l.remarks || "") + '" placeholder="Remarks" aria-label="Remarks for medicine ' + (i + 1) + '"></span>' +
        '<button type="button" class="oe-btn" style="min-height:44px;min-width:44px" data-oe-act="rx2-star:' + i + '" aria-label="Save this line as a favourite">' + ms("star") + "</button>" + (l.saveError ? '<span class="oe-note" role="alert">' + esc(l.saveError) + "</span>" : "") +
        ((l.rx2Choices && l.rx2Choices.length) ? '<span class="oe-checks">' + l.rx2Choices.map(function (c, ci) { return '<button type="button" class="oe-btn" style="min-height:44px" data-oe-act="rx2-choice:' + i + ":" + ci + '">' + esc(c.name || "") + "</button>"; }).join("") + "</span>" : "") + "</div>";
    }).join("");
    return '<div class="oe-draft"><div class="oe-draft-h">' + ms("edit_note") + "<b>" + esc(d.label) + "</b></div>" +
      '<p class="oe-note">' + ms("info") + "<span>Draft only. Tick each medicine you want, edit the text if needed, then save. Nothing is saved or sent until you tap Save ticked medicines.</span></p>" +
      rows +
      (findings.length ? '<div class="oe-note" role="alert">' + ms("gpp_maybe") + "<span>" + findings.map(function (f) { return esc(f.message || f.drug || ""); }).filter(Boolean).join(" ") + "</span></div>" : "") +
      '<div class="oe-checks"><button type="button" class="oe-btn primary" style="min-height:44px" data-oe-act="rx2-save">' + ms("save") + "Save ticked medicines</button>" +
      '<button type="button" class="oe-btn" style="min-height:44px" data-oe-act="rx2-discard">Discard draft</button></div></div>';
  }
  function rx2LoadRepeat() {
    var mrn = (st.patient || {}).mrn || "", prev = null;
    if (!mrn) { toast("This patient has no ID yet"); return; }
    if (usesLocal(st.source) && _localStore && _localStore.listPrescriptions && mrn) prev = rx2PreviousVisit(_localStore.listPrescriptions(mrn), Date.now());
    else prev = rx2PreviousVisit((st.medications || []).map(function (m) { return { drug: m.drugText || m.drug || "", dose: m.dosage || m.dose || "", freq: m.frequency || "", duration: m.duration || "", dateTime: m.dateTime || "", ts: m.ts || 0 }; }), Date.now());
    if (!prev || !prev.lines.length) { toast("No previous visit medicines found for this patient."); return; }
    st.rx2Draft = rx2Draft("From last visit, " + prev.dateLabel, prev.lines, mrn);
    paint();
  }
  /* The same hospital drug search the normal medicine form uses (runWardsynqCatalogSearch). */
  function rx2SearchHospitalDrug(name) {
    return fbTok().then(function (t) {
      if (!t) return [];
      return fetch(qBase() + "/api/queue/inv-catalog?kind=medication&sessionId=" + encodeURIComponent(st.sessionId || "") + "&orgId=" + encodeURIComponent(st.orgId || st.hospitalId || "") + "&q=" + encodeURIComponent(name), { headers: { Authorization: "Bearer " + t } })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (d2) { return (d2 && d2.rows) || []; })
        .catch(function () { return []; });
    }).catch(function () { return []; });
  }
  function rx2ResolveTicked(ticked) {
    var chain = Promise.resolve(), ready = [];
    ticked.forEach(function (l) {
      chain = chain.then(function () {
        if (l.drugId) { ready.push(l); return; }
        var name = rx2Effective(l).drug;
        return rx2SearchHospitalDrug(name).then(function (rows) {
          var exact = (rows || []).filter(function (r) { return r && r.id && String(r.name || "").trim().toLowerCase() === String(name || "").trim().toLowerCase(); });
          if (exact.length === 1) { l.drugId = String(exact[0].id); ready.push(l); }
          else { l.checked = true; l.saveError = "Choose this medicine from the hospital list"; l.rx2Choices = (rows || []).filter(function (r) { return r && r.id; }); }
        });
      });
    });
    return chain.then(function () { return ready; });
  }
  function rx2SaveTicked() {
    var d = rx2DraftForPatient(st.rx2Draft, (st.patient || {}).mrn);
    if (!d) { toast("This draft is not for the patient in front of you."); return Promise.resolve(false); }
    var ticked = d.lines.filter(function (l) { return l.checked; });
    if (!ticked.length) { toast("Tick at least one medicine first."); return Promise.resolve(false); }
    if (st.source === "wardsynq") {
      return rx2ResolveTicked(ticked).then(function (ready) {
        if (!ready.length) { paint(); return false; }
        return rx2SaveTickedReady(d, ready);
      });
    }
    return rx2SaveTickedReady(d, ticked);
  }
  function rx2SaveTickedReady(d, ticked) {
    var findings = rx2CheckLines(ticked, st);
    if (findings.length && !confirmed("Medicine checks:\n" + findings.map(function (f) { return "- " + (f.message || f.drug || "Check this medicine"); }).join("\n") + "\n\nSave the ticked medicines anyway?")) return Promise.resolve(false);
    if (usesLocal(st.source) && _localStore && _localStore.addPrescription) {
      ticked.forEach(function (l) {
        var e = rx2Effective(l);
        try {
          _localStore.addPrescription(st.patient.mrn, { drug: e.drug, dose: e.dose, freq: e.freq, duration: e.duration, remarks: e.remarks }, { author: st.author || "" });
          var ix = d.lines.indexOf(l); if (ix >= 0) d.lines.splice(ix, 1);
        } catch (err) { l.checked = true; l.saveError = "Could not save this medicine. Try again."; }
      });
      var failed = ticked.filter(function (l) { return d.lines.indexOf(l) >= 0; }).length;
      st.rx2Draft = d.lines.length ? d : null; loadTimeline(); toast(failed ? failed + " could not be saved. See the lines still ticked." : "Medicines saved to this patient record."); paint(); return Promise.resolve(!failed);
    }
    var chain = Promise.resolve();
    ticked.forEach(function (l) {
      chain = chain.then(function () {
        // Another patient was opened while saving: stop, never write the rest to them.
        if (!rx2DraftForPatient(d, (st.patient || {}).mrn)) return;
        return new Promise(function (resolve) {
          var e = rx2Effective(l);
          st.medDraft = { drug: { name: e.drug, id: l.drugId || "", sub: "" }, route: "", form: "", dose: e.dose, qty: e.dose, frequency: e.freq, duration: e.duration, remarks: e.remarks };
          submitPrescribe(function (ok, reason) {
            if (ok) { var ix = d.lines.indexOf(l); if (ix >= 0) d.lines.splice(ix, 1); }
            else { l.checked = true; l.saveError = String(reason || "Save was not completed. Check and try again."); }
            resolve();
          });
        });
      });
    });
    return chain.then(function () {
      if (!rx2DraftForPatient(d, (st.patient || {}).mrn)) { toast("You opened another patient. The remaining medicines were not saved."); return false; }
      st.rx2Draft = d.lines.length ? d : null; paint(); return true;
    });
  }

  function rxSheetHtml(ps, shareOpts) {
    shareOpts = shareOpts || {};
    var deid = !!shareOpts.deidentified;
    var v = ps.assessVals || {}, p = ps.patient || {}, ptName = p.name || "";
    var e2 = function (s) { return String(s == null ? "" : s).replace(/[&<>]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]; }); };
    var parts = rxLinesFromPlan(v);
    var medObjs = parts.rx.length ? [] : (ps.medications || []).filter(function (m) { return !!((m.drugText || m.drug || "") + [m.dosage, m.frequency, m.duration].filter(Boolean).join("")); });
    var meds = parts.rx.length ? parts.rx : (ps.medications || []).map(function (m) { return (m.drugText || m.drug || "") + [m.dosage, m.frequency, m.duration].filter(Boolean).map(function (x) { return " " + x; }).join(""); }).filter(Boolean);
    if (!meds.length) { meds = clinicMedsList(ps); medObjs = (usesLocal(ps.source) && _localStore && _localStore.listPrescriptions && ps.patient && ps.patient.mrn) ? (_localStore.listPrescriptions(ps.patient.mrn) || []) : []; }
    var ix = parts.ix.slice(), adv = parts.adv.slice();
    var dx = v.provisional_diagnosis || "", ref = v.refered_management_plan || "";
    if (deid) {
      meds = meds.map(function (m) { return waDeid(m, ptName); });
      ix = ix.map(function (x) { return waDeid(x, ptName); });
      adv = adv.map(function (x) { return waDeid(x, ptName); });
      dx = waDeid(dx, ptName);
      ref = waDeid(ref, ptName);
    }
    var doctor = ps.author || ps.ghisDoctorName || "";
    var today = ""; try { today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); } catch (e) {}
    var li = function (a) { return a.map(function (x) { return "<li>" + e2(x) + "</li>"; }).join(""); };
    var sec = function (t, arr) { return arr.length ? '<div class="rx-sec"><h3>' + t + "</h3><ul>" + li(arr) + "</ul></div>" : ""; };
    var ptLine = deid
      ? '<span><b>Patient (de-identified)</b></span>' + ([p.age ? p.age + "y" : "", p.sex].filter(Boolean).length ? "<span>" + e2([p.age ? p.age + "y" : "", p.sex].filter(Boolean).join(", ")) + "</span>" : "")
      : '<span><b>' + e2(p.name || "Patient") + "</b></span>" + (p.displayId || p.mrn ? "<span>ID: " + e2(p.displayId || p.mrn) + "</span>" : "");
    var footHtml = shareOpts.includeFooter === false
      ? '<div class="rx-foot">Not valid without the prescriber\'s signature</div>'
      : (shareOpts.waShare
        ? '<div class="rx-foot">Sent via StewardMD &middot; Not valid without the prescriber\'s signature</div>'
        : '<div class="rx-foot">Generated with StewardMD &middot; Not valid without the prescriber\'s signature</div>');
    var rx2 = rx2On() && !deid, rx2Head = "", rx2SignHtml = "", rx2PaperCss = "", rx2MedsHtml = "";
    if (rx2) {
      var c2 = clinicMeta(), qual = rx2Qual(ps), reg = rx2RegNo(), verified = rx2Verified(), sign = rx2Sign(), paper = rx2Paper();
      var cLines = [];
      if (c2.name) cLines.push('<div style="font-size:17px;font-weight:700;color:#0e6e63">' + e2(c2.name) + "</div>");
      if (c2.address) cLines.push('<div style="font-size:12px;color:#333">' + e2(c2.address) + "</div>");
      if (c2.phone) cLines.push('<div style="font-size:12px;color:#333">' + e2(c2.phone) + "</div>");
      if (doctor) cLines.push('<div style="font-size:13px;color:#14202b;margin-top:4px">' + e2(doctor) + "</div>");
      if (qual) cLines.push('<div style="font-size:12px;color:#5a7184">' + e2(qual) + "</div>");
      cLines.push('<div style="font-size:12px;color:#333">Reg. No. ' + (verified && reg ? e2(reg) : "______________________") + "</div>");
      rx2Head = '<div class="rx-letterhead" style="border-bottom:3px solid #0e6e63;padding-bottom:10px;margin-bottom:12px">' + cLines.join("") + "</div>";
      rx2SignHtml = '<div class="rx-sign">' + (sign ? '<img alt="Doctor signature" src="' + e2(sign) + '" style="max-width:200px;max-height:64px">' : "") +
        '<div class="ln">' + e2(doctor || "Signature") + "</div>" + (qual ? '<div style="font-size:12px;color:#5a7184">' + e2(qual) + "</div>" : "") +
        '<div style="font-size:12px;color:#333">Reg. No. ' + (verified && reg ? e2(reg) : "______________________") + "</div></div>";
      rx2PaperCss = "@page{size:" + paper + ";margin:12mm}body{max-width:" + (paper === "A5" ? "520px" : "720px") + "}";
      var lang2 = shareOpts.lang || rx2Lang();
      var head2 = lang2 ? rx2TrExact("Medications", lang2) : null;
      var auth2 = lang2 ? rx2TrExact("The English prescription is the authoritative one. Medicine names, doses, diagnoses, results and anything else your care team recorded are printed in English only.", lang2) : null;
      rx2MedsHtml = meds.length ? '<div class="rx-sec"><h3>Medications</h3>' + (head2 ? '<div class="p-tr-head" lang="' + e2(lang2) + '">' + e2(head2) + "</div>" : "") + (auth2 ? '<p class="p-tr-auth">' + e2(auth2) + "</p>" : "") + "<ul>" + meds.map(function (m, mi) { var trs = (lang2 && medObjs[mi]) ? rx2InstrFor(medObjs[mi], lang2) : []; return "<li>" + e2(m) + (trs.length ? '<div class="p-tr" lang="' + e2(lang2) + '">' + trs.map(function (t) { return "<div>" + e2(t) + "</div>"; }).join("") + "</div>" : "") + "</li>"; }).join("") + "</ul></div>" : "";
    }
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prescription</title><style>' +
      'body{font:14px/1.5 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#14202b;margin:0;padding:24px;max-width:720px}' + rx2PaperCss +
      '.rx-hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0e6e63;padding-bottom:12px;margin-bottom:14px}' +
      '.rx-hd h1{font-size:20px;margin:0;color:#0e6e63}.rx-hd .rx-sym{font-size:34px;color:#0e6e63;font-weight:700;line-height:1}' +
      '.rx-pt{display:flex;flex-wrap:wrap;gap:6px 22px;font-size:13px;color:#333;margin-bottom:14px}.rx-pt b{color:#14202b}' +
      '.rx-sec{margin:12px 0}.rx-sec h3{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#5a7184;margin:0 0 6px;border-bottom:1px solid #e2e8ec;padding-bottom:3px}' +
      '.rx-sec ul{margin:0;padding-left:20px}.rx-sec li{margin:3px 0}.rx-dx{font-size:15px;font-weight:600;margin:8px 0 4px}' +
      '.rx-sign{margin-top:40px;text-align:right;font-size:13px;color:#333}.rx-sign .ln{border-top:1px solid #999;width:200px;margin-left:auto;padding-top:4px}' +
      '.rx-foot{margin-top:22px;font-size:11px;color:#94a3b8;text-align:center;border-top:1px solid #e2e8ec;padding-top:8px}' +
      '</style></head><body>' + rx2Head +
      '<div class="rx-hd"><div><h1>Prescription</h1>' + (doctor ? '<div style="font-size:13px;color:#5a7184">' + e2(doctor) + "</div>" : "") + '</div><div class="rx-sym">&#8478;</div></div>' +
      '<div class="rx-pt">' + ptLine + (today ? "<span>Date: " + e2(today) + "</span>" : "") + "</div>" +
      (dx ? '<div class="rx-dx">Dx: ' + e2(dx) + "</div>" : "") +
      (rx2 ? rx2MedsHtml : sec("Medications", meds)) + sec("Investigations advised", ix) + sec("Advice", adv) +
      (ref ? sec("Referral", [ref]) : "") +
      (rx2 ? rx2SignHtml : '<div class="rx-sign"><div class="ln">Signature</div></div>') +
      footHtml + '</body></html>';
  }
  function shareRx() {
    if (!st.assessVals) { toast("Open the assessment first."); return; }
    if (waShareOn()) {
      var v = st.assessVals || {}, p = st.patient || {}, parts = rxLinesFromPlan(v), c = clinicMeta();
      var meds = parts.rx.length ? parts.rx : (st.medications || []).map(function (m) { return (m.drugText || m.drug || "") + [m.dosage, m.frequency, m.duration].filter(Boolean).map(function (x) { return " " + x; }).join(""); }).filter(Boolean);
      if (!meds.length) meds = clinicMedsList(st);
      var pv = [];
      if (p.name) pv.push("Patient: " + p.name);
      if (v.provisional_diagnosis) pv.push("Diagnosis: " + v.provisional_diagnosis);
      if (meds.length) pv.push("Medications:\n" + meds.map(function (m, i) { return (i + 1) + ". " + m; }).join("\n"));
      if (parts.ix.length) pv.push("Investigations: " + parts.ix.join(", "));
      if (parts.adv.length) pv.push("Advice: " + parts.adv.join("; "));
      G.SMD_WA_SHARE.openConfirm({
        docTitle: "Prescription",
        doctorName: st.author || st.ghisDoctorName || "",
        clinicName: c.name || "",
        patientName: p.name || "",
        patientPhone: st.phone || "",
        canPdf: true,
        canImage: false,
        docPreview: pv.join("\n"),
        onSendFile: function (ctx) {
          var html = rxSheetHtml(st, { waShare: true, deidentified: !!(ctx && ctx.deidentified), includeFooter: ctx ? ctx.includeFooter : true });
          return G.SMD_WA_SHARE.shareHtmlPdf(html, "Prescription-" + (ctx && ctx.deidentified ? "deidentified" : ((p.name) || "patient")), {
            title: "Prescription",
            text: (ctx && ctx.text) || ""
          });
        }
      });
      return;
    }
    oncoExportHtmlDoc(rxSheetHtml(st), "Prescription-" + ((st.patient && st.patient.name) || "patient"), "Prescription");
  }
  function followUpSheetHtml(ps, shareOpts) {
    shareOpts = shareOpts || {};
    var deid = !!shareOpts.deidentified;
    var v = ps.assessVals || {}, p = ps.patient || {}, ptName = p.name || "";
    var c = clinicMeta(), parts = rxLinesFromPlan(v);
    var e2 = function (s) { return String(s == null ? "" : s).replace(/[&<>]/g, function (c2) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c2]; }); };
    var doctor = ps.author || ps.ghisDoctorName || "";
    var today = ""; try { today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); } catch (e) {}
    var dx = v.provisional_diagnosis || "";
    var diet = v.diet_lifestyle_advice || "";
    var fu = v.follow_up_advice || "";
    var adv = parts.adv.slice();
    if (deid) {
      dx = waDeid(dx, ptName);
      diet = waDeid(diet, ptName);
      fu = waDeid(fu, ptName);
      adv = adv.map(function (x) { return waDeid(x, ptName); });
    }
    var ptLine = deid
      ? '<span><b>Patient (de-identified)</b></span>' + ([p.age ? p.age + "y" : "", p.sex].filter(Boolean).length ? "<span>" + e2([p.age ? p.age + "y" : "", p.sex].filter(Boolean).join(", ")) + "</span>" : "")
      : '<span><b>' + e2(p.name || "Patient") + "</b></span>" + (p.displayId || p.mrn ? "<span>ID: " + e2(p.displayId || p.mrn) + "</span>" : "");
    var sec = function (t, txt) { return txt ? '<div class="fu-sec"><h3>' + t + '</h3><p>' + e2(txt).replace(/\n/g, "<br>") + "</p></div>" : ""; };
    var footHtml = shareOpts.includeFooter === false ? "" : '<div class="fu-foot">Sent via StewardMD</div>';
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Follow-up &amp; lifestyle sheet</title><style>' +
      'body{font:14px/1.55 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#14202b;margin:0;padding:24px;max-width:720px}' +
      '.fu-hd{border-bottom:3px solid #0e6e63;padding-bottom:12px;margin-bottom:14px}.fu-hd h1{font-size:20px;margin:0;color:#0e6e63}' +
      '.fu-sub{font-size:13px;color:#5a7184;margin-top:3px}.fu-pt{display:flex;flex-wrap:wrap;gap:6px 20px;font-size:13px;color:#333;margin-bottom:14px}' +
      '.fu-sec{margin:12px 0}.fu-sec h3{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#5a7184;margin:0 0 6px;border-bottom:1px solid #e2e8ec;padding-bottom:3px}' +
      '.fu-sec p,.fu-sec ul{margin:0}.fu-sec ul{padding-left:20px}.fu-warn{margin:16px 0;padding:10px 14px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;font-size:12px;color:#991b1b}' +
      '.fu-foot{margin-top:22px;font-size:11px;color:#94a3b8;text-align:center;border-top:1px solid #e2e8ec;padding-top:8px}</style></head><body>' +
      '<div class="fu-hd"><h1>Follow-up &amp; Lifestyle Advice</h1>' +
        ([doctor, c.name, today].filter(Boolean).length ? '<div class="fu-sub">' + e2([doctor, c.name, today].filter(Boolean).join(" | ")) + "</div>" : "") +
      "</div>" +
      '<div class="fu-pt">' + ptLine + "</div>" +
      sec("Diagnosis / Focus", dx) +
      sec("Diet & Lifestyle Advice", diet) +
      (adv.length ? '<div class="fu-sec"><h3>Additional Plan Advice</h3><ul>' + adv.map(function (x) { return "<li>" + e2(x) + "</li>"; }).join("") + "</ul></div>" : "") +
      sec("Follow-up Instructions", fu) +
      '<div class="fu-warn"><b>When to return immediately:</b> Return or seek urgent care if symptoms worsen, or if you develop high fever, chest pain, severe breathlessness, confusion, or persistent vomiting.</div>' +
      footHtml + "</body></html>";
  }
  function shareFollowUp() {
    if (!st.assessVals) { toast("Open the assessment first."); return; }
    var v = st.assessVals || {}, p = st.patient || {}, parts = rxLinesFromPlan(v), c = clinicMeta();
    var hasAny = !!(String(v.diet_lifestyle_advice || "").trim() || String(v.follow_up_advice || "").trim() || parts.adv.length || String(v.provisional_diagnosis || "").trim());
    if (!hasAny) { toast("Add diet, lifestyle, or follow-up instructions first."); return; }
    var pv = [];
    if (p.name) pv.push("Patient: " + p.name);
    if (v.provisional_diagnosis) pv.push("Diagnosis: " + v.provisional_diagnosis);
    if (v.diet_lifestyle_advice) pv.push("Diet & lifestyle:\n" + v.diet_lifestyle_advice);
    if (parts.adv.length) pv.push("Advice: " + parts.adv.join("; "));
    if (v.follow_up_advice) pv.push("Follow-up:\n" + v.follow_up_advice);
    G.SMD_WA_SHARE.openConfirm({
      docTitle: "Follow-up & lifestyle sheet",
      doctorName: st.author || st.ghisDoctorName || "",
      clinicName: c.name || "",
      patientName: p.name || "",
      patientPhone: st.phone || "",
      canPdf: true,
      canImage: false,
      docPreview: pv.join("\n"),
      onSendFile: function (ctx) {
        var html = followUpSheetHtml(st, { waShare: true, deidentified: !!(ctx && ctx.deidentified), includeFooter: ctx ? ctx.includeFooter : true });
        return G.SMD_WA_SHARE.shareHtmlPdf(html, "FollowUp-" + (ctx && ctx.deidentified ? "deidentified" : ((p.name) || "patient")), {
          title: "Follow-up & lifestyle sheet",
          text: (ctx && ctx.text) || ""
        });
      }
    });
  }
  // ---- Referral letter: refer this patient to another doctor / department / hospital, with the clinical
  // record attached, shared over WhatsApp / print. Reuses the same export pipeline as the Rx sheet. ----
  function referralSheetHtml(st, toWhom, reason) {
    var v = st.assessVals || {}, p = st.patient || {};
    var e2 = function (s) { return String(s == null ? "" : s).replace(/[&<>]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]; }); };
    var doctor = st.author || st.ghisDoctorName || "";
    var today = ""; try { today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); } catch (e) {}
    var summary = "";
    try { summary = (typeof assessFindingsText === "function" ? assessFindingsText(v) : "") || ""; } catch (e) {}
    var row = function (t, val) { return val ? '<div class="rl-row"><span class="rl-k">' + t + "</span><div>" + e2(val).replace(/\n/g, "<br>") + "</div></div>" : ""; };
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Referral</title><style>' +
      'body{font:14px/1.55 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#14202b;margin:0;padding:24px;max-width:720px}' +
      '.rl-hd{border-bottom:3px solid #0e6e63;padding-bottom:12px;margin-bottom:14px}.rl-hd h1{font-size:20px;margin:0;color:#0e6e63}' +
      '.rl-row{display:flex;gap:12px;margin:8px 0}.rl-k{flex:0 0 130px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#5a7184;padding-top:2px}' +
      '.rl-sign{margin-top:40px;text-align:right;font-size:13px}.rl-sign .ln{border-top:1px solid #999;width:220px;margin-left:auto;padding-top:4px}' +
      '.rl-foot{margin-top:22px;font-size:11px;color:#94a3b8;text-align:center;border-top:1px solid #e2e8ec;padding-top:8px}</style></head><body>' +
      '<div class="rl-hd"><h1>Referral letter</h1>' + (doctor ? '<div style="font-size:13px;color:#5a7184">From: ' + e2(doctor) + "</div>" : "") + (today ? '<div style="font-size:12px;color:#94a3b8">' + e2(today) + "</div>" : "") + "</div>" +
      row("Refer to", toWhom) +
      row("Patient", (p.name || "Patient") + (p.displayId || p.mrn ? "  (ID: " + (p.displayId || p.mrn) + ")" : "")) +
      row("Diagnosis", v.provisional_diagnosis) +
      row("Reason", reason) +
      row("Clinical summary", summary) +
      row("Management so far", v.management_plan) +
      '<div class="rl-sign"><div class="ln">Referring doctor</div></div>' +
      '<div class="rl-foot">Shared securely from StewardMD</div></body></html>';
  }
  function shareReferral() {
    if (!st.assessVals) { toast("Open the assessment first."); return; }
    var toWhom = "", reason = "";
    try { toWhom = window.prompt("Refer to (doctor / department / hospital):", (st.assessVals.refered_management_plan || "")) || ""; } catch (e) {}
    try { reason = window.prompt("Reason for referral (optional):") || ""; } catch (e) {}
    oncoExportHtmlDoc(referralSheetHtml(st, toWhom, reason), "Referral-" + ((st.patient && st.patient.name) || "patient"), "Referral letter");
  }
  // ---- Medico-legal visit / discharge summary: the full consult record as a signed, timestamped document
  // (electronically-generated attribution line = the medico-legal attestation). Shareable / printable. ----
  function visitSummaryHtml(st, shareOpts) {
    shareOpts = shareOpts || {};
    var deid = !!shareOpts.deidentified;
    var v = st.assessVals || {}, p = st.patient || {}, ptName = p.name || "";
    var e2 = function (s) { return String(s == null ? "" : s).replace(/[&<>]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]; }); };
    var doctor = st.author || st.ghisDoctorName || "";
    var when = ""; try { when = new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); } catch (e) {}
    var parts = rxLinesFromPlan(v);
    var meds = parts.rx.length ? parts.rx : (st.medications || []).map(function (m) { return (m.drugText || m.drug || "") + [m.dosage, m.frequency, m.duration].filter(Boolean).map(function (x) { return " " + x; }).join(""); }).filter(Boolean);
    if (!meds.length) meds = clinicMedsList(st);
    var clean = function (val) { return deid ? waDeid(val, ptName) : val; };
    var row = function (t, val) { return val ? '<div class="vs-row"><span class="vs-k">' + t + "</span><div>" + e2(val).replace(/\n/g, "<br>") + "</div></div>" : ""; };
    var list = function (t, arr) { return arr && arr.length ? '<div class="vs-row"><span class="vs-k">' + t + '</span><ul style="margin:0;padding-left:18px">' + arr.map(function (x) { return "<li>" + e2(x) + "</li>"; }).join("") + "</ul></div>" : ""; };
    var vit = [
      v.Temp ? ("Temp: " + v.Temp + "°F") : "",
      (v.BP_SYS && v.BP_dia) ? ("BP: " + v.BP_SYS + "/" + v.BP_dia + " mmHg") : "",
      v.Pulse ? ("Pulse: " + v.Pulse + " /min") : "",
      v.respiratory ? ("RR: " + v.respiratory + " /min") : "",
      v.spo2 ? ("SpO2: " + v.spo2 + "%") : "",
      v.grbs ? ("GRBS: " + v.grbs + " mg/dL") : "",
      v.pain_score ? ("Pain: " + v.pain_score + "/10") : "",
      v.Height ? ("Height: " + v.Height + " cm") : "",
      v.Weight ? ("Weight: " + v.Weight + " kg") : "",
      v.BMI ? ("BMI: " + v.BMI) : "",
      v.bsa ? ("BSA: " + v.bsa + " m²") : ""
    ].filter(Boolean).join(" · ");
    var ptRow = deid
      ? row("Patient", "Patient (de-identified)" + ([p.age ? p.age + "y" : "", p.sex].filter(Boolean).length ? " (" + [p.age ? p.age + "y" : "", p.sex].filter(Boolean).join(", ") + ")" : ""))
      : row("Patient", (p.name || "Patient") + (p.displayId || p.mrn ? "  (ID: " + (p.displayId || p.mrn) + ")" : ""));
    var footHtml = shareOpts.includeFooter === false
      ? '<div class="vs-foot">Electronically generated' + (doctor ? " by " + e2(doctor) : "") + (when ? " on " + e2(when) : "") + "</div>"
      : (shareOpts.waShare
        ? '<div class="vs-foot">Electronically generated' + (doctor ? " by " + e2(doctor) : "") + (when ? " on " + e2(when) : "") + " &middot; Sent via StewardMD</div>"
        : '<div class="vs-foot">Electronically generated' + (doctor ? " by " + e2(doctor) : "") + (when ? " on " + e2(when) : "") + " via StewardMD &middot; a record of this consultation</div>");
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Visit summary</title><style>' +
      'body{font:14px/1.55 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#14202b;margin:0;padding:24px;max-width:760px}' +
      '.vs-hd{border-bottom:3px solid #0e6e63;padding-bottom:12px;margin-bottom:14px}.vs-hd h1{font-size:20px;margin:0;color:#0e6e63}' +
      '.vs-row{display:flex;gap:12px;margin:9px 0;border-bottom:1px solid #eef2f4;padding-bottom:9px}.vs-row:last-of-type{border-bottom:none}' +
      '.vs-k{flex:0 0 140px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#5a7184;padding-top:2px}' +
      '.vs-sign{margin-top:34px;text-align:right;font-size:13px}.vs-sign .ln{border-top:1px solid #999;width:220px;margin-left:auto;padding-top:4px}' +
      '.vs-foot{margin-top:20px;font-size:11px;color:#94a3b8;text-align:center;border-top:1px solid #e2e8ec;padding-top:8px}</style></head><body>' +
      '<div class="vs-hd"><h1>Visit summary</h1>' + (when ? '<div style="font-size:12px;color:#94a3b8">' + e2(when) + "</div>" : "") + "</div>" +
      ptRow +
      row("Chief complaints", clean(v.Chief_complaints_duration)) +
      row("History", clean(v.History_present_illness)) +
      row("Surgical History", clean(v.surgical_history)) +
      row("Vitals & Nutrition", vit) +
      row("Known Allergies", clean(v.Known_allergies_details)) +
      row("Ongoing Medications", clean(v.home_medications || v["val.treatment_received"])) +
      row("Diagnosis", clean(v.provisional_diagnosis)) +
      row("Differential Diagnosis", clean(v.differential_diagnosis)) +
      list("Investigations", deid ? parts.ix.map(function (x) { return waDeid(x, ptName); }) : parts.ix) +
      list("Medications Prescribed", deid ? meds.map(function (x) { return waDeid(x, ptName); }) : meds) +
      list("Advice", deid ? parts.adv.map(function (x) { return waDeid(x, ptName); }) : parts.adv) +
      row("Diet & Lifestyle", clean(v.diet_lifestyle_advice)) +
      row("Follow-up Instructions", clean(v.follow_up_advice)) +
      row("Referral", clean(v.refered_management_plan)) +
      '<div style="margin:16px 0;padding:10px 14px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;font-size:12px;color:#991b1b">' +
        '<b>Emergency Warning Signs / అత్యవసర సంకేతాలు:</b><br>' +
        'Return immediately if you develop high fever, severe breathlessness, chest pain, confusion, or persistent vomiting.<br>' +
        'తీవ్రమైన జ్వరం, శ్వాస ఆడకపోవడం, ఛాతీ నొప్పి లేదా వాంతులు వస్తే వెంటనే ఆసుపత్రికి రండి.' +
      '</div>' +
      '<div class="vs-sign"><div class="ln">' + (doctor ? e2(doctor) : "Treating doctor") + "</div></div>" +
      footHtml + "</body></html>";
  }
  function shareSummary() {
    if (!st.assessVals) { toast("Open the assessment first."); return; }
    if (waShareOn()) {
      var v = st.assessVals || {}, p = st.patient || {}, parts = rxLinesFromPlan(v), c = clinicMeta();
      var meds = parts.rx.length ? parts.rx : (st.medications || []).map(function (m) { return (m.drugText || m.drug || "") + [m.dosage, m.frequency, m.duration].filter(Boolean).map(function (x) { return " " + x; }).join(""); }).filter(Boolean);
      if (!meds.length) meds = clinicMedsList(st);
      var pv = [];
      if (p.name) pv.push("Patient: " + p.name);
      if (v.provisional_diagnosis) pv.push("Diagnosis: " + v.provisional_diagnosis);
      if (meds.length) pv.push("Medications: " + meds.join("; "));
      if (v.diet_lifestyle_advice) pv.push("Diet & lifestyle: " + v.diet_lifestyle_advice);
      if (v.follow_up_advice) pv.push("Follow-up: " + v.follow_up_advice);
      G.SMD_WA_SHARE.openConfirm({
        docTitle: "Visit summary",
        doctorName: st.author || st.ghisDoctorName || "",
        clinicName: c.name || "",
        patientName: p.name || "",
        patientPhone: st.phone || "",
        canPdf: true,
        canImage: false,
        docPreview: pv.join("\n"),
        onSendFile: function (ctx) {
          var html = visitSummaryHtml(st, { waShare: true, deidentified: !!(ctx && ctx.deidentified), includeFooter: ctx ? ctx.includeFooter : true });
          return G.SMD_WA_SHARE.shareHtmlPdf(html, "VisitSummary-" + (ctx && ctx.deidentified ? "deidentified" : ((p.name) || "patient")), {
            title: "Visit summary",
            text: (ctx && ctx.text) || ""
          });
        }
      });
      return;
    }
    oncoExportHtmlDoc(visitSummaryHtml(st), "VisitSummary-" + ((st.patient && st.patient.name) || "patient"), "Visit summary");
  }

  function oncoExportHtmlDoc(html, filename, title) {
    var name = (filename || "StewardMD-Protocol-sheet").replace(/[^\w.-]+/g, "-");
    toast("Building PDF...");
    if (G.SMD_IS_NATIVE) {
      var N = G.SMD_NATIVE;
      if (N && N.sharePdfFromHtml) {
        N.sharePdfFromHtml(html, name, title || "StewardMD - Protocol sheet").catch(function () {
          if (G.SMD_PDF && G.SMD_PDF.fromHtml) {
            G.SMD_PDF.fromHtml(html, name, title || "StewardMD - Protocol sheet").catch(function () { toast("PDF export failed."); });
          } else {
            toast("PDF export unavailable.");
          }
        });
        return;
      }
    }
    if (G.SMD_PDF && G.SMD_PDF.fromHtml) {
      G.SMD_PDF.fromHtml(html, name, title || "StewardMD - Protocol sheet").catch(function () {
        try {
          var ifr = document.createElement("iframe");
          ifr.setAttribute("aria-hidden", "true");
          ifr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0";
          document.body.appendChild(ifr);
          var d = ifr.contentWindow.document; d.open(); d.write(html); d.close();
          setTimeout(function () {
            try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch (e) {}
            setTimeout(function () { try { ifr.remove(); } catch (e) {} }, 1500);
          }, 350);
        } catch (e) { toast("Export unavailable."); }
      });
      return;
    }
    try {
      var ifr = document.createElement("iframe");
      ifr.setAttribute("aria-hidden", "true");
      ifr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0";
      document.body.appendChild(ifr);
      var d = ifr.contentWindow.document; d.open(); d.write(html); d.close();
      setTimeout(function () {
        try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch (e) {}
        setTimeout(function () { try { ifr.remove(); } catch (e) {} }, 1500);
      }, 350);
      return;
    } catch (e) {}
    toast("Export not available on this device.");
  }

  // ---- report detail: tap a lab/radiology row -> fetch + show the actual result (GHIS lab-detail / radiology-report) ----
  function openReport(kind, arg) {
    var parts = String(arg || "").split(":");
    st.report = { open: true, kind: kind, loading: true, err: "", data: null, title: kind === "lab" ? "Lab report" : "Radiology report" };
    paint();
    var a = ghisAuth(), url = kind === "lab"
      ? "/lab-detail?renderId=" + encodeURIComponent(parts[0] || "") + "&episodeId=" + encodeURIComponent(parts[1] || "")
      : "/radiology-report?resultid=" + encodeURIComponent(parts[0] || "") + "&type=" + encodeURIComponent(parts[1] || "manual");
    // The order row this tap came from, so the mirror below (if this fetch succeeds) can send the
    // SAME metadata the console already scraped, rather than re-deriving it from the URL parts.
    var orderRow = kind === "lab"
      ? (st.labs || []).filter(function (l) { return String(l.renderId || "") === parts[0] && String(l.episodeId || "") === parts[1]; })[0]
      : (st.radiology || []).filter(function (o) { return String(o.resultid || "") === parts[0]; })[0];
    fetch(a.base + url, { headers: authHeaders(), credentials: "include" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }, function () { return { ok: r.ok, d: {} }; }); })
      .then(function (res) {
        if (!st.report) return;
        if (!res.ok || res.d.error) { st.report.loading = false; st.report.err = res.d.error === "login_required" ? "Connect Ward Sync (GHIS) first." : "Could not load this report."; paint(); return; }
        st.report.loading = false; st.report.data = res.d; paint();
        // Mirror what GHIS just answered into the clinical record, best-effort, after the fact.
        // GHIS's read already happened and is unaffected by anything that follows; see
        // functions/_wardsynq/migrate-results.js for why this is a READ mirror, not a write.
        mirrorResult(kind === "lab" ? "lab" : "radiology", orderRow, res.d);
      })
      .catch(function () { if (st.report) { st.report.loading = false; st.report.err = "Could not load this report."; paint(); } });
  }
  // Fire-and-forget: post what GHIS just returned to the queue-session-authenticated mirror, so a
  // tenant with the "results" migration on can file it as a WardSynQ DiagnosticReport. Off (every
  // tenant today), the server does nothing with this and nothing here is visible to the doctor
  // either way — no toast, no error surfaced, because a missed mirror changes no clinical behaviour:
  // GHIS remains the source the doctor just read from.
  function mirrorResult(source, orderRow, detail) {
    if (!st.ticketId || !st.sessionId || !orderRow || !detail) return;
    fbTok().then(function (t) {
      if (!t) return;
      var body = { sessionId: st.sessionId, ticketId: st.ticketId, source: source, order: orderRow, detail: detail };
      fetch(qBase() + "/api/queue/result", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(body) }).catch(function () {});
    }).catch(function () {});
  }
  // #156 — fetch every lab report for a repeated test name so labTrendPanel can trend its numeric analytes.
  // Reuses the /lab-detail endpoint per order. Patient-switch guarded. Flag-gated OFF (validate on device).
  function openLabTrend(name) {
    var group = (st.labs || []).filter(function (l) { return (l.serviceName || l.testName) === name; });
    st.report = null; st.trend = { open: true, name: name, loading: true, reports: [], err: "" }; paint();
    var a = ghisAuth(), forPatient = st;
    Promise.all(group.map(function (l) {
      return fetch(a.base + "/lab-detail?renderId=" + encodeURIComponent(l.renderId || "") + "&episodeId=" + encodeURIComponent(l.episodeId || ""), { headers: authHeaders(), credentials: "include" })
        .then(function (r) { return r.ok ? r.json() : null; }, function () { return null; }).catch(function () { return null; });
    })).then(function (reps) {
      if (st !== forPatient || !st.trend) return;
      st.trend.loading = false; st.trend.reports = (reps || []).filter(Boolean);
      if (!st.trend.reports.length) st.trend.err = "Could not load the trend reports.";
      paint();
    }, function () { if (st === forPatient && st.trend) { st.trend.loading = false; st.trend.err = "Could not load the trend."; paint(); } });
  }
  // GHIS lab results can be HTML (histopath/culture narratives). Turn block tags into line breaks, drop the
  // rest, decode entities -> readable plain text (mirrors the server's htmlToText for radiology).
  function plainText(s) {
    return String(s == null ? "" : s)
      .replace(/<\s*(br|\/p|\/div|\/li|\/tr|\/h[1-6])\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#39;/g, "'").replace(/&quot;/gi, '"')
      .replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function abnormal(t) {
    var v = parseFloat(t.result); if (isNaN(v)) return false;
    if (t.low !== "" && t.low != null && !isNaN(parseFloat(t.low)) && v < parseFloat(t.low)) return true;
    if (t.high !== "" && t.high != null && !isNaN(parseFloat(t.high)) && v > parseFloat(t.high)) return true;
    return !!(t.critical && String(t.critical).trim() && String(t.critical).toLowerCase() !== "n");
  }
  function reportView(rp) {
    var body;
    if (rp.loading) body = loadingBox("Loading report…");
    else if (rp.err) body = errorBox(rp.err);
    else {
      var d = rp.data || {};
      if (rp.kind === "lab") {
        var meta = [d.group, d.department, d.reported && ("Reported " + d.reported)].filter(Boolean).join("  ·  ");
        // GHIS results are often HTML (histopath/culture narratives) -> render as readable text, not raw tags.
        var rows = (d.tests || []).map(function (t) {
          var res = plainText(t.result), abx = plainText(t.antibiogram);
          // long / multi-line narrative (histopathology, culture report) -> full-width readable block
          if (res.length > 70 || /\n/.test(res) || abx) {
            return '<div class="oe-lab-report"><div class="oe-lab-t">' + esc(t.test || "Report") + (t.units ? ' <span class="oe-lab-u">' + esc(t.units) + "</span>" : "") + "</div>" +
              (res ? '<div class="oe-rep-text">' + esc(res) + "</div>" : "") +
              (abx ? '<div class="oe-lab-abx">' + esc(abx) + "</div>" : "") + "</div>";
          }
          // short numeric value -> compact Test / Result / Reference row
          var ab = abnormal(t);
          return '<div class="oe-lab-row"><div class="oe-lab-t">' + esc(t.test || "") + "</div>" +
            '<div class="oe-lab-v' + (ab ? " abn" : "") + '">' + esc(res) + (t.units ? " " + esc(t.units) : "") + "</div>" +
            '<div class="oe-lab-r">' + esc(t.range || "") + "</div></div>";
        }).join("");
        body = (meta ? '<div class="oe-rep-meta">' + esc(meta) + "</div>" : "") + (rows ? '<div class="oe-lab-tbl"><div class="oe-lab-hd"><span>Test</span><span>Result</span><span>Reference</span></div>' + rows + "</div>" : '<div class="oe-empty sm">No values recorded in this report.</div>');
      } else {
        var meta2 = [d.testName, d.reported && ("Reported " + d.reported), d.doctor].filter(Boolean).join("  ·  ");
        body = (meta2 ? '<div class="oe-rep-meta">' + esc(meta2) + "</div>" : "") + (d.report ? '<div class="oe-rep-text">' + esc(d.report) + "</div>" : '<div class="oe-empty sm">No report text available yet.</div>');
      }
    }
    return '<div class="oe-report"><header class="oe-top">' +
      '<button class="oe-back" data-oe-act="report-close" title="Back" aria-label="Back">' + ms("arrow_back") + "</button>" +
      '<div class="oe-rep-title">' + esc(rp.title) + "</div>" +
      '<button class="oe-close" data-oe-act="report-close" title="Close" aria-label="Close">' + ms("close") + "</button></header>" +
      '<div class="oe-canvas">' + body + "</div></div>";
  }
  // Sources backed by the on-device localStore contract ({getConsult,saveConsult}): "local" = personal
  // My Clinic (single device), "shared" = Shared Clinic (multi-device, encrypted Drive sync). Both skip
  // GHIS profile/labs/assessment fetch and read/write through _localStore. The sync (for "shared") lives
  // behind saveConsult in the injected store, so the EMR overlay stays storage-agnostic.
  function usesLocal(s) { return s === "local" || s === "shared"; }
  function loadProfile(opts) {
    // Personal/shared clinic: no hospital profile/labs to fetch. WardSynQ-native hospital: same - labs/
    // radiology/medications are not migrated in this task, and there is no GHIS to fetch them from; the
    // Profile tab must not show "Connect Ward Sync (GHIS) first" for a hospital that has no GHIS.
    if (usesLocal(st.source) || st.source === "wardsynq") { st.loading = false; paint(); return; }
    var a = ghisAuth();
    var q = "?patientId=" + encodeURIComponent(opts.patientId || "") + "&recordNo=" + encodeURIComponent(opts.recordNo || "");
    var forPatient = st;   // guard: if the doctor opens another patient before this resolves, don't write A's labs onto B's chart
    fetch(a.base + "/profile" + q, { headers: authHeaders(), credentials: "include" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }); })
      .then(function (res) {
        if (st !== forPatient) return;
        var d = res.d;
        if (!res.ok || d.error === "login_required") { st.loading = false; st.error = "Connect Ward Sync (GHIS) first, then reopen the profile."; paint(); return; }
        st.loading = false; st.labs = d.labs || []; st.radiology = d.radiology || []; st.medications = d.medications || []; st.phone = d.phone || st.phone || "";
        paint();
      })
      .catch(function () { if (st !== forPatient) return; st.loading = false; st.error = "Could not load the patient profile."; paint(); });
  }
  // MaikOS vitals sync: fold the nurse's triage vitals into the assessment form (blank fields
  // only - anything the doctor or the store already filled wins). Triage keys are opd.html's
  // vitals object ({sbp,dbp,pulse,temp,spo2,rr,weight,grbs}); legacy aliases tolerated.
  function applyTicketVitals(v) {
    if (!v || typeof v !== "object") return false;
    st.ticketVitals = v;
    st.assessVals = st.assessVals || {};
    var fills = { BP_SYS: v.sbp || v.bpSys || "", BP_dia: v.dbp || v.bpDia || "", Pulse: v.pulse || "",
      Temp: v.temp || "", spo2: v.spo2 || "", respiratory: v.rr || "",
      Weight: v.weight || v.weightKg || "", grbs: v.grbs || "" };
    var changed = false, k;
    for (k in fills) { if (fills.hasOwnProperty(k) && !st.assessVals[k] && fills[k]) { st.assessVals[k] = fills[k]; changed = true; } }
    return changed;
  }
  // Last-resort parse of the nurse's one-line vitals text ("BP 128/82 mmHg · Pulse 78/min · …").
  // Structured data.vitals is always preferred; this covers entries written before it existed.
  function parseVitalsText(text) {
    var t = String(text || ""), v = {}, m;
    m = /BP\s*(\d+)\s*\/\s*(\d+)/i.exec(t); if (m) { v.sbp = m[1]; v.dbp = m[2]; }
    m = /Pulse\s*([\d.]+)/i.exec(t); if (m) v.pulse = m[1];
    m = /Temp\s*([\d.]+)/i.exec(t); if (m) v.temp = m[1];
    m = /SpO2\s*([\d.]+)/i.exec(t); if (m) v.spo2 = m[1];
    m = /\bRR\s*([\d.]+)/i.exec(t); if (m) v.rr = m[1];
    m = /\bWt\s*([\d.]+)/i.exec(t); if (m) v.weight = m[1];
    return v;
  }
  // No vitals rode on the ticket (older visit, or recorded after the queue list was read): read
  // the visit timeline for the nurse's kind:"vitals" entry instead. Once per open; prefills blank
  // fields and repaints so the banner + values appear without reopening the tab.
  function prefillVitalsFromTimeline() {
    if (!st.ticketId || !st.sessionId || st._vitalsPrefilled) return;
    st._vitalsPrefilled = true;
    var forPatient = st;
    fbTok().then(function (t) {
      if (st !== forPatient || !t) return;
      return fetch(qBase() + "/api/queue/timeline?sessionId=" + encodeURIComponent(st.sessionId) + "&ticketId=" + encodeURIComponent(st.ticketId), { headers: { Authorization: "Bearer " + t } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (st !== forPatient || !d) return;
          var tl = (d && d.timeline) || {};
          var entries = tl.entries || (Array.isArray(tl) ? tl : []);
          var found = null;
          for (var i = entries.length - 1; i >= 0; i--) {
            var e = entries[i] || {};
            if (String(e.kind || "").toLowerCase() !== "vitals") continue;
            found = (e.data && e.data.vitals) || parseVitalsText(e.text);
            break;
          }
          if (found && (found.sbp || found.pulse || found.temp || found.spo2 || found.rr || found.weight || found.grbs)) {
            if (applyTicketVitals(found) && st.assessLoaded) paint();
            else if (st.tab === "assess") paint();
          }
        });
    }).catch(function () {});
  }
  // Green "synced from triage" banner above the Initial Assessment when triage vitals exist.
  function vitalsSyncBanner() {
    var v = st.ticketVitals;
    if (!v || typeof v !== "object") return "";
    var sbp = v.sbp || v.bpSys || "", dbp = v.dbp || v.bpDia || "", pulse = v.pulse || "",
      temp = v.temp || "", spo2 = v.spo2 || "";
    if (!sbp && !dbp && !pulse && !temp && !spo2) return "";
    return '<div class="oe-vitals-synced" style="background:#e8f5e9;border:1px solid #a5d6a7;color:#2e7d32;padding:8px 12px;border-radius:8px;margin-bottom:12px;font-size:13px;font-weight:500;">✓ Vitals synced from triage: BP ' + esc(sbp || "?") + '/' + esc(dbp || "?") + ' · Pulse ' + esc(pulse || "?") + ' · Temp ' + esc(temp || "?") + '°F · SpO2 ' + esc(spo2 || "?") + '%</div>';
  }
  function loadAssessment() {
    if (st.source === "wardsynq") { loadWardsynqAssessment(); return; }
    // Personal/shared clinic: prefill from the on-device store (no GHIS fetch).
    if (usesLocal(st.source)) {
      st.assessLoaded = true; st.assessLoading = false; st.assessErr = "";
      st.assessVals = (_localStore && _localStore.getConsult) ? (_localStore.getConsult(st.patient.mrn) || {}) : {};
      if (st.ticketVitals) applyTicketVitals(st.ticketVitals); else prefillVitalsFromTimeline();
      paint(); return;
    }
    st.assessLoading = true; st.assessErr = ""; paint();
    var a = ghisAuth();
    var forPatient = st;   // guard: another patient opened mid-flight must not receive this patient's assessment values
    fetch(a.base + "/assessment?patientId=" + encodeURIComponent(st.patient.mrn || "") + "&episodeId=" + encodeURIComponent(st.episodeId || ""), { headers: authHeaders(), credentials: "include" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }); })
      .then(function (res) {
        if (st !== forPatient) return;
        st.assessLoading = false; st.assessLoaded = true;
        if (!res.ok || res.d.error === "login_required") st.assessErr = "Connect Ward Sync (GHIS) first, then reopen this tab.";
        else {
          st.assessVals = buildAssessVals(res.d.fields || []);
          // MaikOS vitals sync: triage vitals fill what the hospital draft left blank.
          if (st.ticketVitals) applyTicketVitals(st.ticketVitals); else prefillVitalsFromTimeline();
          // Keep the record id this form was loaded under. The save re-activates the visit server-side,
          // but if that activation does not stick (session moved on, another tab, a slow GHIS) the form
          // comes back blank with doc_id 0 and the server REFUSES rather than write an orphan — which is
          // the "GHIS: no_active_assessment" the doctor sees. Sending the id we just read gives the
          // server the fallback it already supports, so a good load makes the save survive that.
          st.assessDocId = oeFieldValue(res.d.fields, "Initial_Assessment_doc_id");
          // Authorised = signed off in GHIS = permanently locked there. Carried so the form can stop
          // offering Save on a record GHIS will no longer accept writes for.
          st.assessAuthorized = res.d.authorized || null;
        }
        paint();
      })
      .catch(function () { if (st !== forPatient) return; st.assessLoading = false; st.assessLoaded = true; st.assessErr = "Could not load the assessment form."; paint(); });
  }

  // WardSynQ-native hospital: this visit's saved note, back into the form. A note that could not be read is
  // an error, never a blank form - saving a blank form would replace the note.
  function loadWardsynqAssessment() {
    var forPatient = st;
    function fail() { if (st !== forPatient) return; st.assessLoading = false; st.assessLoaded = true; st.assessErr = "Could not load this patient's assessment. Check your connection, then open this tab again."; paint(); }
    if (!st.sessionId || !st.ticketId) { st.assessLoaded = true; st.assessVals = {}; paint(); return; }   // not opened from the queue: nothing can be saved either
    st.assessLoading = true; st.assessErr = ""; paint();
    fbTok().then(function (t) {
      if (!t) return fail();
      return fetch(qBase() + "/api/queue/assessment?sessionId=" + encodeURIComponent(forPatient.sessionId) + "&ticketId=" + encodeURIComponent(forPatient.ticketId), { headers: { Authorization: "Bearer " + t } })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }); })
        .then(function (res) {
          if (st !== forPatient) return;
          if (!res.ok || !res.d.ok) return fail();
          st.assessLoading = false; st.assessLoaded = true;
          st.assessVals = Object.assign({}, res.d.vals || {});
          st.assessVersion = res.d.version || 0;
          st.savedConsult = !!res.d.found;
          st.assessAuthorized = res.d.signedBy ? { by: res.d.signedByName || "", on: String(res.d.signedOn || "").slice(0, 10) } : null;
          if (!st.assessAuthorized) { if (st.ticketVitals) applyTicketVitals(st.ticketVitals); else prefillVitalsFromTimeline(); }
          paint();
        });
    }).catch(fail);
  }

  // Read one field out of the GHIS assessment form payload by its (prefix-stripped) name.
  function oeFieldValue(fields, name) {
    for (var i = 0; i < (fields || []).length; i++) {
      var f = fields[i];
      if (f && f.name === name) return f.value == null ? "" : String(f.value);
    }
    return "";
  }
  // The doc id to send with a save: "" when we never loaded a real one (0 / blank), so the server's
  // own guard still fires rather than us pushing a bogus id at it.
  function oeDocId() { var d = String(st.assessDocId || ""); return (d && d !== "0") ? d : ""; }
  // GHIS speaks in machine codes. A doctor mid-consult needs to know what to DO about it.
  function ghisSay(resp) {
    var r = String(resp || "");
    if (/no_saved_assessment/.test(r)) return "Save the assessment first, then authorise it.";
    if (/no_active_assessment/.test(r)) {
      // Keep the [tried ...] trace on screen. It names which activation attempts GHIS rejected, which
      // is the difference between diagnosing this in one report and guessing at it across three.
      var tried = (r.match(/\[tried [^\]]*\]/) || [""])[0];
      return "This visit is not open in " + emrLabel() + " right now. Reopen the patient from the queue, then save again - nothing you typed is lost. " + tried;
    }
    // The server's own plain sentences about an order are already written for the doctor.
    if (/^Order not (sent|confirmed)\./.test(r)) return r;
    if (/patient_mismatch/.test(r)) return emrLabel() + " returned a different patient's form, so the save was stopped. Reopen this patient and try again.";
    return r ? ("GHIS: " + r.slice(0, 90)) : "Could not complete the request. Please try again.";
  }

  // Every write: explicit confirm() -> POST. 501 / disabled -> clean "being set up" toast (never a raw error).
  function postWrite(path, body, okMsg, tl, onOk, onFail) {
    var fail = function (msg) { toast(msg); if (onFail) try { onFail(msg); } catch (e) {} };
    var a = ghisAuth(), was = st;   // the patient this write is for, whoever is on screen when GHIS answers
    fetch(a.base + path, { method: "POST", headers: authHeaders({ "Content-Type": "application/json" }), credentials: "include", body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, ok: r.ok, d: d || {} }; }); })
      .then(function (res) {
        var d = res.d;
        if (res.status === 501 || d.error === "emr_write_disabled" || d.error === "assessment_write_not_captured") { fail("This is being set up and is not live yet."); return; }
        if (res.status === 401 || d.error === "login_required") { fail("Connect Ward Sync (GHIS) first."); return; }
        if (!res.ok && !d.resp && path === "/inv-order") { fail("Order not confirmed. Check GHIS before you order it again."); return; }
        if (!res.ok || d.ok === false) { fail(ghisSay(d.resp)); return; }
        toast(okMsg);
        if (tl && tl.text) { addToTimeline(tl.kind, tl.text, tl.vals, tl.signOff, tl.order, tl.rx, was); setTimeout(loadTimeline, 600); }   // mirror this action into the visit summary + refresh the Profile timeline
        was.invDraft = {}; was.medDraft = {};
        if (onOk) try { onOk(); } catch (e) {}
        if (st === was) loadProfile({ patientId: st.patient.mrn || "", recordNo: st.recordNo || "" });
      })
      .catch(function () {
        // An order that lost its answer may still have reached GHIS: never invite a second one.
        fail(path === "/inv-order" ? "Order not confirmed. Check GHIS before you order it again." : "Could not complete the request. Please try again.");
      });
  }
  // WardSynQ-native hospital (source "wardsynq"): the assessment write goes DIRECTLY to the WardSynQ
  // record over the SAME /api/queue/timeline endpoint addToTimeline() already posts to for the GHIS
  // shadow mirror - but here it IS the save, not a best-effort mirror: a refusal is reported to the
  // doctor, never swallowed, and success means the WardSynQ record accepted it - no GHIS involved at
  // all. Firebase-authed (qBase/fbTok, same as addToTimeline), never _localStore.
  function wardsynqSay(d) {
    var err = d && d.error, why = (d && d.wardsynq && d.wardsynq.error) || "";
    if (why === "version_conflict") return "This note was changed by someone else since you opened it. Reopen the patient to see the latest, then add your changes.";
    if (why === "note_signed") return "This assessment is signed and locked. It can no longer be edited.";
    if (why === "no_encounter") return "This patient has no hospital number yet. Register them at the desk, then save again. Nothing you typed is lost.";
    if (err === "wardsynq_tenant_not_configured") return "WardSynQ is not fully set up for this hospital yet. Contact support.";
    if (err === "record_refused" && d.wardsynq && d.wardsynq.detail && /^safety_/.test(d.wardsynq.error || "")) return d.wardsynq.detail;
    if (err === "record_refused") return "Could not save to the clinical record - " + (why || "try again") + ".";
    if (err === "not_found") return "This visit could not be found. Reopen the patient from the queue and try again.";
    return "Could not complete the request. Please try again.";
  }
  // General native-WardSynQ write: posts straight to the SAME /api/queue/timeline endpoint
  // addToTimeline() uses for the GHIS shadow mirror, Firebase-authed - but here it IS the save, not a
  // best-effort mirror. `extra` carries whatever structured payload this kind needs (vals/order/rx/
  // signOff); success/failure is the WardSynQ record's own, never a GHIS response.
  function postWardsynqTimeline(kind, text, extra, okMsg, onOk, onFail) {
    var fail = function (msg) { toast(msg); if (onFail) try { onFail(msg); } catch (e) {} };
    if (!st.ticketId || !st.sessionId) { fail("Open this patient from the queue to save."); return; }
    // Fixed now, before the token: another patient may be open by the time it, or the answer, arrives. onOk is given `was`.
    var was = st, visit = { sessionId: st.sessionId, ticketId: st.ticketId, kind: kind, text: text };
    fbTok().then(function (t) {
      if (!t) { fail("Sign in to WardSynQ first."); return; }
      var body = Object.assign(visit, extra || {});
      fetch(qBase() + "/api/queue/timeline", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().then(function (d) { return { status: r.status, ok: r.ok, d: d || {} }; }); })
        .then(function (res) {
          var d = res.d;
          if (!res.ok || d.ok === false) { fail(wardsynqSay(d)); return; }
          toast(okMsg);
          setTimeout(loadTimeline, 600);
          if (onOk) try { onOk(was, d); } catch (e) {}
        })
        .catch(function () { fail("Could not complete the request. Please try again."); });
    }).catch(function () { fail("Could not complete the request. Please try again."); });
  }
  function postWardsynqAssessment(vals, okMsg, signOff, onOk) {
    var extra = {}; if (vals) extra.vals = vals; if (signOff) extra.signOff = true;
    if (followUpLink()) extra.parentEncounterId = followUpLink();
    extra.baseVersion = st.assessVersion || 0;   // the version on screen: the server refuses a save over anything newer
    postWardsynqTimeline("assessment", assessSummary(st.assessVals), extra, okMsg, function (v, d) {
      if (d && d.wardsynq && d.wardsynq.version) v.assessVersion = d.wardsynq.version;
      if (onOk) onOk(v);
    });
  }
  // The order check (functions/_wardsynq/opd-rx-check.js: the ward's own, on dose, route, frequency, allergies, kidney
  // function and current medicines), shown to the doctor BEFORE they confirm. The promise always resolves to a safety
  // object, degraded when the check could not run; submitPrescribe asks for a reason then. The server asks again.
  function checkWardsynqRxSafety(rx) {
    if (!st.ticketId || !st.sessionId) return Promise.resolve({ unapproved: true, findings: [], degraded: true });
    return fbTok().then(function (t) {
      if (!t) return { unapproved: true, findings: [], degraded: true };
      return fetch(qBase() + "/api/queue/rx-safety", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify({ sessionId: st.sessionId, ticketId: st.ticketId, rx: rx }) })
        .then(function (r) { return r.json().catch(function () { return null; }); })
        .then(function (d) { return (d && d.ok && d.safety) || { unapproved: true, findings: [], degraded: true }; })
        .catch(function () { return { unapproved: true, findings: [], degraded: true }; });
    }).catch(function () { return { unapproved: true, findings: [], degraded: true }; });
  }
  // Plain-text summary appended to the prescribe confirm() dialog. Labeled UNAPPROVED per this
  // content's own governance status (vault/modules/WardSynQ.md) - never phrased as a cleared check.
  function wardsynqSafetyNote(safety) {
    if (!safety) return "";
    if (safety.degraded) return "\n\nNOT CHECKED: decision support could not read this patient's record, so NO allergy or interaction check ran. An unreadable allergy list is not an empty one - check allergies yourself before prescribing.";
    /* R6-1, 2026-09-18: one of the two reads failed. Until the server stopped swallowing it, this
     * arrived as findings: [] and the doctor was told "no interaction or allergy match found" about
     * a patient whose allergy record had never been read. Named, and said FIRST. */
    var nc = (safety.notChecked || []);
    if (nc.length) {
      return "\n\nNOT CHECKED against: " + nc.map(function (t) {
        return t === "AllergyIntolerance" ? "this patient's allergies" : t === "MedicationOrder" ? "this patient's other medicines" : t;
      }).join(" and ") + " - that part of the record could not be read. It is not a clear check. Check it yourself before prescribing." +
        ((safety.findings && safety.findings.length) ? "\n\nFrom what could be read:\n" + safety.findings.slice(0, 5).map(function (f) { return "- " + f.message; }).join("\n") : "");
    }
    // A drug the rule pack could not resolve was never checked against ANYTHING. Reporting "no
    // interaction found" for it would be a clean bill of health for a check that never ran, which is
    // exactly the distinction rx-safety.js reports `unresolvedDrug` for and which this function used
    // to discard. Brand names are the common case ("Augmentin 625" does not resolve), and the
    // patient may well be allergic to what is inside them - a penicillin, here.
    if (safety.unresolvedDrug) return "\n\nNOT CHECKED: this drug was not recognised by the decision-support content, so NO interaction or allergy check ran for it. Check allergies and interactions yourself before prescribing.";
    // Some of the patient's CURRENT medicines could not be resolved, so this order was never
    // compared against them. Saying only "no interaction found" would overstate what ran.
    var un = (safety.unresolvedActiveMeds || []);
    var gap = un.length ? "\n\nNOT compared against: " + un.slice(0, 5).join(", ") + " (not recognised by the decision-support content). Check those yourself." : "";
    if (!safety.findings || !safety.findings.length) return "\n\n(No interaction or allergy match found against this patient's record. Unapproved content, not a substitute for clinical judgment.)" + gap;
    var lines = safety.findings.slice(0, 5).map(function (f) { return "- " + f.message; });
    return "\n\nUNAPPROVED decision support flags:\n" + lines.join("\n") + gap + (rxNeedsReason(safety) ? "\n\nUse clinical judgment. A reason is needed to go on." : "\n\nUse clinical judgment. This does not block the prescription.");
  }
  // Must the doctor give a reason? The server says so; an older answer is read the same way: a check that did not run, a
  // medicine it did not know, or a finding that is more than a warning.
  function rxNeedsReason(s) {
    return !s || !!(s.needsReason || s.degraded || (s.notChecked || []).length || s.unresolvedDrug ||
      (s.findings || []).some(function (f) { return f.disposition === "block" || f.disposition === "overridable"; }));
  }
  // What the check did not cover (no dose limit held, no renal table), so silence is never read as a pass.
  function rxCoverageNote(s) {
    var c = (s && s.coverage) || [];
    return c.length ? "\n\nNot checked:\n" + c.slice(0, 5).map(function (f) { return "- " + f.message; }).join("\n") : "";
  }
  function typedReason(msg) { try { return String((G.prompt && G.prompt(msg, "")) || "").trim(); } catch (e) { return ""; } }
  function confirmed(msg) { try { return !!(G.confirm && G.confirm(msg)); } catch (e) { return false; } }
  function submitInvOrder() {
    var d = st.invDraft || {}; if (!d.service) return;
    var order = { serviceId: d.service.id, name: d.service.name || "", diagnosis: d.diagnosis || "", emergency: !!d.emergency };
    var text = "Investigation ordered: " + d.service.name + (d.diagnosis ? " (for " + d.diagnosis + ")" : "") + (d.emergency ? " [emergency]" : "");
    // WardSynQ-native hospital: straight to the WardSynQ record, no GHIS. Investigation orders carry
    // no drug-dosing risk (unlike prescriptions), so unlike submitPrescribe this is safe to enable now.
    if (st.source === "wardsynq") {
      if (!confirmed('Order "' + d.service.name + '" for this patient?')) return;
      postWardsynqTimeline("note", text, { order: order }, "Investigation ordered.", function (v) { v.invDraft = {}; paint(); });
      return;
    }
    if (!confirmed('Order "' + d.service.name + '" for this patient in GHIS?')) return;
    // The timeline sentence is unchanged. `order` rides beside it so the server can file the SAME
    // order structurally in the clinical record (functions/_wardsynq/migrate-inv-order.js) instead of
    // re-parsing this sentence. Ignored entirely by clinics with the migration off, which is all of
    // them today. Note `emergency` and `diagnosis` are carried here even though GHIS itself drops
    // them - that is what makes the record keep what the doctor actually entered.
    /* GHIS files an order against whichever visit its session has open, so the order says whose it is
     * and the server opens and checks that visit first. "Not confirmed" is its own outcome: the order
     * MAY be in GHIS, so the draft goes away (one more tap would be a second order) and a note stays on
     * the tab until the next order. */
    var forPatient = st, mrn = (st.patient || {}).mrn || "", visit = st.episodeId || st.visitId || "";
    if (!mrn || !visit) { toast("Order not sent. Open this patient from the queue, then order again."); return; }
    if (st.invSending) return;
    st.invSending = true; st.invNote = "";
    postWrite("/inv-order", { serviceId: d.service.id, patientId: mrn, episodeId: visit, diagnosis: d.diagnosis || "", emergency: !!d.emergency }, "Investigation ordered.",
      { kind: "note", text: text, order: order }, function () { forPatient.invSending = false; }, function (msg) {
        forPatient.invSending = false;
        if (!/^Order not confirmed\./.test(msg)) return;
        forPatient.invDraft = {}; forPatient.invNote = d.service.name + ": " + msg;
        if (st === forPatient) paint();
      });
  }
  function submitPrescribe(done) {
    var finish = function (ok, reason) { if (typeof done === "function") try { done(ok, reason || ""); } catch (e) {} };
    var d = st.medDraft || {}; if (!d.drug) { finish(false, "No medicine selected."); return; }
    var rxText = [d.drug.name, d.route, d.form, d.qty, d.frequency, d.duration].filter(Boolean).join(" ") + (d.remarks ? " - " + d.remarks : "");
    // WardSynQ-native hospital: straight to the WardSynQ record, with the order check shown first. Nothing found: one
    // confirm, as before. A serious finding, or a check that did not run: a typed reason, kept on the order. A dose above
    // an absolute ceiling is not sent (the server would refuse it).
    if (st.source === "wardsynq") {
      var rxFor = (st.patient || {}).mrn;
      var rx = { drugId: d.drug.id, name: d.drug.name || "", generic: d.drug.name || "", drugCodeSystem: "wardsynq-tariff", doseText: d.dose || "", route: d.route || "", form: d.form || "", qty: d.qty || "", frequency: d.frequency || "", duration: d.duration || "", remarks: d.remarks || "" };
      if (d.dose && d.dose !== d.qty) rxText = [d.drug.name, d.dose, d.route, d.form, d.qty, d.frequency, d.duration].filter(Boolean).join(" ") + (d.remarks ? " - " + d.remarks : "");
      checkWardsynqRxSafety(rx).then(function (safety) {
        if ((st.patient || {}).mrn !== rxFor) { finish(false, "Another patient was opened. Nothing was prescribed."); return; }
        if (safety && safety.hardStop) {
          var stop = "Not prescribed. " + (safety.findings || []).filter(function (f) { return f.disposition === "block"; }).map(function (f) { return f.message; }).join(" ") + " Change the dose or the medicine.";
          toast(stop); finish(false, stop); return;
        }
        var note = wardsynqSafetyNote(safety) + rxCoverageNote(safety), reason = "";
        if (rxNeedsReason(safety)) {
          reason = typedReason('Prescribe "' + d.drug.name + '" for this patient?' + note + "\n\nTo go on, type your reason. It is recorded with your name.");
          if (!reason) { toast("Not prescribed. A reason is needed."); finish(false, "Not prescribed. A reason is needed."); return; }
        } else if (!confirmed('Prescribe "' + d.drug.name + '" for this patient?' + note)) { finish(false, "Prescription was not confirmed."); return; }
        postWardsynqTimeline("medication", rxText,
          { rx: rx, overrideReason: reason || undefined },
          "Prescribed.", function (v) { v.medDraft = {}; finish(true); paint(); }, function (msg) { finish(false, msg); });
      }, function () { finish(false, "Could not complete the request. Please try again."); });
      return;
    }
    if (!confirmed('Prescribe "' + d.drug.name + '" for this patient in GHIS?')) { finish(false, "Prescription was not confirmed."); return; }
    // The timeline sentence is unchanged. `rx` rides beside it so the server can file the SAME
    // prescription structurally in the clinical record (functions/_wardsynq/migrate-prescription.js)
    // instead of re-parsing this sentence. `generic` is the composition GHIS's own drug search
    // returned; the safety engine indexes allergy classes and dose limits by generic, so it is
    // carried rather than dropped. NOTE this whole call is inert today: /prescribe answers 501
    // until QUEUE_EMR_PRESCRIBE_OK=1, and postWrite returns above without mirroring anything - so a
    // prescription GHIS refused never reaches the record. That is deliberate, not a gap.
    postWrite("/prescribe", { drugId: d.drug.id, route: d.route || "", form: d.form || "", qty: d.qty || "", frequency: d.frequency || "", duration: d.duration || "", remarks: d.remarks || "" }, "Prescription saved.",
      { kind: "medication", text: rxText,
        rx: { drugId: d.drug.id, name: d.drug.name || "", generic: d.drug.sub || "", route: d.route || "", form: d.form || "", qty: d.qty || "", frequency: d.frequency || "", duration: d.duration || "", remarks: d.remarks || "" } },
      function () { finish(true); }, function (msg) { finish(false, msg); });
  }
  // Follow-up linkage (Wave 3): the new note carries its parent encounter so the record can
  // reference prior history instead of overwriting it. Absent on a fresh consult.
  function followUpLink() { return (st.isFollowUp && st.parentEncounterId) ? st.parentEncounterId : ""; }
  // The assessment is on screen and editable. False while it is loading or could not be read: a save then
  // would write a blank form over the patient's real one.
  function assessReady() { return !!st.assessLoaded && !st.assessLoading && !st.assessErr; }
  function saveLocalConsult(okMsg, done) {
    var was = st, _meta = { author: st.author || "" }, ok = false;
    if (followUpLink()) _meta.parentEncounterId = followUpLink();
    try { ok = !!(_localStore && _localStore.saveConsult) && _localStore.saveConsult(st.patient.mrn, buildAssessPayload(st.assessVals || {}), st.assessVals || {}, _meta) !== false; } catch (e) {}
    // My Clinic encrypts and writes after saveConsult returns, so "saved" waits for the write itself.
    Promise.resolve(ok && _localStore.settled ? _localStore.settled() : ok).then(function (stored) {
      if (!stored) { toast("Not saved. This phone's storage may be full. Free some space and save again."); return; }
      was.savedConsult = true; toast(okMsg + (was.saveNote ? " " + was.saveNote : ""));
      if (st === was && done) done();
    });
  }
  function submitAssessment() {
    if (!assessReady()) { toast("The assessment is not loaded yet. Open this tab again, then save."); return; }
    // An authorised record is locked in GHIS — a write would be rejected. Say so instead of failing.
    if (st.assessAuthorized) { toast("This assessment is authorised and locked in " + emrLabel() + ". It can no longer be edited."); return; }
    if (usesLocal(st.source)) {   // personal/shared clinic: save the consult on-device (Shared syncs via the store)
      if (!confirmed("Save this consult to " + emrLabel() + " on this phone?" + (st.saveNote ? " " + st.saveNote : ""))) return;
      saveLocalConsult("Saved to " + emrLabel() + " on this device.", function () { loadTimeline(); paint(); });
      return;
    }
    if (!confirmed("Save this assessment to " + emrLabel() + "?")) return;
    // WardSynQ-native hospital: straight to the WardSynQ record. No GHIS call - a WardSynQ write is
    // the whole save, not a mirror of one, so its own success/failure is what the doctor sees.
    if (st.source === "wardsynq") {
      postWardsynqAssessment(buildAssessPayload(st.assessVals || {}), "Saved to " + emrLabel() + ".", false, function (v) { v.savedConsult = true; paint(); });
      return;
    }
    var _body = { patientId: st.patient.mrn || "", episodeId: st.episodeId || "", docId: oeDocId(), fields: buildAssessPayload(st.assessVals || {}) };
    if (followUpLink()) _body.parentEncounterId = followUpLink();
    var savedFor = st;
    postWrite("/assessment-save", _body, "Saved to " + emrLabel() + ". It appears under the patient's Initial Assessment (not Clinical notes).",
      { kind: "assessment", text: assessSummary(st.assessVals), vals: buildAssessPayload(st.assessVals || {}) }, function () { savedFor.savedConsult = true; if (st === savedFor) paint(); });
  }
  // Clear every field and save the blank assessment to GHIS (deliberate wipe of the current Initial Assessment).
  function clearAssessment() {
    var q = st.noStore ? "Clear every field?" : ("Clear every field and save a blank assessment to " + emrLabel() + "? This wipes the current Initial Assessment.");
    if (!confirmed(q)) return;
    st.assessVals = {}; st.assessTouched = {};
    if (st.noStore) { paint(); return; }                                   // nothing is stored — just clear the form
    if (usesLocal(st.source)) {                                            // clear the on-device consult (Shared syncs the clear), no GHIS
      try { if (_localStore && _localStore.saveConsult) _localStore.saveConsult(st.patient.mrn, buildAssessPayload({}), {}); } catch (e) {}
      toast("Assessment cleared in " + emrLabel() + "."); paint(); return;
    }
    paint();
    if (st.source === "wardsynq") { postWardsynqAssessment(buildAssessPayload({}), "Assessment cleared in " + emrLabel() + ".", false); return; }
    postWrite("/assessment-save", { patientId: st.patient.mrn || "", episodeId: st.episodeId || "", docId: oeDocId(), fields: buildAssessPayload({}) }, "Assessment cleared in " + emrLabel() + ".",
      { kind: "assessment", text: "Assessment cleared", vals: buildAssessPayload({}) });
  }

  // ---- voice fill (ambient dictation -> assessVals + live DOM, doctor edits protected) ----------
  var _amb = null, _elapsedTmr = null, _lastFullTranscript = "", _procTmr = null, _priorTranscript = "", _scribeCapToasted = "";
  // Item 12 — live draft cadence: when speech has stopped landing for LIVE_IDLE_MS, treat it as "the
  // doctor paused speaking" and let a refine run early (still through the same cost-guarded gate as
  // every other mid-consult tick). _lastSpeechAt tracks the last onTranscript growth; _idleRefinedAt
  // remembers the LAST _lastSpeechAt an idle-refine already fired for, so one silence stretch only
  // ever triggers one extra refine (it re-arms once new speech moves _lastSpeechAt forward again).
  var _lastSpeechAt = 0, _idleRefinedAt = 0, _lastLiveRefineAt = 0;
  // smd_scribe_live resolved ONCE per capture session (startVoice), not per tick: tickElapsed calls
  // maybeIdleRefine every second for the whole consult, and a localStorage read per second is a real
  // cost on a phone. Null until a session starts, which also keeps maybeIdleRefine inert before one.
  var _liveOnSession = null;
  var LIVE_IDLE_MS = 4000;
  // Clear the "Finishing your dictation…" state once the last chunk + refine have landed (or on a safety timeout).
  function finishProcessing() { if (_procTmr) { clearTimeout(_procTmr); _procTmr = null; } _finishPending = false; if (!st.voiceProcessing) return; st.voiceProcessing = false; paint(); }
  function setVoiceStatus(t) { st.voiceStatus = t; try { var e = document.getElementById("oeVoiceStatus"); if (e) e.textContent = t; } catch (x) {} }
  // Live transcript into the Voice Consult box (updates the DOM without a full repaint; keeps it scrolled).
  function setTranscript(t) {
    st.voiceTranscript = t || "";
    try {
      var e = document.getElementById("oeTranscript"); if (!e) return;
      if (t) e.textContent = t; else e.innerHTML = '<span class="oe-vc-ph">Your words will appear here as you speak…</span>';
      var box = e.parentNode; if (box && box.scrollHeight) box.scrollTop = box.scrollHeight;
    } catch (x) {}
  }
  // Which on-device model is transcribing right now (updates live as Auto mode adapts per chunk).
  function setModelChip(code) { st.voiceModel = code || ""; try { var e = document.getElementById("oeVcModel"); if (e && code) e.textContent = code; } catch (x) {} }
  function tickElapsed() {
    var t = fmtElapsed(now() - (st.voiceStartedAt || now()));
    try { var e = document.getElementById("oeElapsed"); if (e) e.textContent = t; } catch (x) {}
    try { var r = document.getElementById("oeRecTimer"); if (r) r.textContent = t; } catch (x) {}   // item 18 persistent banner, visible on every tab
    maybeIdleRefine();
  }
  // Item 12: "the doctor paused speaking" -> an early refine, off by default cadence (flag OFF: this
  // is a no-op, so the legacy chunkMs/refineEveryChunks cadence is byte-identical). Fires at most once
  // per silence stretch and is still subject to gatedRefine's own cost guard.
  function maybeIdleRefine() {
    if (!_liveOnSession || !st.voiceOn || st.voicePaused || st.voiceProcessing) return;   // cached flag: tickElapsed runs this EVERY SECOND
    if (!_lastSpeechAt) return;                                    // nothing said yet this session
    var t = now();
    if ((t - _lastSpeechAt) < LIVE_IDLE_MS) return;                // still mid-utterance
    if (_idleRefinedAt >= _lastSpeechAt) return;                   // already refined this silence stretch
    _idleRefinedAt = t;
    gatedRefine(_lastFullTranscript);
  }
  // Opens the ICD Search overlay in picker mode; the chosen code+title is appended as a new line
  // to the named field (same DOM-patch path as voice dictation - putVoiceDom - so it doesn't lose
  // scroll position or trigger a full repaint()).
  function openIcdSearchForField(name) {
    if (!G.SMD_ICD || !G.SMD_ICD.pick) { toast("ICD search not available on this build."); return; }
    G.SMD_ICD.pick(function (row) {
      st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
      var cur = st.assessVals[name] || "";
      var line = esc2Line(row.code) + " - " + esc2Line(row.title);
      st.assessVals[name] = cur ? (cur + (/\n$/.test(cur) ? "" : "\n") + line) : line;
      st.assessTouched[name] = true;
      putVoiceDom(name);
    });
  }
  function esc2Line(s) { return String(s == null ? "" : s).replace(/[\r\n]+/g, " "); }
  // MaiK-assisted ICD suggestion: sends chief complaint + present history + whatever's already
  // typed in provisional diagnosis (no name/MR number - explicit consent tap first, same posture
  // as askMaikPro above) to /api/ai/extract kind:"icd-suggest". The server grounds the model
  // against real icd_codes rows and re-validates every id before it comes back - this client
  // never trusts a code string directly from the model. Advisory only: each row needs its own
  // Accept tap; nothing is written to the field until then.
  var _oeIcdSug = [], _oeIcdSeq = 0, _oeIcdField = "provisional_diagnosis";
  function openIcdSuggestForField(name) {
    if (!(G.SMD_AI && G.SMD_AI.extract)) { toast("MaiK is not available on this build."); return; }
    _oeIcdField = name || "provisional_diagnosis";
    var v = st.assessVals || {};
    var text = [v.provisional_diagnosis, v.Chief_complaints_duration, v.History_present_illness].filter(Boolean).join(". ").trim();
    if (!text) { toast("Type the complaint, history or diagnosis first."); return; }
    if (!confirmed("Send this text (no name or MR number) to MaiK for ICD-10/11 code suggestions?")) return;
    var panel = document.querySelector("#smdOpdEmr #oeIcdSug"); if (!panel) return;
    panel.innerHTML = '<div class="oe-icdsug-hint">Asking MaiK…</div>';
    var mySeq = ++_oeIcdSeq;
    G.SMD_AI.extract(text, "icd-suggest").then(function (r) {
      if (mySeq !== _oeIcdSeq) return;
      var p = document.querySelector("#smdOpdEmr #oeIcdSug"); if (!p) return;
      if (!r || r.error) { p.innerHTML = '<div class="oe-icdsug-hint">' + esc(r && r.error === "quota" ? (r.message || "MaiK is a StewardMD Pro feature.") : (r && r.message && /^(LOCAL_CAPABILITY_REQUIRED|ICD_INDEX_OFFLINE|kb-only)$/.test(r.error)) ? r.message : "Could not reach MaiK. Try again.") + '</div>'; return; }
      _oeIcdSug = r.suggestions || [];
      if (!_oeIcdSug.length) { p.innerHTML = '<div class="oe-icdsug-hint">No confident ICD match found - try the search icon instead.</div>'; return; }
      p.innerHTML = _oeIcdSug.map(function (s, i) {
        return '<div class="oe-icdsug-row"><span class="oe-icdsug-code">' + esc(s.code) + '</span><span class="oe-icdsug-sys">' + esc(s.system) + '</span>' +
          '<span class="oe-icdsug-title">' + esc(s.title) + '</span>' +
          '<button type="button" class="oe-icdsug-accept" data-oe-act="icdaccept:' + i + '">Accept</button></div>';
      }).join("");
    });
  }
  function acceptIcdSuggestion(i) {
    var s = _oeIcdSug[i]; if (!s) return;
    var name = _oeIcdField;
    st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
    var cur = st.assessVals[name] || "";
    var line = esc2Line(s.code) + " - " + esc2Line(s.title);
    st.assessVals[name] = cur ? (cur + (/\n$/.test(cur) ? "" : "\n") + line) : line;
    st.assessTouched[name] = true;
    putVoiceDom(name);
    var p = document.querySelector("#smdOpdEmr #oeIcdSug"); if (p) p.innerHTML = "";
    toast("ICD code added: " + s.code);
  }
  function putVoiceDom(name) {
    try {
      var esc2 = (G.CSS && CSS.escape) ? CSS.escape(name) : name;
      var els = document.querySelectorAll('#smdOpdEmr [data-oe-inp="assess:' + esc2 + '"]');
      if (!els.length) return;
      var acc = els[0].closest && els[0].closest("details.oe-acc"); if (acc && !acc.open) acc.open = true;   // reveal a section the voice just filled (vitals live in a collapsed accordion)
      var wire = st.assessVals[name];
      if (OPD_KIND[name] === "yesno") { [].forEach.call(els, function (r) { r.checked = (r.value === wire); }); tint(els[0]); return; }
      var el = els[0];
      if (el.type === "checkbox") el.checked = (wire === "true"); else el.value = wire;
      tint(el);
    } catch (x) {}
  }
  function tint(el) { try { var f = el.closest ? (el.closest(".oe-field") || el.closest(".oe-yn") || el.closest(".oe-check") || el) : el; if (f && f.classList) f.classList.add("oe-voice"); } catch (x) {} }
  function applyVoice(res) {
    var m = _voiceMerge(st.assessVals, st.assessTouched, (res && res.updates) || []);
    st.assessVals = m.vals;
    m.filled.forEach(putVoiceDom);
    var msg = m.filled.length ? ("Filled " + m.filled.length + " field" + (m.filled.length === 1 ? "" : "s")) : "";
    if (m.conflicts.length) msg += (msg ? " · " : "") + m.conflicts.length + " kept (you edited)";
    if (msg) setVoiceStatus(msg);
  }
  // narrative fields (complaints / history / stated dx & plan) via the LLM extractor — vitals + exam
  // stay deterministic on-device. SMD_AMBIENT throttles this + only calls it for genuine narrative.
  function assessLLM(transcript) {
    if (!(G.SMD_AI && G.SMD_AI.extract)) return null;
    return G.SMD_AI.extract(transcript, "assessment").then(function (r) {
      if (!(r && !r.error && r.fields)) return null;
      // Avoid racing the opd-scribe refine (onRefine → doRefine) over cc/presentHx/pastHx: keep ONLY the
      // fields opd-scribe does not emit (the doctor's explicit provisional dx / plan). Two async LLM
      // calls writing the same fields had no ordering guarantee (last write wins).
      var f = {}; ["provisionalDx", "managementPlan"].forEach(function (k) { if (r.fields[k]) f[k] = r.fields[k]; });
      return Object.keys(f).length ? { fields: f, confidence: 0.7 } : null;
    }).catch(function () { return null; });
  }
  // Grounding inputs for SMD_SCRIBEGROUND.ground(): the differential/investigations engine adapter is
  // not wired here yet (the antibiotic/reasoning engine's differential() is closure-bound to its own
  // finding state, not a plain findingKeys->ddx function) — ground() with empty engine inputs still
  // safely forwards the LLM's own ddx/investigations (source:"ai"), never fabricating anything.
  // Build the SMD_NLP extraction context from the DX engine's finding catalog (keys + labels).
  function nlpCtx() {
    var cat = (G.DX && G.DX.findingCatalog) ? G.DX.findingCatalog() : [];
    var valid = {}, labels = {};
    cat.forEach(function (c) { if (c && c.key) { valid[c.key] = 1; labels[c.key] = c.label || c.key; } });
    return { valid: valid, labels: labels, syn: {} };
  }
  // Pure findingKeys -> ranked differential via the DX engine, WITHOUT disturbing the live reasoning
  // workspace: snapshot S.f, score on the given keys, restore. Synchronous, so nothing interleaves;
  // derived caches (fInf/_dom) self-heal on the next real differential() call.
  function differentialFor(keys, absent) {
    var DX = G.DX;
    if (!(DX && DX._differential && DX._state)) return [];
    var S = DX._state, savedF = S.f, savedNeg = S.neg;
    try {
      var f = {}; (keys || []).forEach(function (k) { if (k) f[k] = true; });
      S.f = f;
      // explicitly denied findings from the note (smd_rank_v3 ordering only); never the live workspace's
      S.neg = {}; (absent || []).forEach(function (k) { if (k && !f[k]) S.neg[k] = true; });
      var d = DX._differential() || {};
      return (d.inf || []).concat(d.ni || []).map(function (r) { return { id: r.id, dx: r.name, score: r.score, rank: r.rankScore, inv: r.inv || [], reason: r.reason || "", red: r.red || [] }; });
    } catch (e) { return []; } finally { S.f = savedF; S.neg = savedNeg; }
  }
  // Grounding options for SMD_SCRIBEGROUND.ground(): extract findings from the transcript
  // (deterministic, SMD_NLP over the DX catalog) and anchor the differential + investigations to the
  // StewardMD engine. Precomputed once, so it is independent of ground()'s call order.
  function groundOpts(transcript) {
    var findings = (G.SMD_NLP && G.SMD_NLP.extract) ? ((G.SMD_NLP.extract(transcript || "", nlpCtx()) || {}).present || []) : [];
    var diff = differentialFor(findings);
    var invMap = {}; diff.forEach(function (x) { if (x.inv && x.inv.length) invMap[x.dx] = x.inv; });
    var ddx = diff.map(function (x) { return { dx: x.dx, score: x.score }; });
    return { findings: findings, differential: function () { return ddx; }, investigationsFor: function (dx) { return invMap[dx] || []; } };
  }
  // ---- Ask MaiK (on-device, PHI-safe): the entered assessment -> Dx / Mx / Rx suggestions --------
  // Everything below reasons in-memory on-device. The ONLY network call is loadTreatment()'s fetch of a
  // STATIC disease-treatment file (/kb/treatments/<id>.json) whose URL carries a disease id, never a
  // patient identifier — no PHI leaves the device. Advisory only: nothing is written to the EMR until
  // the doctor taps Accept on a specific row (and then Save to GHIS). Base (free) tier — the reasoning
  // engine "M"; the Pro (Vertex) tier is a later phase.
  // ON by default (advisory-only); kill on a device with localStorage.setItem("smd_opd_maik","off").
  function maikOn() { try { if (G.localStorage && localStorage.getItem("smd_opd_maik") === "off") return false; } catch (e) {} return true; }
  // GHIS is GIMSR's EMR; any other connected EMR (Connect) shows a generic label. Set from openProfile
  // opts.emrLabel / opts.source; defaults to GHIS.
  function emrLabel() { return (st && st.emrLabel) ? st.emrLabel : "GHIS"; }

  // PURE: the free-text the engine reasons over — only the narrative + comorbid fields the doctor
  // already typed. Positive comorbids are appended as plain words so the engine weighs them.
  function assessFindingsText(v) {
    v = v || {};
    var parts = [v.Chief_complaints_duration, v.History_present_illness, v.History_past_illness, v.sys_examination, v.provisional_diagnosis];
    if (v.surgical_history) parts.push("Surgical history: " + v.surgical_history);
    if (v.home_medications) parts.push("Home medications: " + v.home_medications);
    if (v["val.treatment_received"]) parts.push("Current medications: " + v["val.treatment_received"]);
    if (v.Known_allergies_details) parts.push("Allergies: " + v.Known_allergies_details);
    if (v.Diabetes_yesNo === "Y") parts.push(v.Diabetes_details ? ("diabetes: " + v.Diabetes_details) : "diabetes");
    if (v.Hypertension_yesNo === "Y") parts.push(v.Hypertension_details ? ("hypertension: " + v.Hypertension_details) : "hypertension");
    if (v.Cardiac_yesNo === "Y") parts.push(v.Cardiac_details ? ("cardiac disease: " + v.Cardiac_details) : "cardiac disease");
    if (v.Bronchial_yesNo === "Y") parts.push(v.Bronchial_details ? ("asthma: " + v.Bronchial_details) : "asthma");
    if (v.Tuberculosis_yesNo === "Y") parts.push(v.Tuberculosis_details ? ("tuberculosis: " + v.Tuberculosis_details) : "tuberculosis");
    if (v.Thyroid_yesNo === "Y") parts.push(v.Thyroid_details ? ("thyroid disorder: " + v.Thyroid_details) : "thyroid disorder");
    if (v.Epilepsy_yesNo === "Y") parts.push(v.Epilepsy_details ? ("epilepsy: " + v.Epilepsy_details) : "epilepsy");
    if (v.Renal_yesNo === "Y") parts.push(v.Renal_details ? ("chronic kidney disease: " + v.Renal_details) : "chronic kidney disease");
    if (v.Liver_yesNo === "Y") parts.push(v.Liver_details ? ("chronic liver disease: " + v.Liver_details) : "chronic liver disease");
    if (v.Cancer_yesNo === "Y") parts.push(v.Cancer_details ? ("malignancy: " + v.Cancer_details) : "malignancy");
    if (v.Cva_yesNo === "Y") parts.push(v.Cva_details ? ("stroke CVA: " + v.Cva_details) : "stroke CVA");
    if (v.Dyslipidemia_yesNo === "Y") parts.push(v.Dyslipidemia_details ? ("dyslipidemia: " + v.Dyslipidemia_details) : "dyslipidemia");
    if (v.Others_details) parts.push(v.Others_details);
    if (v.Family_history_othersdetails) parts.push("Family history: " + v.Family_history_othersdetails);
    if (v.respiratory_exam) parts.push("Respiratory: " + v.respiratory_exam);
    if (v.cvs_exam) parts.push("CVS: " + v.cvs_exam);
    if (v.per_abdomen_exam) parts.push("Abdomen: " + v.per_abdomen_exam);
    if (v.local_examination) parts.push("Local exam: " + v.local_examination);
    if (v.tenderness_yesNo === "Y") parts.push(v.tenderness_details ? ("abdominal tenderness: " + v.tenderness_details) : "abdominal tenderness");
    if (v.palpable_mass_yesNo === "Y") parts.push(v.palpable_mass_details ? ("palpable mass: " + v.palpable_mass_details) : "palpable mass");
    return parts.filter(function (x) { return x && String(x).trim(); }).map(function (x) { return String(x).trim(); }).join(". ");
  }

  // Real-time Allergy Cross-Check: matches documented allergies against dictated management plans or rx lines.
  var DRUG_ALLERGY_MAP = [
    { key: "penicillin", names: ["penicillin", "amoxicillin", "ampicillin", "augmentin", "clavam", "mox", "amox", "piperacillin", "tazobactam"], label: "Penicillin class" },
    { key: "cephalosporin", names: ["cephalosporin", "cefixime", "ceftriaxone", "cefotaxime", "cefuroxime", "cephalexin", "cefepime", "cefpodoxime"], label: "Cephalosporin class" },
    { key: "sulfa", names: ["sulfa", "sulfonamide", "cotrimoxazole", "bactrim", "septra", "dapsone", "sulfamethoxazole"], label: "Sulfa drug class" },
    { key: "nsaid", names: ["nsaid", "aspirin", "ibuprofen", "diclofenac", "aceclofenac", "naproxen", "piroxicam", "mefenamic", "ketorolac", "combiflam"], label: "NSAID class" },
    { key: "fluoroquinolone", names: ["fluoroquinolone", "ciprofloxacin", "levofloxacin", "ofloxacin", "norfloxacin", "moxifloxacin"], label: "Fluoroquinolone class" },
    { key: "macrolide", names: ["macrolide", "azithromycin", "clarithromycin", "erythromycin", "roxythromycin"], label: "Macrolide class" }
  ];

  function checkAllergyConflicts(allergiesText, planText) {
    var aTxt = String(allergiesText || "").toLowerCase();
    var pTxt = String(planText || "").toLowerCase();
    if (!aTxt.trim() || !pTxt.trim()) return [];
    var conflicts = [];
    DRUG_ALLERGY_MAP.forEach(function (grp) {
      var hitAllergy = false;
      for (var i = 0; i < grp.names.length; i++) {
        if (new RegExp("\\b" + grp.names[i] + "\\b").test(aTxt)) { hitAllergy = true; break; }
      }
      if (!hitAllergy) return;
      for (var j = 0; j < grp.names.length; j++) {
        var drg = grp.names[j];
        if (new RegExp("\\b" + drg + "\\b").test(pTxt)) {
          conflicts.push({ allergy: grp.label, drug: drg });
          break;
        }
      }
    });
    return conflicts;
  }

  // Deterministic critical triage red-flag detection over vitals and provisional diagnosis.
  function detectTriageRedFlags(vals) {
    vals = vals || {};
    var flags = [];
    var sys = parseFloat(vals.BP_SYS), dia = parseFloat(vals.BP_dia);
    if (sys > 0 && dia > 0) {
      if (sys < 90 || dia < 50) flags.push("Hypotension / Shock: BP " + sys + "/" + dia + " mmHg");
      else if (sys >= 200 || dia >= 120) flags.push("Hypertensive Crisis: BP " + sys + "/" + dia + " mmHg");
    }
    var pulse = parseFloat(vals.Pulse);
    if (pulse > 0) {
      if (pulse >= 140) flags.push("Severe Tachycardia: Pulse " + pulse + " /min");
      else if (pulse <= 40) flags.push("Severe Bradycardia: Pulse " + pulse + " /min");
    }
    var rr = parseFloat(vals.respiratory);
    if (rr > 0) {
      if (rr >= 32) flags.push("Severe Tachypnoea: RR " + rr + " /min");
      else if (rr <= 8) flags.push("Bradypnoea / Hypoventilation: RR " + rr + " /min");
    }
    var temp = parseFloat(vals.Temp);
    if (temp >= 104) flags.push("Hyperpyrexia: Temp " + temp + "°F");
    var spo2 = parseFloat(vals.spo2 || vals.Spo2 || vals.SPO2 || vals.saturation);
    if (spo2 > 0 && spo2 < 90) flags.push("Critical Hypoxemia: SpO2 " + spo2 + "% (<90%)");
    var grbs = parseFloat(vals.grbs || vals.blood_sugar || vals.rbs);
    if (grbs > 0) {
      if (grbs < 55) flags.push("Critical Hypoglycemia: GRBS " + grbs + " mg/dL (<55 mg/dL)");
      else if (grbs >= 450) flags.push("Severe Hyperglycemia / DKA alert: GRBS " + grbs + " mg/dL (>=450 mg/dL)");
    }

    var dx = String(vals.provisional_diagnosis || "").toLowerCase();
    var cc = String(vals.Chief_complaints_duration || "").toLowerCase();
    var comb = dx + " " + cc;
    if (/\b(?:stemi|acute mi|myocardial infarction|cardiogenic shock)\b/.test(comb)) flags.push("Acute Coronary Event / STEMI suspected");
    if (/\banaphylax(?:is|tic)\b/.test(comb)) flags.push("Severe Anaphylaxis suspected");
    if (/\b(?:status epilepticus|active seizure)\b/.test(comb)) flags.push("Status Epilepticus / Active Seizure");
    if (/\b(?:acute stroke|ischemic stroke|hemorrhagic stroke)\b/.test(comb)) flags.push("Acute Stroke Protocol window");

    return flags;
  }

  // Clear medical-term misspellings (NOT real words, so replacement is safe). Deliberately small and
  // conservative — a doctor's shorthand must never be "corrected" into something wrong.
  var MED_TYPOS = {
    diabetis: "diabetes", diabetese: "diabetes", hypertention: "hypertension", hypertenstion: "hypertension",
    pancreatits: "pancreatitis", pnuemonia: "pneumonia", astma: "asthma", jaundince: "jaundice",
    vomitting: "vomiting", breathlessnes: "breathlessness", headche: "headache", feaver: "fever",
    tuberculosos: "tuberculosis", ceizure: "seizure", palpitaion: "palpitation", giddyness: "giddiness"
  };
  // A prescription line. We only look at the line's LEADING clause (before the first comma/semicolon or
  // a spaced dash) so "CAP - started Augmentin 625mg" keeps the diagnosis clause "CAP" and is not moved.
  // That clause must START with a dosage-form word AND carry a dose in the SAME clause. This never flags
  // bare "mg" (lab "450 mg/dl"), "OD" (right eye), or "CAP" (community-acquired pneumonia). A line that
  // matches is a pure prescription, so moving the whole line evicts nothing else.
  function rxLine(line) {
    var clause = String(line).trim().split(/[,;]|\s[-–]\s/)[0].trim();   // leading clause only; spaced dash, not drug hyphens
    return /^(tab|tablet|cap|capsule|inj|injection|syp|syr|syrup|oint|ointment|neb|supp|susp|drops?)\b\.?\s+\S/i.test(clause) && /\b\d+\s*(mg|mcg|ml|g|iu|units?)\b/i.test(clause);
  }
  // A substance/social HISTORY statement (belongs in Personal history, not the Complaint). Conservative:
  // requires the line to be PHRASED as history (an explicit h/o / known prefix, or a consumption verb),
  // and NOT to attach a presenting complaint (so "chronic smoker with hemoptysis" is left in place).
  function substanceHistoryLine(line) {
    var t = String(line);
    if (!/\b(alcohol|alcoholic|smoking|smoker|tobacco|cigarette|beedi|bidi|gutka)\b/i.test(t)) return false;
    var phrasedAsHistory = /\b(h\/o|k\/c\/o|history of|known)\b/i.test(t) || /\b(consum\w*|drinks?|smokes?|uses?|takes?|intake|addicted|dependence)\b/i.test(t);
    if (!phrasedAsHistory) return false;
    // a conjunction that pulls in a symptom means a complaint is attached to this line -> do not move it
    if (/\b(with|and|presenting|complain|c\/o|since|for|x)\b[^]*\b(pain|fever|cough|breathless|dyspn|vomit|nausea|headache|giddi|dizz|swelling|bleed|rash|weak|loss|hemoptysis|h[ae]matemesis|melena|jaundice|palpitation|seizure|altered|confus|hematuria|dysuria|discharge)\b/i.test(t)) return false;
    return true;
  }
  // PURE: deterministic EMR-hygiene checks over the entered assessment. Conservative (high-confidence
  // patterns only) so it never nags on legitimate text. Returns correction objects; NOTHING is applied
  // until the doctor taps Accept on that row. Two kinds: "misplaced" (content that belongs in another
  // field -> accept moves it) and "spelling" (a clear medical typo -> accept replaces it in place).
  function emrCorrections(v) {
    v = v || {}; var out = [];
    // 1) Prescription line sitting in the Diagnosis field -> Management plan.
    var dxLines = String(v.provisional_diagnosis || "").split("\n").filter(function (l) { return l.trim(); });
    var rxInDx = dxLines.filter(rxLine);
    if (rxInDx.length) out.push({ type: "misplaced", field: "provisional_diagnosis", targetField: "management_plan",
      issue: "Looks like a prescription in the Diagnosis field", from: rxInDx.join("\n"), fromLines: rxInDx });
    // 2) Substance/social history sitting in the Chief complaint field -> Personal history (habits).
    var ccLines = String(v.Chief_complaints_duration || "").split("\n").filter(function (l) { return l.trim(); });
    var subInCc = ccLines.filter(substanceHistoryLine);
    if (subInCc.length) out.push({ type: "misplaced", field: "Chief_complaints_duration", targetField: "Habitat_addiction_others",
      issue: "Substance/social history in the Complaint field", from: subInCc.join("\n"), fromLines: subInCc });
    // 3) Clear medical-term spelling fixes across the narrative fields.
    ["Chief_complaints_duration", "History_present_illness", "History_past_illness", "provisional_diagnosis", "management_plan"].forEach(function (fld) {
      var txt = String(v[fld] || ""); if (!txt) return;
      Object.keys(MED_TYPOS).forEach(function (bad) {
        if (new RegExp("\\b" + bad + "\\b", "i").test(txt)) out.push({ type: "spelling", field: fld, issue: "Spelling", from: bad, to: MED_TYPOS[bad] });
      });
    });
    return out;
  }

  // PURE: a disease-treatment JSON (kb/treatments/<id>.json) -> Rx lines. Picks the highest-precedence
  // recommendation, then its drug regimens (composition — dose route freq) and up to 4 non-drug steps.
  function treatmentLines(tj) {
    if (!tj || !tj.recommendations || !tj.recommendations.length) return { rx: [], steps: [] };
    var prec = tj.precedence || [];
    var recs = tj.recommendations.slice().sort(function (a, b) {
      var ai = prec.indexOf(a.tier), bi = prec.indexOf(b.tier);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });
    var rec = recs[0];
    var rx = (rec.drugRefs || []).map(function (d) {
      var dosing = [d.dose, d.route, d.freq].filter(Boolean).join(" ");
      return [d.composition, dosing].filter(Boolean).join(" · ");
    }).filter(Boolean);
    return { rx: rx, steps: (rec.steps || []).slice(0, 4), regimen: rec.regimenLabel || "", source: tj.source || "", tier: rec.tier || "" };
  }
  // Explainable MaiK: a short, copyright-safe citation label for an OPD suggestion (Harrison genericized
  // per the app-wide policy; named guidelines/societies kept verbatim).
  function citeShort(src) {
    src = String(src || "").trim(); if (!src) return "";
    return src.replace(/Harrison[^·|,;]*/i, "Standard medicine reference").trim();
  }

  // PURE: differentialFor returns infective THEN non-infective (the antibiotic gate's order); rank the
  // DIFFERENTIAL purely by score so a higher-scoring non-infective dx (e.g. ACS) is not buried beneath a
  // lower-scoring infective one. Stable within equal scores; does not mutate the input.
  function rankDifferential(diff) {
    return (diff || []).slice().sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
  }

  // Classically AFEBRILE presentations — fever is a strong argument against these.
  var AFEBRILE_MIMIC = [/subarachnoid/i, /\bcolic\b/i, /cholelithiasis/i, /biliary/i, /migraine/i, /tension-type/i, /non-cardiac chest/i, /\bgerd\b/i, /panic|anxiety/i, /pneumothorax/i, /aortic dissection/i, /aortic stenosis/i, /musculoskeletal/i, /tamponade/i, /hypovol|haemorrhagic|hemorrhagic shock/i];
  // Chronic / rare "diagnosis of exclusion" conditions that over-trigger on generic fever in the base
  // score model — they should not LEAD an acute febrile presentation (still shown, just not on top).
  var NOT_ACUTE_LEAD = [/hemophagocytic|\bHLH\b/i, /sarcoidosis/i, /malignancy/i, /serotonin syndrome|\bNMS\b/i, /systemic vasculitis/i];
  // PURE: nudge the engine differential with robust, textbook clinical discriminators the base score
  // model misses (measured gaps: infective dx losing to non-infective mimics). Adjustments are MODERATE
  // (re-rank, not override) and preserve every field on each entry. Shared with the benchmark so each
  // rule's effect is measured. Only fires when the discriminating findings are present.
  function clinicalRerank(list, keys) {
    var f = {}; (keys || []).forEach(function (k) { if (k) f[k] = 1; });
    var useRank = !!(G.DX && ((G.DX._rankV3 && G.DX._rankV3()) || (G.DX._prior && G.DX._prior())));   // smd_prior_v1 also orders by engine rank
    var scored = (list || []).map(function (e) {
      var adj = 0, n = e.dx || e.name || "";
      if (f.fever) {
        if (AFEBRILE_MIMIC.some(function (re) { return re.test(n); })) adj -= 18;                          // fever vs an afebrile dx
        if (NOT_ACUTE_LEAD.some(function (re) { return re.test(n); })) adj -= 20;                          // don't lead with a chronic/rare dx on acute fever
      }
      if (/thyroid storm|thyrotox/i.test(n) && !(f.goitre || f.tremor || f.heatIntolerance || f.thyroidHx || f.weightLoss)) adj -= 28;   // no thyroid storm without thyroid signs
      if (f.fever && f.neckStiffness && /mening/i.test(n)) adj += 26;                                      // fever + meningism -> meningitis
      if (f.fever && f.purulentSputum && /pneumonia/i.test(n)) adj += 26;                                   // fever + PURULENT sputum -> pneumonia (cough alone is too weak — it displaces TB)
      if (f.fever && (f.dysuria || f.flankPain) && /(pyelo|urinary|uti)/i.test(n)) adj += 20;               // fever + urinary -> pyelonephritis
      if (f.fever && f.jaundice && /cholangitis/i.test(n)) adj += 24;                                       // fever + jaundice (Charcot) -> cholangitis
      if (f.hypotension && (f.lactate || f.tachycardia) && /(sepsis|septic)/i.test(n)) adj += 22;           // shock + lactate -> sepsis
      if (f.purulentSputum && /asthma/i.test(n)) adj -= 16;                                                 // purulent sputum is not asthma
      var c = {}; for (var k in e) c[k] = e[k]; c.score = (e.score || 0) + adj;
      // smd_rank_v3: order from the engine's rank (parsimony, disqualifiers, anchors) plus these
      // discriminators; the displayed score is unchanged. Off: classic score order, exactly as before.
      c._key = (useRank && e.rank != null ? e.rank : (e.score || 0)) + adj; return c;
    });
    return scored.sort(function (a, b) { return (b._key || 0) - (a._key || 0); });
  }

  // Keep surfaced/accepted clinical text app-clean: em-dash -> comma (sentence separator), en-dash ->
  // hyphen (number ranges like 70-90), arrow -> "to". Drug-name hyphens (piperacillin-tazobactam) are
  // untouched. Applied to everything MaiK shows AND to what Accept folds into the chart, so no em-dash
  // ever reaches GHIS.
  function cleanClinical(s) {
    return String(s == null ? "" : s).replace(/\s*—\s*/g, ", ").replace(/–/g, "-").replace(/\s*→\s*/g, " to ").replace(/\s+,/g, ",").replace(/\s{2,}/g, " ").trim();
  }
  // PURE: engine differential (+ treatments keyed by dx id) -> the review-panel model.
  // Dx = provisional + differential (with scores); Mx = deduped investigation workup; Rx = drug
  // regimens + management steps for the TOP-2 working diagnoses (deduped, case-insensitive).
  function buildMaikSuggestions(diff, treatMap) {
    diff = diff || []; treatMap = treatMap || {};
    var top = diff.slice(0, 6);
    // Never-guess signal (scale-independent): no score, or the top two are nearly tied => genuinely uncertain.
    var t0 = top[0] || {}, t1 = top[1] || {};
    var lowConfidence = !(t0.score > 0) || (t1.score != null && t0.score > 0 && (t1.score / t0.score) > 0.85);
    var provisionalDx = top.length ? cleanClinical(top[0].dx) : "";
    var provisionalWhy = top.length ? cleanClinical(top[0].reason || "") : "";
    var ddx = top.slice(1).map(function (r) { var nm = cleanClinical(r.dx); return { label: nm, dx: nm, score: r.score, source: "engine", why: cleanClinical(r.reason || "") }; });
    var invSeen = {}, investigations = [];
    top.forEach(function (r) {
      (r.inv || []).forEach(function (ix) {
        var k = String(ix).toLowerCase();
        if (ix && !invSeen[k]) { invSeen[k] = 1; investigations.push({ label: cleanClinical(ix), source: "engine" }); }
      });
    });
    var rxSeen = {}, treatment = [];
    top.slice(0, 2).forEach(function (r) {
      var t = treatMap[r.id]; if (!t) return;
      var cite = citeShort(t.source);   // Explainable MaiK: the guideline/textbook this regimen came from
      (t.rx || []).concat(t.steps || []).forEach(function (line) {
        var k = String(line).toLowerCase();
        if (line && !rxSeen[k]) { rxSeen[k] = 1; treatment.push({ label: cleanClinical(line), source: "engine", cite: cite, dx: r.dx }); }
      });
    });
    // Must-not-miss red flags across the leading differentials (deduped) — surfaced, never accepted/written.
    var redSeen = {}, redFlags = [];
    top.slice(0, 4).forEach(function (r) {
      (r.red || []).forEach(function (rf) {
        var k = String(rf).toLowerCase();
        if (rf && !redSeen[k]) { redSeen[k] = 1; redFlags.push(cleanClinical(rf)); }
      });
    });
    return { provisionalDx: provisionalDx, provisionalWhy: provisionalWhy, ddx: ddx, investigations: investigations, treatment: treatment, redFlags: redFlags, lowConfidence: lowConfidence };
  }

  // Fetch a STATIC disease-treatment file (no PHI). Tries the id verbatim then upper/lower-case
  // filename variants; resolves to null on 404 so the caller falls back to the DX_MGMT global.
  function loadTreatment(id) {
    if (!id || typeof fetch !== "function") return Promise.resolve(null);
    var tries = [id, id.toUpperCase(), id.toLowerCase()].filter(function (x, i, a) { return a.indexOf(x) === i; });
    function attempt(i) {
      if (i >= tries.length) return Promise.resolve(null);
      var tUrl = "/kb/treatments/" + encodeURIComponent(tries[i]) + ".json";
      return ((window.SMD_CONTENT && SMD_CONTENT.fetchJSON)
        ? SMD_CONTENT.fetchJSON(tUrl, { optional: true }).then(function (j) { return j != null ? j : attempt(i + 1); })
        : fetch(tUrl).then(function (r) { return r.ok ? r.json() : attempt(i + 1); }))
        .catch(function () { return attempt(i + 1); });
    }
    return attempt(0);
  }
  // ---- MaiK Ask (AI-guided history) -----------------------------------------------------------------
  // Hand the current complaint + known assessment to SMD_MAIKASK; fold the patient-reported findings back
  // into the SAME assessVals (doctor-override guard preserved) tagged source:"patient_spoken_via_MaiK".
  function maikAsk() {
    if (!(G.SMD_MAIKASK && G.SMD_MAIKASK.start)) { toast("MaiK Ask is not available on this build."); return; }
    var v = st.assessVals || {};
    var complaint = v.Chief_complaints_duration || v.History_present_illness || _lastFullTranscript || "";
    // Demo/test mode (localStorage smd_maik_ask_demo=1): scripted patient answers, no ASR/TTS, and the
    // findings are NOT written to the real record — for trying the flow without a patient.
    var demo = false; try { demo = localStorage.getItem("smd_maik_ask_demo") === "1"; } catch (e) {}
    G.SMD_MAIKASK.start({
      complaint: complaint || (demo ? "headache" : ""), known: v, demo: demo,
      demoAnswers: demo ? ["no", "no", "no", "gradually", "right side", "throbbing type", "very severe", "nausea undi"] : null,
      onFindings: demo ? function () {} : maikApplyFindings,     // demo never touches the EMR
      onConfirm: demo ? function () {} : maikConfirm,            // fast path: doctor-confirmed write
      onReview: function () { switchTab("assess"); }
    });
  }
  // The doctor reviewed (and possibly edited) the interview transcript and tapped Save. This is the
  // ONLY route that writes MaiK Ask output anywhere: the ticked findings go through the same guarded
  // apply as before, the A-to-Z transcript is kept as the patient-reported history it actually is, and
  // the whole thing is mirrored into the visit timeline so the summary covers the entire consult.
  function maikConfirm(r) {
    r = r || {};
    maikApplyFindings(r.findings || []);
    var tx = String(r.transcript || "").trim();
    if (!tx) return;
    st.assessVals = st.assessVals || {};
    var key = "History_present_illness";
    var block = "MaiK Ask (patient-reported history):\n" + tx;
    var cur = st.assessVals[key] || "";
    if (cur.indexOf(tx) === -1) {
      st.assessVals[key] = cur ? (cur.replace(/\s+$/, "") + "\n\n" + block) : block;
      try { putVoiceDom(key); } catch (e) {}
    }
    // Timeline is a real write, so it respects the same write gate as the assessment save.
    if (writeFlagOn()) { try { addToTimeline("maik-ask", block); } catch (e) {} }
    paint();
    toast("MaiK Ask history added. Review it, then Save the assessment.");
  }
  function maikApplyFindings(findings) {
    st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {}; st.maikSources = st.maikSources || {};
    var applied = 0;
    (findings || []).forEach(function (f) {
      var key = f.emr; if (!key) return;
      var isFree = /History_present_illness|management_plan|_others|note/i.test(key);
      if (isFree) {
        var cur = st.assessVals[key] || "";
        var label = String(f.target || f.field).replace(/_/g, " ");
        var line = label.charAt(0).toUpperCase() + label.slice(1) + ": " + f.value;
        if (cur.indexOf(f.value) === -1) { st.assessVals[key] = cur ? (cur.replace(/\s+$/, "") + "\n" + line) : line; applied++; }
      } else if (!st.assessTouched[key]) {                 // dedicated field: never overwrite a doctor edit
        st.assessVals[key] = f.value; applied++;
      }
      st.maikSources[key] = "patient_spoken_via_MaiK";      // provenance; NOT marked doctor_confirmed
      try { putVoiceDom(key); } catch (e) {}
    });
    if (applied) toast(applied + " field" + (applied === 1 ? "" : "s") + " added from MaiK Ask");
    paint();
  }
  // Sync fallback Rx/Mx from the on-device DX_MGMT global (no network) when no treatment file exists.
  function mgmtFallback(id) {
    var m = (G.DX_MGMT && G.DX_MGMT[id]) || null;
    if (!m || !(m.tx && m.tx.length)) return null;
    return { rx: m.tx.slice(0, 8), steps: [], regimen: "" };
  }

  // The button: derive findings from the typed assessment, run the engine, load treatment for the
  // top-2 dx, stage the review panel. Async only for the static-file loads; never blocks on network.
  function askMaik() {
    var v = st.assessVals || {};
    var text = assessFindingsText(v);
    if (!text.replace(/[.\s]/g, "")) { toast("Type the complaint / history first, then Ask MaiK."); return; }
    // Extract findings with the engine's OWN synonym set (rich FT_SYN) when available, so risk factors
    // like "known diabetic" -> diabetesHx are captured; fall back to the bare SMD_NLP context otherwise.
    var ext = (G.DX && DX.extractText && DX._rankV3 && DX._rankV3()) ? DX.extractText(text) : null;   // smd_rank_v3: keep the negatives
    var keys = ext ? ext.present : (G.DX && DX.findingsFromText) ? DX.findingsFromText(text)
      : ((G.SMD_NLP && SMD_NLP.extract) ? ((SMD_NLP.extract(text, nlpCtx()) || {}).present || []) : []);
    var diff = clinicalRerank(differentialFor(keys, ext ? ext.absent : null), keys);   // score-rank + textbook clinical discriminators
    if (!diff.length) { toast("MaiK could not derive a differential yet. Add more detail to the notes."); return; }
    // smd_calib: non-diagnostic notes ("fever" alone) get no provisional diagnosis and no treatment, only
    // what the findings are compatible with and the findings that would move it
    if (G.DX && DX._calib && DX._calib() && G.SMD_REASON && SMD_REASON.assess) {
      var fk = {}; keys.forEach(function (k) { fk[k] = true; });
      var suff = (SMD_REASON.assess(fk, ext ? { absent: ext.absent } : undefined) || {}).sufficiency;
      if (suff && !suff.enough) {
        var sg0 = buildMaikSuggestions(diff, {});
        st.scribeSuggestions = { provisionalDx: "", provisionalWhy: "", ddx: [{ label: sg0.provisionalDx, dx: sg0.provisionalDx, score: diff[0].score, source: "engine", why: sg0.provisionalWhy }].concat(sg0.ddx).slice(0, 5),
          investigations: [], treatment: [], redFlags: sg0.redFlags, corrections: emrCorrections(v), lowConfidence: false,
          insufficient: true, nextFindings: (suff.next || []).map(function (x) { return x.label; }),
          acceptedDx: false, acceptedDdx: {}, acceptedInv: {}, acceptedRx: {}, acceptedFix: {}, source: "maik" };
        st.scribeStats = { filled: 0, suggestions: st.scribeSuggestions.ddx.length };
        st.scribeAnim = true; paint();
        return;
      }
    }
    st.maikBusy = true; paint();
    // Capture the patient in scope NOW. openProfile() reassigns the module-level `st` to a fresh object
    // per patient, so if the doctor switches patients before these static-file loads resolve, we MUST NOT
    // write one patient's Dx/Rx into another's panel (accepted rows fold straight into the chart).
    var forPatient = st;
    var top2 = diff.slice(0, 2);
    Promise.all(top2.map(function (r) {
      return loadTreatment(r.id).then(function (tj) { return { id: r.id, t: tj ? treatmentLines(tj) : mgmtFallback(r.id) }; });
    })).then(function (loaded) {
      if (st !== forPatient) return;                        // doctor moved to another patient mid-flight
      var treatMap = {}; loaded.forEach(function (x) { if (x.t) treatMap[x.id] = x.t; });
      var sg = buildMaikSuggestions(diff, treatMap);
      st.maikBusy = false;
      st.scribeSuggestions = { provisionalDx: sg.provisionalDx, provisionalWhy: sg.provisionalWhy, ddx: sg.ddx,
        investigations: sg.investigations, treatment: sg.treatment, redFlags: sg.redFlags, corrections: emrCorrections(v), lowConfidence: sg.lowConfidence,
        acceptedDx: false, acceptedDdx: {}, acceptedInv: {}, acceptedRx: {}, acceptedFix: {}, source: "maik" };
      st.scribeStats = { filled: 0, suggestions: (sg.provisionalDx ? 1 : 0) + sg.ddx.length + sg.investigations.length + sg.treatment.length };
      st.scribeAnim = true; paint();
      // bring the panel into view (the doctor taps from the bottom save bar; the panel renders on top)
      try {
        var p = document.querySelector("#smdOpdEmr .oe-ai-panel");
        var reduce = G.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (p && p.scrollIntoView) p.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      } catch (e) {}
    }).catch(function () {
      if (st !== forPatient) return;
      st.maikBusy = false; toast("MaiK could not load suggestions. Try again."); paint();
    });
  }

  // Assessment -> a compact clinical summary for the Pro (Vertex) tier. Clinical content only — NO name,
  // MR number, or any identifier ever leaves the device.
  function assessProText(v) {
    v = v || {};
    function ln(lbl, val) { return (val && String(val).trim()) ? (lbl + ": " + String(val).trim()) : ""; }
    var yn = function (k, detKey, lbl) {
      if (v[k] !== "Y") return "";
      return (v[detKey] && String(v[detKey]).trim()) ? (lbl + " (" + String(v[detKey]).trim() + ")") : lbl;
    };
    var co = [
      yn("Diabetes_yesNo", "Diabetes_details", "diabetes"),
      yn("Hypertension_yesNo", "Hypertension_details", "hypertension"),
      yn("Cardiac_yesNo", "Cardiac_details", "cardiac disease"),
      yn("Bronchial_yesNo", "Bronchial_details", "asthma"),
      yn("Tuberculosis_yesNo", "Tuberculosis_details", "TB"),
      yn("Thyroid_yesNo", "Thyroid_details", "thyroid disorder"),
      yn("Epilepsy_yesNo", "Epilepsy_details", "epilepsy"),
      yn("Renal_yesNo", "Renal_details", "CKD"),
      yn("Liver_yesNo", "Liver_details", "CLD/cirrhosis"),
      yn("Cancer_yesNo", "Cancer_details", "cancer"),
      yn("Cva_yesNo", "Cva_details", "stroke"),
      yn("Dyslipidemia_yesNo", "Dyslipidemia_details", "dyslipidemia"),
      (v.Others_details ? ("other: " + v.Others_details) : "")
    ].filter(Boolean).join(", ");
    var vit = [
      v.Temp ? ("Temp " + v.Temp + "F") : "",
      (v.BP_SYS && v.BP_dia) ? ("BP " + v.BP_SYS + "/" + v.BP_dia) : "",
      v.Pulse ? ("Pulse " + v.Pulse) : "",
      v.respiratory ? ("RR " + v.respiratory) : "",
      v.spo2 ? ("SpO2 " + v.spo2 + "%") : "",
      v.grbs ? ("GRBS " + v.grbs + " mg/dL") : "",
      v.pain_score ? ("Pain " + v.pain_score + "/10") : "",
      v.BMI ? ("BMI " + v.BMI) : ""
    ].filter(Boolean).join(", ");
    var exam = [
      v.sys_examination || "",
      v.respiratory_exam ? ("Chest: " + v.respiratory_exam) : "",
      v.cvs_exam ? ("CVS: " + v.cvs_exam) : "",
      v.per_abdomen_exam ? ("Abdomen: " + v.per_abdomen_exam) : "",
      v.local_examination ? ("Local: " + v.local_examination) : "",
      v.tenderness_yesNo === "Y" ? (v.tenderness_details ? ("Tenderness: " + v.tenderness_details) : "Tenderness: Yes") : "",
      v.palpable_mass_yesNo === "Y" ? (v.palpable_mass_details ? ("Mass: " + v.palpable_mass_details) : "Mass: Yes") : ""
    ].filter(Boolean).join("; ");
    return [
      ln("Chief complaint", v.Chief_complaints_duration),
      ln("History of present illness", v.History_present_illness),
      ln("Past history", v.History_past_illness),
      ln("Surgical history", v.surgical_history),
      ln("Ongoing medications", v.home_medications || v["val.treatment_received"]),
      ln("Known allergies", v.Known_allergies_details),
      co ? ("Comorbidities: " + co) : "",
      vit ? ("Vitals: " + vit) : "",
      exam ? ("Examination: " + exam) : "",
      ln("Family history", v.Family_history_othersdetails),
      ln("Provisional diagnosis (doctor)", v.provisional_diagnosis),
      ln("Differential diagnosis", v.differential_diagnosis)
    ].filter(Boolean).join("\n");
  }

  // Pro tier — send the (de-identified) assessment to Vertex for a deeper differential. Explicit action
  // (the tap is the consent to send). Falls back cleanly to the on-device base result on any error/quota.
  // EMR corrections stay on-device (deterministic); the LLM only refines Dx / Mx / Rx / red flags.
  function askMaikPro() {
    if (!(G.SMD_AI && G.SMD_AI.extract)) { toast("MaiK Pro (AI) is not available on this build."); return; }
    var v = st.assessVals || {};
    var text = assessProText(v);
    if (!text.replace(/[:\s]/g, "")) { toast("Type the complaint / history first."); return; }
    if (!confirmed("Send this assessment (no name or MR number) to MaiK Pro (AI) for a deeper differential?")) return;
    st.maikProBusy = true; paint();
    var forPatient = st;
    G.SMD_AI.extract(text, "opd-suggest").then(function (r) {
      if (st !== forPatient) return;
      st.maikProBusy = false;
      if (!r || r.error || !(r.provisionalDx || (r.ddx && r.ddx.length))) {
        toast(r && r.error === "quota" ? "Daily AI limit reached. Use the on-device result or try again tomorrow."
          : (r && r.message && (r.error === "LOCAL_CAPABILITY_REQUIRED" || r.error === "kb-only")) ? r.message
          : "MaiK Pro is unavailable right now; the on-device result stands.");
        paint(); return;
      }
      var ddx = (r.ddx || []).map(function (d) { return { label: cleanClinical(d.dx), dx: cleanClinical(d.dx), source: "ai", why: cleanClinical(d.why || "") }; }).filter(function (d) { return d.dx; });
      var prov = cleanClinical(r.provisionalDx || "") || (ddx[0] && ddx[0].dx) || "";
      var provWhy = "";
      var ddxOut = ddx.filter(function (d) { if (d.dx === prov) { if (!provWhy) provWhy = d.why; return false; } return true; });
      st.scribeSuggestions = { provisionalDx: prov, provisionalWhy: provWhy, ddx: ddxOut,
        investigations: (r.investigations || []).map(function (x) { return { label: cleanClinical(x), source: "ai" }; }),
        treatment: (r.treatment || []).map(function (x) { return { label: cleanClinical(x), source: "ai" }; }),
        redFlags: (r.redFlags || []).map(function (x) { return cleanClinical(x); }), corrections: emrCorrections(v),
        acceptedDx: false, acceptedDdx: {}, acceptedInv: {}, acceptedRx: {}, acceptedFix: {}, source: "pro" };
      st.scribeStats = { filled: 0, suggestions: (prov ? 1 : 0) + ddxOut.length };
      st.scribeAnim = true; paint();
      try { var p = document.querySelector("#smdOpdEmr .oe-ai-panel"); if (p && p.scrollIntoView) p.scrollIntoView({ block: "start" }); } catch (e) {}
    }).catch(function () { if (st !== forPatient) return; st.maikProBusy = false; toast("MaiK Pro is unavailable right now."); paint(); });
  }

  // opd-scribe refine pass: full transcript -> LLM extract -> grounded suggestions -> _applyRefine.
  // Suggest-only: nothing here is written to the EMR/orders until the doctor taps Accept (_applyRefine
  // only stages st.scribeSuggestions + folds emrFields the same protected way as applyVoice).
  // Dedup guard: skip a call whose transcript is identical to (or a prefix of) the last one we
  // actually refined -- defense-in-depth against a redundant call carrying no new content (the
  // main double-call-on-Stop fix is in stopVoice(), which no longer races its own stale call
  // against the teardown flush's onRefine).
  var _lastRefinedTranscript = "";
  // The transcript the last FULL (whole-transcript) send covered — NOT the same thing as the last send.
  // OWNER BUG 2026-09-20 ("autofill is broken"): the dedupe guard above compares against the last send
  // of ANY kind, so the authoritative final pass was skipped whenever the transcript had not grown
  // since the previous background refine. That is the COMMON case, not a corner: the idle-refine
  // (LIVE_IDLE_MS, 4 s of silence) fires exactly when the doctor stops talking, and the last 15 s
  // window before the Stop tap is usually that same silence — so the transcript at Stop equals the
  // transcript already refined. Harmless while every refine was a full pass; with `smd_scribe_delta`
  // on it meant the WHOLE consult was only ever read 45 seconds at a time and the one pass that reads
  // it end to end never ran. A final now dedupes against the last FULL pass only.
  var _lastFullRefined = "";
  // PURE: is there genuinely nothing new to say? Exposed for tests. A background tick may be skipped
  // when the last send already covered this text; a doctor-initiated FINAL only when a FULL pass did.
  function _dedupeSkip(transcript, isFinal, lastSent, lastFull) {
    if (arguments.length < 3) { lastSent = _lastRefinedTranscript; lastFull = _lastFullRefined; }
    return String(isFinal ? lastFull : lastSent).indexOf(transcript) === 0;
  }
  // True between a doctor-initiated Pause/Stop and the moment the note is drafted. Every failure path
  // in doRefine is SILENT by design during background ticks (a mid-consult hiccup must not nag), but
  // when the doctor has explicitly finished, silence is indistinguishable from "MaiK Scribe is broken":
  // the finishing animation ends and nothing appears. While this is set, failures say what happened.
  var _finishPending = false;
  function refineFail(msg) { if (_finishPending) { try { toast(msg); } catch (e) {} } finishProcessing(); }
  // Item 12 — live draft. DEFAULT ON; localStorage.setItem("smd_scribe_live","off") restores the
  // legacy ~2-minute cadence byte-identically (see gatedRefine below, which short-circuits to a bare
  // doRefine() call when this is off).
  function scribeLiveOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_live") === "off") return false; } catch (e) {} return true; }
  // Configurable cost-guard floor between two BACKGROUND (non-final) LLM refines. Default 90s (was 45 s:
  // each background refine re-sends and re-writes the whole note, so cost grows with the square of the
  // consult length; the final refine at Pause/Stop is unaffected. Cost audit 2026-10-02);
  // override with localStorage.setItem("smd_scribe_live_mingap_ms","<n>").
  function scribeLiveMinGapMs() {
    try { var v = G.localStorage && G.localStorage.getItem("smd_scribe_live_mingap_ms"); if (v != null && +v > 0) return +v; } catch (e) {}
    return 90000;
  }
  // PURE: cadence gate for a mid-consult (non-final) refine. A doctor-initiated finish (Pause/Stop,
  // isFinal=true - always _finishPending in this file) ALWAYS runs, unguarded: "keep the authoritative
  // final refine on Stop exactly as it is". A background tick must wait at least minGapMs since the
  // last one it actually ran, however chatty refineEveryChunks is. Exposed for tests; no DOM/timers.
  function _liveRefineGate(nowMs, lastAt, minGapMs, isFinal) {
    if (isFinal) return true;
    return (nowMs - (lastAt || 0)) >= (minGapMs || 0);
  }
  // Wraps doRefine with the cadence gate for the AMBIENT-driven cadence (opts.onRefine below): its
  // periodic mid-consult ticks AND its own pause/stop flush both call this same reference. The
  // pause/stop FALLBACK calls in togglePauseVoice/stopVoice below call doRefine directly, bypassing
  // this on purpose - those are the authoritative finish and must never be gated.
  function gatedRefine(transcript) {
    if (!scribeLiveOn()) { doRefine(transcript); return; }   // flag off: identical to passing doRefine straight through
    if (!_liveRefineGate(now(), _lastLiveRefineAt, scribeLiveMinGapMs(), _finishPending)) return;
    _lastLiveRefineAt = now();
    doRefine(transcript);
  }
  // Item 13 — offline structuring. DEFAULT ON; localStorage.setItem("smd_scribe_offline_draft","0")
  // restores today's behaviour byte-identically (a failed cloud refine just toasts, nothing drafts).
  function scribeOfflineDraftOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_offline_draft") === "0") return false; } catch (e) {} return true; }
  // Is this failure the network being unreachable, rather than a deliberate refusal? G.SMD_AI.extract
  // (reasoning.js) never rejects — every fetch failure and the raceTimeout's bare "timeout" are
  // already caught into { error: "<message>" } — so this is a plain string match, not a promise-shape
  // check. Deliberate refusals (quota / LOCAL_CAPABILITY_REQUIRED / kb-only / busy / low-memory /
  // draft-unparsed) are handled by name before this ever runs and must never fall through to it.
  // NOTE: "timeout" (no space) only, never "timed out" - "on-device generation timed out" is the
  // LOCAL engine's OWN timeout (only reachable once the policy already routed to local), not a
  // connectivity failure, and already has its own message below; matching it here would retry local
  // work with more local work and mislabel a slow model as "no internet".
  var NET_ERR_RE = /fetch|network|internet|unreachable|no connection|\bdns\b|resolve host|econnrefused|econnreset|enotfound|eai_again/i;
  function isUnreachableError(msg) { var s = String(msg || ""); return NET_ERR_RE.test(s) || /\btimeout\b/i.test(s); }
  // Does the DEVICE say it has no network right now? Airplane mode / no carrier / Wi-Fi down all set
  // navigator.onLine false; a working-but-slow connection leaves it true.
  function isOfflineNow() { try { return !!(G.navigator && G.navigator.onLine === false); } catch (e) { return false; } }
  // PURE: should ONE failed cloud refine be retried on-device? Exposed for tests.
  //   flagOn  - smd_scribe_offline_draft.
  //   isFinal - the doctor tapped Pause/Stop. A BACKGROUND tick never starts a multi-window llama.cpp
  //             generation: the next tick re-tries the cloud, and the authoritative refine still runs
  //             on Stop. Before this, one bad minute of signal cost a full local generation per tick.
  //   offline - navigator.onLine === false at the moment of the failure.
  // A named network/DNS error is a genuine connectivity failure on its own. A bare "timeout" is NOT:
  // SMD_AI.extract resolves { error: "timeout" } after 45s, which on a working-but-slow connection is
  // only a slow server - so that case additionally requires the device to report itself offline.
  // Airplane mode still drafts on-device: fetch fails there with "Failed to fetch" (a named network
  // error), and navigator.onLine is false anyway. ("timed out" never matches - that is the LOCAL
  // engine's own timeout, see isUnreachableError above.)
  function _shouldOfflineFallback(msg, opts) {
    opts = opts || {};
    if (!opts.flagOn || !opts.isFinal) return false;
    var s = String(msg || "");
    if (NET_ERR_RE.test(s)) return true;
    if (/\btimeout\b/i.test(s)) return !!opts.offline;
    return false;
  }
  // ---- FIX 1 (overlapping refines): ticket per refine, newest-applied wins --------------------
  // The live cadence floor (45s) and extract()'s own 45s timeout are the same order, so two refines
  // CAN be in flight at once. Every doRefine takes a ticket; a result whose ticket is OLDER than the
  // newest one already applied is discarded, so a slow early refine can never overwrite a newer
  // draft (emrFields, the English transcript, st.scribeOfflineDraft). A doctor-initiated finish is
  // never dropped by this: nothing starts a refine after Pause/Stop (maybeIdleRefine is gated on
  // st.voiceProcessing and the engine is torn down), so a final always carries the newest ticket.
  // Never reset - a monotonic counter also discards a refine left in flight by a previous session.
  var _refineSeq = 0, _appliedSeq = 0;
  function _refineStale(ticket, appliedSeq) { return ticket < appliedSeq; }   // PURE, exposed for tests
  function applyIfFresh(ticket, r, transcript, offline, isDelta) {
    if (_refineStale(ticket, _appliedSeq)) return false;
    _appliedSeq = ticket;
    applyScribeResult(r, transcript, offline, isDelta);
    return true;
  }
  // FIX 3: a throw out of applyScribeResult (the rx / safety / ICD wiring, the grounder) is a BUG in
  // this client, never a network failure - it must not be laundered into "no internet" and answered
  // with an on-device generation. Always logged where the owner can see it; toasted only on a
  // doctor-initiated finish, because a mid-consult tick must not nag.
  function refineBug(e, isFinal) {
    try { if (G.console && G.console.error) G.console.error("[opd-scribe] refine failed", e); } catch (x) {}
    try { if (G.SMD_logError) G.SMD_logError("opd-scribe refine failed: " + ((e && e.message) || e), (e && e.stack) || ""); } catch (x) {}
    if (isFinal) { try { toast("Something went wrong while drafting the note - the transcript is kept, tap Stop again."); } catch (x) {} }
  }
  // Retry ONE cloud-refine failure on-device instead of leaving the doctor with only a toast. Mirrors
  // the 2026-09-11 hard Local AI policy in reverse (cloud unreachable -> on-device stands in) and must
  // be equally explicit: a successful fallback is marked offline (item 13b) via applyScribeResult's
  // `offline` flag, never silently presented as the full-quality cloud draft.
  function offlineScribeFallback(transcript, ticket, isFinal) {
    if (!(G.SMD_MAIK_LOCAL && G.SMD_MAIK_LOCAL.available && G.SMD_MAIK_LOCAL.available() && G.SMD_MAIK_LOCAL.scribeFill)) {
      if (isFinal) { try { toast("No internet connection, and no on-device model is ready to draft here. The transcript is kept - try again once you are online."); } catch (e) {} }
      return;
    }
    return G.SMD_MAIK_LOCAL.scribeFill(transcript).then(function (r) {
      if (!r || r.error) {
        if (isFinal) {
          var why = (r && r.error === "draft-unparsed" && r.message) ? r.message
            : "No internet connection, and the on-device draft did not work either. The transcript is kept - try again.";
          try { toast(why); } catch (e) {}
        }
        return;
      }
      if (isFinal) { try { toast("No internet. This note was drafted on your phone instead - check it carefully before you save."); } catch (e) {} }
      applyIfFresh(ticket, r, transcript, true);
    }, function () {
      if (isFinal) { try { toast("No internet connection, and the on-device draft did not work either. The transcript is kept - try again."); } catch (e) {} }
    });
  }
  // ---- Incremental (delta) refine: smd_scribe_delta, DEFAULT ON ---------------------------------
  // Every background refine used to resend the WHOLE growing transcript, so a consult's input cost
  // grew with the SQUARE of its length (a 20-minute consult sent ~10x the text it needed to). A
  // background refine now sends only the speech since the last call whose result was actually
  // APPLIED, plus the draft so far — which is bounded by the field list, not by consult length.
  // The FINAL refine (Pause/Stop) is deliberately untouched: whole transcript, no prior draft, a
  // fresh authoritative extraction. That is the safety net that makes the delta path acceptable.
  //
  // DEFAULT OFF since 2026-09-20 (owner report, real iPhone: "autofill into the OPD Assessment form is
  // broken"). The delta wire needs the SERVER half (the `delta` / `priorDraft` branch in
  // functions/api/ai/[[path]].js), and that is not deployed yet: against the live worker a delta is
  // just a 45-second fragment with no context, so each background refine fills a handful of fields
  // instead of the note. Turn it on — localStorage.setItem("smd_scribe_delta","on") — only once the
  // worker carrying mergeScribeDraft is live.
  function scribeDeltaOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_delta") === "on") return true; } catch (e) {} return false; }
  var _sentUpTo = 0, _sentCovered = "";   // chars of the PREPARED text already extracted AND applied
  // PURE: what this refine should send. Falls back to the whole text whenever anything is off — a
  // failed/stale/never-applied call leaves _sentUpTo where it was, so the speech it covered is
  // resent by the next call. Losing speech is worse than resending it. Exposed for tests.
  // The client clips a transcript before sending (reasoning.js SMD_AI.extract). Past this many
  // characters a "full" send is not full at all: the tail is dropped, and the tail of a consult is
  // where the diagnosis, the plan and the prescription are spoken. 16000 is the server's own
  // MAX_IN_CHARS default (functions/api/ai/[[path]].js).
  var SCRIBE_MAX_CHARS = 16000;
  function _deltaPlan(text, covered, sentUpTo, opts) {
    text = String(text == null ? "" : text);
    var full = { delta: false, text: text, to: text.length };
    if (!opts || !opts.flagOn || !opts.hasDraft) return full;
    // A LONG final pass is the exception to "the final refine always sends everything": sending
    // everything would silently drop the end of the consultation at the clip above, whereas the
    // draft already holds what the earlier passes extracted. Delta plus that draft loses nothing.
    if (opts.isFinal && !(text.length > (opts.maxChars || SCRIBE_MAX_CHARS) && sentUpTo)) return full;
    if (!sentUpTo || sentUpTo > text.length) return full;
    if (text.slice(0, sentUpTo) !== covered) return full;    // transcript edited or replaced: start clean
    return { delta: true, text: text.slice(sentUpTo), to: text.length };
  }
  // PURE: accumulate the English translation across deltas. A delta's `en` covers only its own
  // speech, so REPLACING would throw away every earlier translation — which both the VoiceNote Q&A
  // view and the deterministic vitals extractor read. Exposed for tests.
  function _enAccum(prev, add) {
    prev = String(prev == null ? "" : prev); add = String(add == null ? "" : add).trim();
    if (!add) return prev;
    if (!prev) return add.slice(0, 24000);
    if (prev.indexOf(add) >= 0) return prev;                 // a resent delta must not duplicate
    return (prev + " " + add).slice(0, 24000);
  }
  // PURE: the running draft that rides up as priorDraft. ADD/UPDATE only — an absent or empty key
  // never clears a field already captured. Exposed for tests.
  function _draftAccum(prev, ef) {
    var out = {}, k;
    for (k in (prev || {})) if (Object.prototype.hasOwnProperty.call(prev, k)) out[k] = prev[k];
    for (k in (ef || {})) if (Object.prototype.hasOwnProperty.call(ef, k) && ef[k]) out[k] = ef[k];
    return out;
  }
  // Decide delta vs full for this send and attach the delta body keys. Kept out of doRefine's body
  // (see the NOTE below about test/maik-local-queue.test.mjs reading its first 3000 characters).
  function _deltaPrep(p, isFinal) {
    var has = !!(st.scribeDraft && Object.keys(st.scribeDraft).length);
    p.opts.maxChars = SCRIBE_MAX_CHARS;                      // raise the client clip to what the server accepts
    var plan = _deltaPlan(p.text, _sentCovered, _sentUpTo, { flagOn: scribeDeltaOn(), isFinal: isFinal, hasDraft: has, maxChars: SCRIBE_MAX_CHARS });
    if (plan.delta) { p.opts.delta = 1; p.opts.priorDraft = { emrFields: st.scribeDraft }; }
    return plan;
  }
  // `scribeSendPrep` (flag smd_scribe_clinical) decides what is actually SENT: the transcript with
  // misheard drug names corrected and the chosen specialty's prompt attached. Flag off or modules
  // absent -> the transcript unchanged and no extra body key. See its own comment below.
  // NOTE: test/maik-local-queue.test.mjs asserts the named engine-error messages appear in the FIRST
  // 3000 characters of this function, so keep new work out of its body (a helper above/below, like
  // scribeSendPrep) rather than inlining it here.
  function doRefine(transcript) {
    if (!transcript) { refineFail("Nothing was transcribed - check the microphone and try again."); return; }
    if (!(G.SMD_AI && G.SMD_AI.extract)) { refineFail("Note drafting is unavailable on this build."); return; }
    var isFinal = _finishPending;                          // captured at CALL time (see applyIfFresh)
    if (_dedupeSkip(transcript, isFinal)) { finishProcessing(); return; }   // nothing new to say
    var ticket = ++_refineSeq;
    _lastRefinedTranscript = transcript;
    var p = scribeSendPrep(transcript), pl = _deltaPrep(p, isFinal);
    if (isFinal) showDrugHints(transcript);
    if (!pl.delta) _lastFullRefined = transcript;          // this send reads the whole transcript
    if (pl.delta && !pl.text.trim()) { _unsendScribeSec(); finishProcessing(); return; }
    return G.SMD_AI.extract(pl.text, "opd-scribe", p.opts).then(function (r) {
      if (r && r.error === "quota") { toast(r.message || "MaiK Scribe limit reached. Try again later."); try { stopVoice(); } catch (e) {} return; }
      // A named refusal (Local mode, model lacks the capability): say it once per distinct reason.
      // It used to be once per SESSION, so every later refine fell through to the generic message
      // below and the actual reason was never seen again (owner report, 2026-09-11).
      if (r && (r.error === "LOCAL_CAPABILITY_REQUIRED" || r.error === "kb-only")) {
        var cm = r.message || "On-device Scribe needs a different model.";
        if (_scribeCapToasted !== cm) { _scribeCapToasted = cm; try { toast(cm); } catch (e) {} }
        return;
      }
      // Anything else: say WHY. The generic line hid a real, actionable engine error (the on-device
      // engine runs one generation at a time, so a refine landing on a busy engine reported "busy"
      // and the doctor was told only that drafting failed).
      if (!r || r.error) {
        // Item 13a, narrowed: genuine connectivity failure + doctor-initiated finish only.
        if (_shouldOfflineFallback(r && r.error, { flagOn: scribeOfflineDraftOn(), isFinal: isFinal, offline: isOfflineNow() })) return offlineScribeFallback(transcript, ticket, isFinal);
        if (isFinal) {
          var e0 = String((r && r.error) || "");
          var why = (r && r.error === "draft-unparsed" && r.message) ? r.message
            : /busy|already running/i.test(e0) ? "MaiK was still drafting the previous part. Tap Stop again in a moment."
            : /timed out/i.test(e0) ? "On-device drafting took too long and was stopped. The transcript is kept - tap Stop again, or switch to MaiK Cloud."
            : /not-enough-memory|low-memory/i.test(e0) ? "Not enough free memory to draft on this phone right now. Close other apps and tap Stop again."
            : e0 ? "Could not draft the note: " + e0 + ". The transcript is kept."
            : "Could not draft the note from this dictation - the transcript is kept, try Stop again.";
          try { toast(why); } catch (e) {}
        }
        return;
      }
      // The "sent up to" offset advances ONLY here, on a result that was really applied: a failed,
      // timed-out or stale-discarded call leaves it where it was and its speech rides in the next call.
      if (applyIfFresh(ticket, r, transcript, false, pl.delta)) { _sentUpTo = p.text.length; _sentCovered = p.text; }
    }, function (e) {
      // FIX 3: the REJECTION handler of the network call ONLY. It used to be a .catch chained AFTER
      // the handler above, so a throw inside applyScribeResult (a bug in the rx/safety/ICD wiring)
      // was read as a dropped connection and answered with an on-device generation. extract() normally
      // resolves { error: ... }; rejecting means the transport itself failed.
      if (_shouldOfflineFallback(String((e && e.message) || "network"), { flagOn: scribeOfflineDraftOn(), isFinal: isFinal, offline: isOfflineNow() })) return offlineScribeFallback(transcript, ticket, isFinal);
      if (isFinal) { try { toast("Could not reach MaiK to draft the note - check your connection, your transcript is safe."); } catch (e2) {} }
    }).then(finishProcessing, function (e) { finishProcessing(); refineBug(e, isFinal); });   // clear the "Finishing…" state whether it succeeded or not
  }
  // The successful-refine tail, shared by the cloud path and the item-13 offline fallback. `offline`
  // (item 13b) marks the draft as on-device so _applyRefine can flag it for the UI - a doctor must
  // never mistake a no-network draft for the full-quality cloud one.
  function applyScribeResult(r, transcript, offline, isDelta) {
    var sg = r.suggestions || {};
    // The running draft the NEXT delta sends up as priorDraft. Accumulated, never replaced, so an
    // old worker that ignored `delta` (and answered about the delta text alone) degrades to a
    // smaller prompt context rather than to a forgotten note.
    st.scribeDraft = _draftAccum(st.scribeDraft, r.emrFields);
    var grounded = (G.SMD_SCRIBEGROUND && G.SMD_SCRIBEGROUND.ground) ? G.SMD_SCRIBEGROUND.ground(transcript, sg, groundOpts(transcript))
      : { ddx: (sg.ddx || []).map(function (l) { return { label: l, source: "ai" }; }), investigations: (sg.investigations || []).map(function (l) { return { label: l, source: "ai" }; }) };
    // Item 14 seam: the server extract may (another agent is adding this) return which fields it
    // could actually ground in the transcript, as EITHER an `ungroundedFields` list OR a `sources`
    // map keyed by field name. Both are feature-detected — neither exists in the response today, and
    // _buildReviewRows treats an absent/unrecognised shape as "unknown support" (no badge), never
    // as "unsupported", so this is inert until the other agent's field actually ships.
    _applyRefine({ emrFields: r.emrFields || {}, suggestions: { provisionalDx: sg.provisionalDx, ddx: grounded.ddx, investigations: grounded.investigations },
      ground: (r.ungroundedFields || r.ungrounded || r.sources) ? { ungroundedFields: r.ungroundedFields || r.ungrounded, sources: r.sources } : null,
      offlineDraft: !!offline });
    // Multilingual VITALS: the deterministic extractor (voice-vitals) is English-regex only, so a
    // Telugu/Hindi consult (native-script transcript) never matched "BP 120/80" etc. Re-run the SAME
    // deterministic extractor on the LLM's faithful English translation — still no LLM-invented numbers.
    // Full pass: `en` is the whole transcript translated, so it replaces (today's behaviour).
    // Delta pass: `en` covers ONLY this delta's speech, so it is APPENDED — replacing would throw
    // away the earlier translation the Q&A view and the vitals extractor both read.
    if (r && r.en) st.voiceTranscriptEn = isDelta ? _enAccum(st.voiceTranscriptEn, r.en) : r.en;
    // Run the extractor over the ACCUMULATED translation, not just this pass's `en`. A vital spoken
    // either side of a delta boundary ("BP one forty" / "by ninety") is invisible to each fragment on
    // its own; the joined text has it whole. Idempotent by construction — extract() dedupes per field
    // and _voiceMerge only ever adds — so re-reading earlier speech costs nothing and invents nothing.
    var enText = (r && r.en) ? (st.voiceTranscriptEn || r.en) : transcript;
    if (enText) {
      var reducer = (G.SMD_AMBIENT && G.SMD_AMBIENT.reduce) ? G.SMD_AMBIENT.reduce
        : ((G.SMD_VVITALS && G.SMD_EMRMAP) ? function (t, o) { return G.SMD_EMRMAP.merge(G.SMD_VVITALS.extract(t), o); } : null);
      if (reducer) {
        try { applyVoice(reducer(enText, { speaker: "doctor", state: {}, now: now() })); } catch (e) {}
      }
      applyInferredHistory(enText);   // comorbidity ticks + home drugs the cloud draft left blank
    }
    // Alcohol: patient stated an amount -> tick Alcohol/Habits + write the amount with computed
    // grams of ethanol + WHO standard drinks into the details field (respecting a doctor edit).
    var alcAff = (r.emrFields && r.emrFields.alcohol === "Yes") || !!r.alcoholDetail;
    var ac = alcoholCalc(r.alcoholDetail || r.en || "");   // parse "<n> ml <drink>" from the detail OR the English transcript (needs a drink-type word, so 'ml saline' won't trigger)
    if (alcAff || ac) {
      applyVoice({ updates: [{ field: "habits", value: "Yes", applied: true }, { field: "alcohol", value: "Yes", applied: true }] });
      if (ac) {
        var note = (r.alcoholDetail || (ac.ml + " ml " + ac.type)) + " (" + ac.pureMl + " ml pure alcohol, ~" + ac.grams + " g, ~" + ac.std + " standard drink" + (ac.std === 1 ? "" : "s") + ")";
        st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
        if (!st.assessTouched.Habitat_addiction_others) { st.assessVals.Habitat_addiction_others = note; putVoiceDom("Habitat_addiction_others"); }
      }
    }
    // Doctor-dictated investigations ("let's do CBC, LFT, RFT") -> Management plan. Deterministic +
    // on-device (works for GHIS AND personal clinic; no catalog needed); appendPlan dedups so a
    // re-run over the growing transcript never duplicates a line.
    var invs = detectInvestigations((r.en || "") + " " + transcript);
    if (invs.length) {
      st.dictatedInv = st.dictatedInv || []; var added = false;
      invs.forEach(function (n) { if (st.dictatedInv.indexOf(n) < 0) { st.dictatedInv.push(n); added = true; } appendPlan("management_plan", "Ix: " + n); });
      putVoiceDom("management_plan");
      // Surface new investigation chips (infrequent: per refine, not per tick) — but NOT while the
      // doctor is mid-edit in the notes textarea (a late refine resolving after Stop would steal focus).
      if (added) { var ed = null; try { ed = document.getElementById("oeNotesEdit"); } catch (e) {} if (!ed || document.activeElement !== ed) paint(); }
    }
  }
  function startVoice() {
    if (!G.SMD_AMBIENT) { toast("Voice engine not available on this build."); return; }
    // Preserve any prior transcript so restarting after Stop APPENDS ("record more") instead of wiping it.
    _priorTranscript = (st.voiceTranscript || "").trim() ? ((st.voiceTranscript || "").trim() + "\n") : "";
    st.voiceOn = true; st.voicePaused = false; st.voiceProcessing = false; st.voiceFallback = false; st.voiceStatus = "Starting…"; st.voiceStartedAt = now(); st.voiceModel = ""; _lastFullTranscript = st.voiceTranscript || ""; _lastRefinedTranscript = ""; _lastFullRefined = ""; _lastLiveRefineAt = 0; _liveOnSession = scribeLiveOn(); _lastSpeechAt = 0; _idleRefinedAt = 0; _lastScribeSentAt = 0; if (_procTmr) { clearTimeout(_procTmr); _procTmr = null; } paint();
    if (_elapsedTmr) clearInterval(_elapsedTmr); _elapsedTmr = setInterval(tickElapsed, 1000);
    _amb = G.SMD_AMBIENT.start({
      speaker: "doctor",
      language: st.voiceLang || "auto",                     // en | auto | te — multilingual Whisper decodes Telugu + code-switch
      model: opdLive() ? opdLive().key : opdMiniSelected() ? "mai-voice-mini" : undefined,
      // Remembers this visit's detected language across a Stop-then-record-more, so the Auto probe
      // (and the model load behind it) is paid once per consult, not once per restart. Keyed per
      // visit on purpose: carrying one patient's language into the next would decode the next
      // consult on the wrong model. Falls back to a fresh probe when there is no id to key on.
      sessionId: st.visitId || st.episodeId || st.ticketId || (st.patient && st.patient.mrn) || "",
      // refineEveryChunks: flag OFF keeps the original ~2 min cadence (8 * 15s) byte-identical; flag ON
      // (default) drops to every 2 chunks (~30s) so the draft visibly fills in as the consult goes.
      // Either way the full authoritative extraction still runs on Stop, so the final EMR is identical —
      // gatedRefine (not this cadence alone) is what actually caps LLM cost, see its comment above.
      chunkMs: 15000, refineEveryChunks: scribeLiveOn() ? 2 : 8,
      getState: function () { return {}; },                 // manual-override is enforced in _voiceMerge via assessTouched
      llmExtract: assessLLM,                                 // narrative only; deterministic vitals/exam run every tick
      onUpdate: function (res) { applyVoice(res); applyInferredHistory(_lastFullTranscript); },
      onTranscript: function (t) { _lastFullTranscript = _priorTranscript + (t || ""); setTranscript(_lastFullTranscript); if (scribeLiveOn()) _lastSpeechAt = now(); },
      onModel: function (code) { setModelChip(code); },     // "which model" chip (Auto adapts per chunk)
      onRefine: gatedRefine,                                 // rolling capture (Task 5) is wired: fires every refineEveryChunks windows + once more on Stop (the flushed final chunk); stopVoice() only makes its own call as a fallback when there's no in-flight chunk to flush. gatedRefine cost-guards the periodic ticks; the flush call still always refines (see gatedRefine's comment).
      onState: function (s) { if (s === "fallback") st.voiceFallback = true; setVoiceStatus(s === "listening" ? (st.voiceFallback ? "MaiK Scribe is listening (device dictation)" : "MaiK Scribe is listening") : s === "fallback" ? "Whisper model not installed - using device dictation" : s === "preparing" ? "Preparing model…" : s === "downloading" ? (opdLive() ? "Downloading " + opdLive().name + "…" : opdMiniSelected() ? "Downloading Mai-Voice Mini…" : "Downloading model…") : ""); },
      onError: function (err) { setVoiceStatus(err === "clinical-unavailable" ? "On-device voice unavailable on this build." : "Voice error - tap to retry."); st.voiceOn = false; _amb = null; if (_elapsedTmr) { clearInterval(_elapsedTmr); _elapsedTmr = null; } paint(); }
    });
  }
  function togglePauseVoice() {
    if (!_amb) return;
    if (st.voicePaused) {                                   // Resume — back to listening, transcript keeps appending
      try { _amb.resume(); } catch (x) {}
      st.voicePaused = false; paint(); return;
    }
    // Pause = flush + process the audio so far: show "Finishing your dictation", refine the captured
    // transcript, then land on the paused state with the fresh transcript. Mirrors Stop but keeps the
    // session alive (resumable). The engine gates its own onRefine on !paused, so we refine here.
    // Same contract as stop(): true means the flushed window will deliver the COMPLETE transcript via
    // onRefine, so refining here too would draft the note from the stale pre-flush text (or from
    // nothing at all, which is what "Pause shows nothing scribed" was).
    var pauseFlushing = false;
    try { pauseFlushing = !!_amb.pause(); } catch (x) {}
    st.voicePaused = true;
    st.voiceProcessing = true;                              // render checks processing first -> the finishing animation
    _finishPending = true;                                  // doctor-initiated finish: failures must speak up
    if (_procTmr) { clearTimeout(_procTmr); _procTmr = null; }
    _procTmr = setTimeout(finishProcessing, 15000);         // safety: never hang the panel
    paint();
    if (!pauseFlushing) doRefine(st.voiceTranscript || _lastFullTranscript || "");   // updates the transcript; doRefine's .then(finishProcessing) clears the state
  }
  function stopVoice() {
    // _amb.stop() returns true when an in-flight chunk is being flushed AND that flush will itself
    // call onRefine with the COMPLETE transcript (see teardown() in voice-ambient.js) -- in that case
    // don't also refine here with our own stale (pre-flush) transcript. Only fall back to a manual
    // call when there's nothing to flush (or the flush won't refine, e.g. stopped while paused).
    var flushing = false;
    if (_amb) { try { flushing = !!_amb.stop(); } catch (x) {} _amb = null; }
    if (_elapsedTmr) { clearInterval(_elapsedTmr); _elapsedTmr = null; }
    st.voiceOn = false; st.voicePaused = false; st.voiceStatus = "";
    // Show a "Finishing…" state while the last chunk transcribes + notes draft (finishProcessing clears it).
    var willProcess = flushing || !!_lastFullTranscript;
    st.voiceProcessing = willProcess;
    _finishPending = willProcess;                           // covers BOTH paths: our own doRefine below
                                                            // and the flush's onRefine, which lands later.
    if (_procTmr) { clearTimeout(_procTmr); _procTmr = null; }
    if (willProcess) _procTmr = setTimeout(finishProcessing, 15000);   // safety: never hang the panel
    if (!flushing) doRefine(_lastFullTranscript);           // fallback end-of-consult refine over the whole transcript
    paint();
    // Stopped with no audio transcribed at all: previously the panel just returned to idle, which is
    // exactly the "I pressed Stop and nothing showed up" report. Say it plainly.
    if (!willProcess) { try { toast("Nothing was captured - check the microphone and try again."); } catch (e) {} finishProcessing(); }
  }

  // Doctor taps Accept on one suggestion row: writes ONLY that row into the assessment/an inv-order
  // draft; every other suggestion stays untouched until its own Accept is tapped.
  function scribeAccept(kind, idx) { st.scribeAnim = false; if (scribeAcceptOne(kind, idx)) paint(); }
  // Apply ONE accepted row into the assessment. NO repaint (accept-all batches then paints once).
  // Returns true if it changed state. Every path folds into st.assessVals only — never GHIS directly.
  function scribeAcceptOne(kind, idx) {
    var s = st.scribeSuggestions; if (!s) return false;
    if (kind === "dx" || kind === "ddx") {
      var name = kind === "dx" ? s.provisionalDx : (s.ddx[idx] && (s.ddx[idx].dx || s.ddx[idx].label));   // clean name, not "name (score)"
      if (!name) return false;
      // Explicit Accept OVERRIDES the touched-guard: that guard protects against PASSIVE ambient fill,
      // not a deliberate tap. _voiceMerge would silently drop this to conflicts while the UI shows
      // "Added" — so force-apply the value and mark it edited.
      st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
      st.assessVals.provisional_diagnosis = name; st.assessTouched.provisional_diagnosis = true;
      if (kind === "dx") s.acceptedDx = true; else { s.acceptedDdx = s.acceptedDdx || {}; s.acceptedDdx[idx] = true; }
      if (scribeClinicalOn()) scribeIcdSuggest(name);   // offers codes for a tap; never assigns one
    } else if (kind === "inv") {
      var inv = s.investigations[idx]; if (!inv) return false;
      // Fold every accepted investigation into the Management plan (accumulates across taps + "Accept all",
      // persists on Save). Scribe/Pro labels are free-text with no GHIS service id, so we must NOT stage them
      // as a single-slot invDraft order (that overwrote earlier accepts + posted serviceId:null -> order failed).
      appendPlan("management_plan", "Ix: " + inv.label);
      s.acceptedInv = s.acceptedInv || {}; s.acceptedInv[idx] = true;
    } else if (kind === "rx") {
      var rx = s.treatment && s.treatment[idx]; if (!rx) return false;
      appendPlan("management_plan", "Rx: " + rx.label);   // unchanged free-text path
      s.acceptedRx = s.acceptedRx || {}; s.acceptedRx[idx] = true;
      stageScribeRx(rx.label);                            // ADDITIVE structured rows + safety check
    } else if (kind === "fix") {
      var fx = s.corrections && s.corrections[idx]; if (!fx) return false;
      applyCorrection(fx);
      s.acceptedFix = s.acceptedFix || {}; s.acceptedFix[idx] = true;
    } else return false;
    return true;
  }
  // Accept every not-yet-accepted row in a section (investigations / treatment / corrections), one repaint.
  function scribeAcceptAll(kind) {
    var s = st.scribeSuggestions; if (!s) return;
    var list = kind === "inv" ? s.investigations : kind === "rx" ? s.treatment : kind === "fix" ? s.corrections : null;
    if (!list) return;
    var changed = false;
    for (var i = 0; i < list.length; i++) { if (scribeAcceptOne(kind, i)) changed = true; }
    st.scribeAnim = false; if (changed) paint();
  }
  // Apply an EMR correction to st.assessVals (spelling = in-place replace; misplaced = move offending
  // lines from the source field to the target field). Append-only into the target; never clears elsewhere.
  function applyCorrection(fx) {
    if (!fx) return;
    st.assessVals = st.assessVals || {};
    var cur = st.assessVals[fx.field] || "";
    if (fx.type === "spelling") {
      st.assessVals[fx.field] = cur.replace(new RegExp("\\b" + String(fx.from).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi"), fx.to);
    } else {
      var drop = {}; (fx.fromLines || []).forEach(function (l) { drop[String(l).trim()] = 1; });
      st.assessVals[fx.field] = cur.split("\n").filter(function (l) { return !drop[l.trim()]; }).join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
      appendPlan(fx.targetField, fx.from);
    }
    st.assessTouched = st.assessTouched || {}; st.assessTouched[fx.field] = true;
  }
  // Append a line into a plan textarea without disturbing what the doctor already typed (dedup on
  // substring, never clears). Marks the field touched so a later voice pass won't overwrite it.
  function appendPlan(name, line) {
    st.assessVals = st.assessVals || {};
    var cur = st.assessVals[name] || "";
    if (cur.indexOf(line) !== -1) return;
    st.assessVals[name] = cur ? (cur.replace(/\s+$/, "") + "\n" + line) : line;
    st.assessTouched = st.assessTouched || {}; st.assessTouched[name] = true;
  }
  // PURE: the server names evidence by scribe key ("cc"); the review panel names rows by form field
  // ("Chief_complaints_duration"). Unmatched, every correct line read "Not found in the recording". Only what
  // the model itself filled can be unsupported: a vital read from the speech on the phone has no quote to show.
  function _groundByField(ground, emrFields) {
    var bad = {}, src = ground.sources;
    (ground.ungroundedFields || []).forEach(function (k) { bad[k] = 1; });
    if (src) Object.keys(emrFields || {}).forEach(function (k) { if (emrFields[k] && !src[k]) bad[k] = 1; });
    return { ungroundedFields: Object.keys(bad).map(function (k) { return VOICE_MAP[k] || k; }) };
  }
  // PURE-ish: fold a Task-1 opd-scribe extract + Task-2 grounded suggestions into state. emrFields fold
  // via the SAME _voiceMerge manual-override guard as live dictation; suggestions are staged for review
  // only — nothing lands in the EMR/orders until scribeAccept() runs for that specific row. Exposed for
  // testing (CDP + a real audio pipeline both call this the same way).
  function _applyRefine(result) {
    result = result || {};
    var ef = result.emrFields || {};
    var updates = Object.keys(ef).map(function (k) { return { field: k, value: ef[k], applied: true }; });
    var m = _voiceMerge(st.assessVals, st.assessTouched, updates);
    st.assessVals = m.vals;
    // Voice refine autofills the EMR fields ONLY. Diagnostic / investigation SUGGESTIONS are NOT
    // auto-shown after a consult — the clinician taps "Ask MaiK" to pull them on demand.
    st.scribeStats = { filled: m.filled.length, suggestions: 0 };
    // Item 13b: a draft made on-device because the cloud was unreachable is flagged here, never
    // silently presented as the full-quality cloud draft. Reset (not just set) on every refine, so
    // the label disappears the moment a later cloud refine succeeds again.
    st.scribeOfflineDraft = !!result.offlineDraft;
    // Item 14: remember every field name the scribe has EVER filled this consult (first-fill order),
    // so the post-consult review panel can list them even after a later refine didn't touch them again.
    st.scribeFilledFields = st.scribeFilledFields || [];
    m.filled.forEach(function (name) { if (st.scribeFilledFields.indexOf(name) < 0) st.scribeFilledFields.push(name); });
    if (result.ground && (result.ground.ungroundedFields || result.ground.sources)) st.scribeGround = _groundByField(result.ground, ef);   // keep the latest non-empty snapshot; never erase a prior one with an empty refine
    paint();
    m.filled.forEach(putVoiceDom);
    return { filled: m.filled, dropped: m.dropped, conflicts: m.conflicts };
  }

  // ---- Item 14 review-panel actions: one field at a time, or "Accept all confirmed" as a batch. None
  // of this writes to GHIS - the value already sits in st.assessVals from live dictation; these just
  // record the doctor's explicit disposition (and, for Reject, actually clear the field).
  function scribeReviewAccept(field) {
    st.scribeReview = st.scribeReview || {};
    if (st.scribeReview[field]) return;
    st.scribeReview[field] = "accepted";
    logScribeFeedback(field, "accepted");
    paint();
  }
  function scribeReviewReject(field) {
    st.scribeReview = st.scribeReview || {};
    if (st.scribeReview[field]) return;
    st.scribeReview[field] = "rejected";
    st.assessVals = st.assessVals || {}; st.assessVals[field] = "";
    if (st.assessTouched) delete st.assessTouched[field];   // cleared, not doctor-edited -- no future edit-log noise
    putVoiceDom(field);
    logScribeFeedback(field, "rejected");
    paint();
  }
  // Navigation only (scroll + focus the real input in the accordion below) - no state change, no log.
  // The actual "edited" log fires from setField the moment the doctor changes the value (see above).
  function scribeReviewEdit(field) {
    try {
      var esc2 = (G.CSS && CSS.escape) ? CSS.escape(field) : field;
      var el = document.querySelector('#smdOpdEmr [data-oe-inp="assess:' + esc2 + '"]');
      var acc = el && el.closest ? el.closest("details.oe-acc") : null; if (acc && !acc.open) acc.open = true;
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" });
      if (el && el.focus) el.focus();
    } catch (e) {}
  }
  function scribeReviewAcceptAll() {
    var rows = _buildReviewRows(st.scribeFilledFields, st.assessVals, st.assessTouched, st.scribeGround);
    st.scribeReview = st.scribeReview || {};
    var changed = false;
    rows.forEach(function (r) {
      if (st.scribeReview[r.field] || r.supported === false) return;   // never bulk-accept an unsupported row
      st.scribeReview[r.field] = "accepted"; logScribeFeedback(r.field, "accepted"); changed = true;
    });
    if (changed) paint();
  }

  // ==== MaiK Scribe clinical wiring (flag smd_scribe_clinical, DEFAULT ON) =========================
  // Six finished modules (scribe-drugfix / scribe-rx / scribe-icdsug / scribe-safety / scribe-speaker /
  // scribe-templates) are called from here and nowhere else. Every call is feature-detected, so a build
  // missing one degrades to the pre-wiring behaviour instead of throwing, and
  // localStorage.setItem("smd_scribe_clinical","off") restores that behaviour everywhere.
  //
  // The existing clinical gates are NOT weakened by anything below:
  //   - nothing reaches the EMR, an order or the prescription pad without the doctor's own tap;
  //   - a field the doctor edited is still protected by assessTouched / _voiceMerge;
  //   - no dose, drug or code is ever invented - a module that returns nothing renders nothing.
  function scribeClinicalOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_clinical") === "off") return false; } catch (e) {} return true; }

  // ---- 1. Misheard drug names (scribe-drugfix.js) ------------------------------------------------
  // The recording and the VoiceNote the doctor reads are NEVER rewritten. Only the copy handed to the
  // structuring pass is corrected, every correction is listed on screen, and each one has its own Undo
  // (which re-drafts the note without it). The module only corrects unambiguous single matches.
  function drugFixOpts() { return { drugs: (G.MEDDRUGS && G.MEDDRUGS._list) || [], fuzzy: G.DrugFuzzy }; }
  // PURE: re-apply only the corrections the doctor has NOT undone. `corrections` are scribe-drugfix
  // rows ({from, to, index}) computed against THIS exact `src`; a row whose span no longer matches the
  // source is skipped rather than spliced somewhere it was not measured. Exposed for tests.
  function _drugFixText(src, corrections, undone) {
    var out = String(src == null ? "" : src), u = undone || {};
    var list = (corrections || []).filter(function (c) { return c && !u[c.from + ">" + c.to]; });
    for (var i = list.length - 1; i >= 0; i--) {
      var c = list[i], from = String(c.from);
      if (out.slice(c.index, c.index + from.length) !== from) continue;
      out = out.slice(0, c.index) + c.to + out.slice(c.index + from.length);
    }
    return out;
  }
  // PURE: one display row per correction, carrying whether the doctor has undone it. Exposed for tests.
  function _drugFixRows(corrections, undone) {
    var u = undone || {};
    return (corrections || []).filter(Boolean).map(function (c) {
      return { from: String(c.from), to: String(c.to), confidence: c.confidence, undone: !!u[c.from + ">" + c.to] };
    });
  }
  // Brand names that sound like a word MaiK heard but does not know (scribe-drugsuggest.js). Read from the drug database on
  // this phone; without that download there is nothing to look in and nothing is shown. Never applied without a tap.
  var _drugWords = null;
  function drugWords() {
    if (!_drugWords) {
      var url = "/data/scribe/ordinary-words.json";
      _drugWords = (G.SMD_CONTENT && G.SMD_CONTENT.fetchJSON ? G.SMD_CONTENT.fetchJSON(url, { optional: true })
        : G.fetch(url).then(function (r) { return r.ok ? r.json() : null; })).then(function (t) {
          if (!t) { _drugWords = null; return null; }
          var o = Object.create(null); String(t).split(" ").forEach(function (w) { o[w] = 1; }); return o;
        }, function () { _drugWords = null; return null; });
    }
    return _drugWords;
  }
  function scribeDrugSuggest(src) {
    var S = G.SMD_SCRIBEDRUGSUGGEST, DB = G.SMD_OFFLINEDB;
    if (!(scribeClinicalOn() && S && src && DB && DB.installed && DB.installed() && DB.query)) return Promise.resolve();
    return drugWords().then(function (words) {
      if (!words) return;
      var gen = Object.create(null), extra = [];
      ((G.MEDDRUGS && G.MEDDRUGS._list) || []).forEach(function (d) {
        [d.generic].concat(d.brands || []).forEach(function (n) { var m = /^[A-Za-z]{4,}/.exec(String(n || "")), k = m && S.key(m[0]); if (k && !gen[k]) { gen[k] = 1; extra.push(m[0]); } });
      });
      return S.suggest(src, {
        isKnown: function (k) { return !!(words[k] || words[k.replace(/s$/, "")] || gen[k]); },
        lookup: function (letters, s) {
          var q = S.lookupQuery(letters, s);
          return DB.query(q.sql, q.vals).then(function (raw) {
            var rows = S.rowsFrom(raw, function (k) { return gen[k]; }), have = {}, k0 = S.key(s.word);
            rows.forEach(function (r) { have[S.key(r.name)] = r; });
            if (have[k0] && have[k0].n >= 8) return [];        // a brand many makers sell: heard correctly
            extra.forEach(function (n) { var k = S.key(n); if (!have[k] && letters.indexOf(k.charAt(0)) >= 0) rows.push({ name: n, n: 0, generic: true }); });
            return rows;
          });
        }
      });
    }).catch(function () {});
  }
  function showDrugHints(src) {
    scribeDrugSuggest(src).then(function (list) {
      if (!list || src !== st.scribeDrugFixSrc) return;   // nothing to look in, or a newer transcript is on screen
      st.scribeDrugHints = list; paint();
    });
  }
  // PURE: put each name the doctor picked where the word was heard. Whole words only. Exposed for tests.
  function _drugPickText(text, picked) {
    return Object.keys(picked || {}).reduce(function (t, from) {
      if (picked[from] === from || !/^[A-Za-z][A-Za-z'-]*$/.test(from)) return t;
      return t.replace(new RegExp("(^|[^A-Za-z'-])" + from + "(?![A-Za-z'-])", "gi"), function (m, before) { return before + picked[from]; });
    }, String(text == null ? "" : text));
  }
  // arg "row:option" picks a name, "row:keep" leaves the word as heard, "row:undo" takes the choice back.
  function scribeDrugPick(arg) {
    var a = String(arg).split(":"), h = (st.scribeDrugHints || [])[+a[0]]; if (!h) return;
    var P = st.scribeDrugPicked = st.scribeDrugPicked || {}, was = P[h.from];
    if (a[1] === "undo") delete P[h.from]; else P[h.from] = a[1] === "keep" ? h.from : h.options[+a[1]];
    var changed = (was || h.from) !== (P[h.from] || h.from), src = st.scribeDrugFixSrc || _lastFullTranscript || st.voiceTranscript || "";
    if (!changed || !src) { paint(); return; }
    _lastRefinedTranscript = ""; _lastFullRefined = "";
    _finishPending = true; st.voiceProcessing = true; paint(); doRefine(src);
  }
  function drugHintPanel(st) {
    var P = st.scribeDrugPicked || {}, done = {};
    (st.scribeDrugFixes || []).forEach(function (c) { if (c) done[String(c.from).toLowerCase()] = 1; });
    var rows = (st.scribeDrugHints || []).map(function (h, i) {
      if (done[String(h.from).toLowerCase()]) return "";
      var p = P[h.from], word = esc(h.from);
      if (p) return '<div class="oe-ai-row"><div class="oe-ai-main"><div class="oe-ai-label">' + (p === h.from ? word : word + " " + ms("arrow_forward") + " " + esc(p)) + '</div><div class="oe-ai-why">' +
        (p === h.from ? "Kept as heard." : "You chose this name.") + '</div></div><button type="button" class="oe-dh-opt" data-oe-act="scribe-drug-pick:' + i + ':undo" aria-label="Change ' + word + '">Change</button></div>';
      return '<div class="oe-ai-row oe-dh-row"><div class="oe-ai-main"><div class="oe-ai-label">Heard "' + word + '"</div><div class="oe-dh-opts" role="group" aria-label="Names that sound like ' + word + '">' +
        h.options.map(function (o, j) { return '<button type="button" class="oe-dh-opt" data-oe-act="scribe-drug-pick:' + i + ":" + j + '">' + esc(o) + "</button>"; }).join("") +
        '<button type="button" class="oe-dh-opt keep" data-oe-act="scribe-drug-pick:' + i + ':keep">Keep as heard</button></div></div></div>';
    }).join("");
    if (!rows) return "";
    return '<section class="oe-ai-panel oe-scx"><h3 class="oe-h3">' + ms("medication") + "Check these drug names</h3>" + rows +
      '<div class="oe-ai-disc">' + ms("info") + "<span>These words are not in the drug list. The names only sound similar, and the right one may be missing. MaiK re-drafts the note when you choose.</span></div></section>";
  }
  // Toggle one correction off (or back on) and re-draft the note from the same transcript, so Undo
  // actually changes the draft rather than only the label. Doctor-initiated, so failures speak up.
  function scribeDrugFixUndo(i) {
    var c = (st.scribeDrugFixes || [])[+i]; if (!c) return;
    st.scribeDrugFixUndone = st.scribeDrugFixUndone || {};
    var k = c.from + ">" + c.to;
    if (st.scribeDrugFixUndone[k]) delete st.scribeDrugFixUndone[k]; else st.scribeDrugFixUndone[k] = true;
    var src = st.scribeDrugFixSrc || _lastFullTranscript || st.voiceTranscript || "";
    _lastRefinedTranscript = ""; _lastFullRefined = "";
    if (src) { _finishPending = true; st.voiceProcessing = true; paint(); doRefine(src); return; }
    paint();
  }
  function drugFixPanel(st) {
    var rows = _drugFixRows(st.scribeDrugFixes, st.scribeDrugFixUndone);
    if (!rows.length) return "";
    return '<section class="oe-ai-panel oe-scx"><h3 class="oe-h3">' + ms("spellcheck") + "Drug names MaiK corrected</h3>" +
      rows.map(function (r, i) {
        return '<div class="oe-ai-row"><div class="oe-ai-main"><div class="oe-ai-label">' + esc(r.from) + " " + ms("arrow_forward") + " " + esc(r.to) +
          (r.undone ? '<span class="oe-rev-badge">' + ms("undo") + "Undone</span>" : "") + "</div>" +
          '<div class="oe-ai-why">Heard as "' + esc(r.from) + '" in the recording.</div></div>' +
          '<button class="oe-ai-accept" data-oe-act="scribe-drugfix-undo:' + i + '">' + ms(r.undone ? "redo" : "undo") + (r.undone ? "Redo" : "Undo") + "</button></div>";
      }).join("") +
      '<div class="oe-ai-disc">' + ms("info") + "<span>Your recording is unchanged. MaiK used the corrected names to draft this note. Undo re-drafts it without that correction.</span></div></section>";
  }

  // ---- 2. Dictated treatment to structured medicine rows (scribe-rx.js) --------------------------
  // ADDITIVE. scribeAcceptOne("rx") still writes its free-text "Rx:" line into the Management plan
  // exactly as before; these rows are a second, structured read of that same accepted text which the
  // doctor can hand to the prescription pad. An `unparsed` line is SURFACED, never dropped.
  function _scribeRxParse(text) {
    if (!(G.SMD_SCRIBERX && G.SMD_SCRIBERX.parse)) return null;
    try {
      return G.SMD_SCRIBERX.parse(text, { parseLine: (G.SMD_RX && G.SMD_RX._parseVoiceRx) || null, drugs: (G.MEDDRUGS && G.MEDDRUGS._list) || [] });
    } catch (e) { return null; }
  }
  // PURE: fold one parse result into what is already staged, de-duplicating on the verbatim line so
  // re-accepting (or "Accept all") never doubles a medicine. Exposed for tests.
  function _mergeRxRows(prev, parsed) {
    var rows = ((prev && prev.rows) || []).slice(), unparsed = ((prev && prev.unparsed) || []).slice();
    var seen = {}, seenU = {};
    rows.forEach(function (r) { seen[r.verbatim] = 1; });
    unparsed.forEach(function (l) { seenU[l] = 1; });
    ((parsed && parsed.rows) || []).forEach(function (r) { if (r && !seen[r.verbatim]) { seen[r.verbatim] = 1; rows.push(r); } });
    ((parsed && parsed.unparsed) || []).forEach(function (l) { if (l && !seenU[l]) { seenU[l] = 1; unparsed.push(l); } });
    return { rows: rows, unparsed: unparsed };
  }
  // Stage one accepted treatment line and re-run the safety check over everything staged so far.
  function stageScribeRx(text) {
    if (!scribeClinicalOn()) return;
    var parsed = _scribeRxParse(text); if (!parsed) return;
    st.scribeRx = _mergeRxRows(st.scribeRx, parsed);
    var sf = _scribeSafetyCheck(st.scribeRx.rows, _scribeSafetyCtx(st));
    st.scribeSafety = sf ? { findings: _safetyRows(sf.findings), summary: sf.summary } : null;
    // A critical or major finding was just produced for a newly staged line: one warning buzz (this runs
    // on staging, never on re-render).
    try {
      if (st.scribeSafety && (st.scribeSafety.findings || []).some(function (f) { return f.severity === "critical" || f.severity === "major"; }) && G.SMD_HAPTICS) G.SMD_HAPTICS.warning();
    } catch (e) {}
  }
  // Hand the staged rows to the prescription pad. toRegimen marks a DICTATED dose source:"ai", which
  // is what makes rx-build flag it unverified - a spoken dose must be read back before signing.
  function scribeRxToPad() {
    var rows = (st.scribeRx && st.scribeRx.rows) || [];
    if (!rows.length) { toast("No structured medicines to send yet."); return; }
    if (!(G.SMD_RX && G.SMD_RX.open && G.SMD_SCRIBERX && G.SMD_SCRIBERX.toRegimen)) { toast("The prescription pad is not available on this build."); return; }
    try { G.SMD_RX.open({ regimen: G.SMD_SCRIBERX.toRegimen(rows), topic: "MaiK Scribe" }); } catch (e) { toast("Could not open the prescription pad."); }
  }
  function pickDrug(i) {
    var m = (st.medResults || [])[i]; if (!m) return;
    var p = (st.medDraft && !st.medDraft.drug) ? st.medDraft : {};   // what was dictated, when this came from "Order"
    st.medDraft = { drug: m, route: p.route || "", form: p.form || "", qty: p.qty || "", frequency: p.frequency || "", duration: p.duration || "", remarks: p.remarks || "" };
    st.medResults = []; st.medQuery = ""; paint();
  }
  // WardSynQ hospital: take one dictated medicine to the Medications tab, searched and with the dictated
  // route, frequency and duration in place. The doctor picks the product, sees the allergy and interaction
  // check, and prescribes there. Nothing is ordered from here.
  function scribeRxOrder(i) {
    var r = ((st.scribeRx && st.scribeRx.rows) || [])[i]; if (!r) return;
    var said = [r.strength, r.dose].filter(Boolean).join(", ");
    st.medDraft = { route: r.route || "", frequency: r.freq || "", duration: r.duration || "", remarks: said ? "Dictated: " + said : "" };
    st.medQuery = r.generic || r.drug || "";
    switchTab("meds"); scheduleSearch("med");
  }
  function scribeRxPanel(st) {
    var rx = st.scribeRx; if (!rx || (!(rx.rows || []).length && !(rx.unparsed || []).length)) return "";
    var rows = (rx.rows || []).map(function (r, i) {
      var bits = [r.strength, r.dose, r.freq, r.duration, r.route].filter(Boolean).join(" · ");
      return '<div class="oe-ai-row"><div class="oe-ai-main"><div class="oe-ai-label">' + esc(r.generic || r.drug) +
        (r.matched ? "" : '<span class="oe-rev-badge">' + ms("help") + "Not in the drug index</span>") + "</div>" +
        '<div class="oe-ai-why">' + (bits ? esc(bits) : "No dose, frequency or duration was dictated.") + "</div></div>" +
        (st.source === "wardsynq" ? '<button class="oe-ai-accept" data-oe-act="scribe-rx-order:' + i + '" aria-label="Order ' + esc(r.generic || r.drug) + '">' + ms("send") + "Order</button>" : "") + "</div>";
    }).join("");
    var un = (rx.unparsed || []).length ? '<div class="oe-ai-row"><div class="oe-ai-main"><div class="oe-ai-label">' + ms("warning") +
      'Could not be read as a medicine</div><div class="oe-ai-why">' + (rx.unparsed || []).map(function (l) { return esc(l); }).join("<br>") +
      "</div></div></div>" : "";
    var send = (rx.rows || []).length ? '<button class="oe-ai-acceptall" data-oe-act="scribe-rx-pad">' + ms("prescriptions") + "Send to prescription pad</button>" : "";
    return '<section class="oe-ai-panel oe-scx-rx"><div class="oe-ai-ghead"><h3 class="oe-h3">' + ms("medication") + "Medicines from your dictation</h3>" + send + "</div>" +
      rows + un +
      '<div class="oe-ai-disc">' + ms("info") + "<span>Read back from what you dictated. No dose is filled in for you. Nothing is prescribed until you " + (st.source === "wardsynq" ? "order each one, or send these to the prescription pad and sign there." : "send these to the prescription pad and sign there.") + "</span></div></section>";
  }

  // ---- 3. ICD candidates for an accepted diagnosis (scribe-icdsug.js) ----------------------------
  // Offered, never assigned. Each candidate needs its own tap, which appends "CODE - term" to the
  // provisional diagnosis the same way the manual ICD search already does. suggest() never rejects.
  // PURE: candidates to display rows. Exposed for tests.
  function _icdCandidateRows(list) {
    return (list || []).filter(function (c) { return c && c.code; }).map(function (c) {
      return { code: String(c.code), term: String(c.term || ""), score: typeof c.score === "number" ? c.score : null };
    });
  }
  function scribeIcdSuggest(text) {
    if (!(G.SMD_SCRIBEICD && G.SMD_SCRIBEICD.suggest && G.SMD_ICD && G.SMD_ICD.localSearch)) return;
    var forPatient = st;
    try {
      // OpenMed disease tagger (openmed-ner.js, flag smd_openmed_disease, DEFAULT OFF, fails closed until
      // its licence and checksums are pinned) splits a combined diagnosis into conditions for the search.
      var N = G.SMD_OPENMED_NER, ext = (N && N.status && N.status("disease").ok) ? N.diseases : undefined;
      G.SMD_SCRIBEICD.suggest(text, { search: G.SMD_ICD.localSearch, extract: ext }).then(function (rows) {
        if (st !== forPatient) return;
        var out = _icdCandidateRows(rows);
        if (!out.length) return;                               // nothing found: show nothing, never a guess
        st.scribeIcd = out; paint();
      });
    } catch (e) {}
  }
  function scribeIcdAccept(i) {
    var c = (st.scribeIcd || [])[+i]; if (!c) return;
    var name = "provisional_diagnosis";
    st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
    var cur = st.assessVals[name] || "", line = esc2Line(c.code) + " - " + esc2Line(c.term);
    if (cur.indexOf(line) < 0) st.assessVals[name] = cur ? (cur + (/\n$/.test(cur) ? "" : "\n") + line) : line;
    st.assessTouched[name] = true;
    st.scribeIcd = null;
    putVoiceDom(name); paint();
    toast("ICD code added: " + c.code);
  }
  function scribeIcdPanel(st) {
    var rows = st.scribeIcd; if (!rows || !rows.length) return "";
    return '<section class="oe-ai-panel oe-scx-icd"><h3 class="oe-h3">' + ms("tag") + "ICD codes for this diagnosis</h3>" +
      rows.map(function (c, i) {
        return '<div class="oe-ai-row"><div class="oe-ai-main"><div class="oe-ai-label">' + esc(c.code) + "</div>" +
          '<div class="oe-ai-why">' + esc(c.term) + "</div></div>" +
          '<button class="oe-ai-accept" data-oe-act="scribe-icd:' + i + '">' + ms("add") + "Add</button></div>";
      }).join("") +
      '<div class="oe-ai-disc">' + ms("info") + "<span>Suggestions from the offline ICD index. Tap one to add it to the provisional diagnosis; nothing is coded for you.</span></div></section>";
  }

  // ---- 4. Safety review of the scribed medicines (scribe-safety.js) ------------------------------
  // Runs the app's OWN engines (SMD_RX._analyzeRegimenSafety + INTERACTIONS.checkInteractions) over the
  // staged rows the moment they are accepted. `summary` is rendered VERBATIM: it is worded never to
  // imply the prescription is cleared, so it must not be paraphrased or replaced here.
  function _scribeSafetyCtx(st) {
    var v = (st && st.assessVals) || {}, p = (st && st.patient) || {};
    return {
      allergies: v.Known_allergies_details || "",
      age: (p.age != null && p.age !== "") ? p.age : "",     // from the patient record when the caller supplied one
      sex: p.sex || "",
      pregnancy: "",                                          // never inferred from an LMP - no rule reads it today
      renal: v.Renal_yesNo === "Y"
    };
  }
  function _scribeSafetyCheck(rows, ctx) {
    if (!(G.SMD_SCRIBESAFETY && G.SMD_SCRIBESAFETY.check)) return null;
    try {
      return G.SMD_SCRIBESAFETY.check(rows, ctx, {
        analyzeRegimen: (G.SMD_RX && G.SMD_RX._analyzeRegimenSafety) || null,
        checkInteractions: (G.INTERACTIONS && G.INTERACTIONS.checkInteractions) || null
      });
    } catch (e) { return null; }
  }
  // PURE: findings to display rows. Exposed for tests.
  function _safetyRows(findings) {
    return (findings || []).filter(Boolean).map(function (f) {
      return { severity: String(f.severity || "moderate"), drug: String(f.drug || ""), message: String(f.message || "") };
    });
  }
  function safetyPanel(st) {
    var sf = st.scribeSafety; if (!sf) return "";
    var body = (sf.findings || []).map(function (f) {
      return '<div class="oe-ai-row"><div class="oe-ai-main"><div class="oe-ai-label"><span class="oe-sev ' + esc(f.severity) + '">' + esc(f.severity) + "</span>" +
        esc(f.drug || "This prescription") + "</div>" +
        '<div class="oe-ai-why">' + esc(f.message) + "</div></div></div>";
    }).join("");
    return '<section class="oe-ai-panel oe-scx-safety"><h3 class="oe-h3">' + ms("gpp_maybe") + "Medicine safety check</h3>" + body +
      '<div class="oe-ai-disc">' + ms("info") + "<span>" + esc(sf.summary) + "</span></div></section>";
  }

  // ---- 5. Doctor / Patient labelling in the Q&A view (scribe-speaker.js) -------------------------
  // Replaces the wording-only guess. A turn the module could not tell apart is labelled "unknown" and
  // is SHOWN as Unknown speaker - never quietly rendered as the doctor - and one tap relabels it.
  // PURE-ish: label `src`, then fold the doctor's manual corrections back in through the module's own
  // relabel(). `fixes` = { "<turn index>": "doctor" | "patient" }. Exposed for tests.
  function _speakerTurns(src, fixes) {
    if (!(G.SMD_SCRIBESPEAKER && G.SMD_SCRIBESPEAKER.label)) return null;
    var turns;
    try { turns = (G.SMD_SCRIBESPEAKER.label(src) || {}).turns || []; } catch (e) { return null; }
    var f = fixes || {};
    for (var k in f) {
      if (!Object.prototype.hasOwnProperty.call(f, k)) continue;
      var i = +k;
      if (turns[i] && G.SMD_SCRIBESPEAKER.relabel) turns = G.SMD_SCRIBESPEAKER.relabel(turns, i, f[k]);
    }
    return turns;
  }
  var SPEAKER_WHO = { doctor: "Doctor", patient: "Patient", unknown: "Unknown speaker" };
  function speakerQaHtml(turns) {
    return '<div class="oe-vc-qa">' + turns.map(function (t, i) {
      var cls = t.speaker === "doctor" ? "dr" : t.speaker === "patient" ? "pt" : "unk";
      var fix = t.manual ? '<span class="oe-vc-fixed">' + ms("check") + "You set this</span>"
        : '<span class="oe-vc-fix">' +
          '<button class="oe-vc-fixb" data-oe-act="scribe-speaker:' + i + ':doctor" aria-label="Mark this turn as the doctor">Doctor</button>' +
          '<button class="oe-vc-fixb" data-oe-act="scribe-speaker:' + i + ':patient" aria-label="Mark this turn as the patient">Patient</button></span>';
      return '<div class="oe-vc-turn ' + cls + '"><span class="oe-vc-who">' + (SPEAKER_WHO[t.speaker] || SPEAKER_WHO.unknown) + "</span>" + esc(t.text) + fix + "</div>";
    }).join("") + '<div class="oe-vc-qa-note">' + ms("info") +
      "Auto-labelled from the conversation. A turn MaiK could not tell apart is marked Unknown speaker - tap Doctor or Patient to correct it. Never changes an EMR field.</div></div>";
  }
  function scribeSpeakerFix(arg) {
    var p = String(arg).split(":"), i = +p[0], who = p[1];
    if (who !== "doctor" && who !== "patient") return;
    st.scribeSpeakerFix = st.scribeSpeakerFix || {};
    st.scribeSpeakerFix[i] = who;
    paint();
  }

  // ---- 6. Specialty templates (scribe-templates.js) ----------------------------------------------
  // Remembered per doctor (the localStorage key carries the documenting author), so a paediatrician
  // does not re-pick it every consult. The chosen template's promptLines are sent to the server as
  // `specialtyPrompt` (functions/api/ai/[[path]].js already reads body.specialtyPrompt); its
  // requiredFields drive a "still blank" prompt in the review panel. Documentation prompts only - the
  // registry never prescribes or diagnoses.
  function _specialtyKey(author) { return "smd_scribe_specialty" + (author ? ":" + String(author).replace(/\s+/g, "_") : ""); }
  function scribeSpecialtyId() {
    if (!scribeClinicalOn() || !(G.SMD_SCRIBETPL && G.SMD_SCRIBETPL.get)) return "";
    var v = ""; try { v = (G.localStorage && G.localStorage.getItem(_specialtyKey(st && st.author))) || ""; } catch (e) { v = ""; }
    // A1: no template picked yet -> the template of the doctor's specialty kit (e.g. obgyn), if any.
    if (!v && kitsOn() && G.SMD_KITS.myScribe) { try { v = G.SMD_KITS.myScribe() || ""; } catch (e) { v = ""; } }
    return v;
  }
  function setScribeSpecialty(id) {
    try { if (G.localStorage) G.localStorage.setItem(_specialtyKey(st && st.author), id || ""); } catch (e) {}
    paint();
  }
  // PURE: the extra prompt block for the extract body, or "" when this specialty adds nothing.
  function _specialtyPrompt(tpl) {
    var lines = (tpl && tpl.promptLines) || [];
    return lines.length ? lines.join("\n") : "";
  }
  // PURE: which of a specialty's required fields are still blank. The template's keys are voice-field
  // keys, mapped through VOICE_MAP to this form's own field names; a key this form cannot save is
  // skipped rather than reported as missing. Exposed for tests.
  function _requiredMissing(requiredFields, vals) {
    vals = vals || {};
    var out = [];
    (requiredFields || []).forEach(function (k) {
      var name = VOICE_MAP[k]; if (!name) return;
      var v = vals[name];
      if (v == null || String(v).trim() === "") out.push({ field: name, label: fieldLabel(name) });
    });
    return out;
  }
  // The picker itself, on the MaiK Scribe panel head. Buttons (not a select) to match the language
  // toggle beside it; the current choice is the only pressed one.
  // ONE line, not the 20-chip grid it used to be (owner, 2026-09-26: the grid filled the first screen
  // of the consult and pushed the mic and the note below the fold). Same choice, same storage key, and
  // picking a kit on the Specialty tab still sets it (kitHost.setScribe), so the two stay in step.
  function specialtyPicker() {
    if (!scribeClinicalOn() || !(G.SMD_SCRIBETPL && G.SMD_SCRIBETPL.list)) return "";
    var cur = scribeSpecialtyId() || (G.SMD_SCRIBETPL.DEFAULT_ID || "general");
    var list = G.SMD_SCRIBETPL.list() || [];
    if (!list.length) return "";
    return '<div class="oe-vc-spec1"><span>Listening as</span><select class="oe-vc-spec1s" data-oe-inp="scribe-spec" aria-label="Consultation specialty">' +
      list.map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === cur ? " selected" : "") + ' title="' + esc(t.description || "") + '">' + esc(t.label) + "</option>";
      }).join("") + "</select>" + (kitsOn() ? '<button type="button" class="oe-vc-spec1k" data-oe-act="tab:kit" title="Open the Specialty tab">' + ms("stethoscope") + "Kit</button>" : "") + "</div>";
  }
  function opdLive() { return (G.SMD_VOICE && G.SMD_VOICE.livePick && G.SMD_VOICE.livePick()) || null; }   // the live model in use, Mini or V2 Live
  function opdMiniSelected() {
    try { return !!(G.localStorage && G.localStorage.getItem("smd_mai_voice_mini_use") === "1"); } catch (e) { return false; }
  }
  function setOpdVoiceModel(val) {
    var useMini = val === "mai-voice-mini";
    if (G.SMD_VOICE && G.SMD_VOICE.setMiniUse) G.SMD_VOICE.setMiniUse(useMini);
    else { try { if (G.localStorage) G.localStorage.setItem("smd_mai_voice_mini_use", useMini ? "1" : "0"); } catch (e) {} }
    if (st.voiceOn) stopVoice();
    var V2 = G.SMD_VOICE && G.SMD_VOICE.live && G.SMD_VOICE.live.v2;
    if (V2 && val === V2.key) V2.use(true);
    var L = opdLive();
    if (L) {
      L.check().then(function (ok) {
        if (ok) { st.miniDlNote = ""; paint(); return; }
        st.miniDlNote = "Downloading " + L.name + " 0%"; paint();
        L.api().download({ onProgress: function (p) { st.miniDlNote = "Downloading " + L.name + " " + Math.round((p || 0) * 100) + "%"; paint(); } })
          .then(function () { st.miniDlNote = ""; L.check(); toast(L.name + " ready."); paint(); })
          .catch(function () { st.miniDlNote = L.name + " download failed. Retry in Settings > Voice models."; paint(); });
      }).catch(function () { paint(); });
      return;
    }
    st.miniDlNote = "";
    paint();
  }
  function voiceModelPicker() {
    if (!G.SMD_MAI_VOICE_MINI && !(G.SMD_VOICE && G.SMD_VOICE.miniUseOn)) return "";
    var useMini = opdMiniSelected(), V2 = G.SMD_VOICE && G.SMD_VOICE.live && G.SMD_VOICE.live.v2, useV2 = !!V2 && opdLive() === V2;
    var ready = !!(G.SMD_VOICE && G.SMD_VOICE.miniAvailable && G.SMD_VOICE.miniAvailable());
    var miniLbl = ready ? "Mai-Voice Mini (ready, 5 langs)" : "Mai-Voice Mini (~134 MB, 5 langs)";
    return '<div class="oe-vc-spec1 oe-vc-msel"><span>Voice model</span>' +
      '<select class="oe-vc-spec1s" data-oe-inp="voice-model" aria-label="Voice model">' +
        '<option value="default"' + (!useMini && !useV2 ? " selected" : "") + '>Default (auto)</option>' +
        '<option value="mai-voice-mini"' + (useMini ? " selected" : "") + '>' + esc(miniLbl) + '</option>' +
        (V2 && V2.api() ? '<option value="' + V2.key + '"' + (useV2 ? " selected" : "") + '>Mai-Voice V2.2 (' + (V2.ready() ? "ready" : "~260 MB") + ', 5 langs, live)</option>' : "") +
      '</select>' +
      (st.miniDlNote ? '<span class="oe-vc-mdlnote" aria-live="polite" style="font-variant-numeric:tabular-nums">' + esc(st.miniDlNote) + '</span>' : "") +
      '</div>';
  }
  // The review panel's "this specialty expects these" prompt. Never fills anything in.
  function specialtyMissingHtml(st) {
    if (!scribeClinicalOn() || !(G.SMD_SCRIBETPL && G.SMD_SCRIBETPL.get)) return "";
    var tpl = G.SMD_SCRIBETPL.get(scribeSpecialtyId());
    var miss = _requiredMissing(tpl.requiredFields, st.assessVals);
    if (!miss.length) return "";
    return '<div class="oe-ai-row oe-scx-miss"><div class="oe-ai-main"><div class="oe-ai-label">' + ms("help") + esc(tpl.label) + ": still blank</div>" +
      '<div class="oe-ai-why">' + miss.map(function (m) { return esc(m.label); }).join(", ") + ". MaiK did not hear these - add them if they apply.</div></div></div>";
  }

  // What doRefine actually SENDS for structuring: the transcript with misheard drug names corrected
  // (module 1) and the chosen specialty's prompt lines attached (module 6). The transcript the doctor
  // reads is never touched - only this copy. Flag off, or either module absent, returns the
  // transcript unchanged with no extra body key, so the request is identical to the pre-wiring one.
  // Seconds of NEW dictation since the last refine we actually sent. The server meters the scribe by
  // audio captured, not by how often we call it (functions/_ai_usage.js scribeChargeSec), so this must
  // be the DELTA: every refine resends the whole growing transcript, and billing that in full would
  // charge the same minute again on every pass. Stamped only when a call is really sent.
  var _lastScribeSentAt = 0, _prevScribeSentAt = 0;
  function scribeSec() {
    var t = now();
    var prev = _lastScribeSentAt || st.voiceStartedAt || t;
    _prevScribeSentAt = _lastScribeSentAt; _lastScribeSentAt = t;
    var sec = Math.round((t - prev) / 1000);
    return (sec > 0 && sec < 3600) ? Math.min(sec, 300) : 0;   // the server clamps too; 0 = let it use its floor
  }
  // A prepared send that is then ABANDONED (a delta with nothing new to say) must not consume the
  // meter's clock: the seconds it covered belong to the next call that actually goes out.
  function _unsendScribeSec() { _lastScribeSentAt = _prevScribeSentAt; }

  function scribeSendPrep(transcript) {
    var out = { text: transcript, opts: { sec: scribeSec() } };
    if (!scribeClinicalOn()) return out;
    if (G.SMD_SCRIBEDRUGFIX && G.SMD_SCRIBEDRUGFIX.correct) {
      try {
        var fx = G.SMD_SCRIBEDRUGFIX.correct(transcript, drugFixOpts()) || {};
        st.scribeDrugFixes = fx.corrections || [];
        st.scribeDrugFixSrc = transcript;
        out.text = _drugFixText(transcript, st.scribeDrugFixes, st.scribeDrugFixUndone);
      } catch (e) { st.scribeDrugFixes = []; }
    }
    out.text = _drugPickText(out.text, st.scribeDrugPicked);
    if (G.SMD_SCRIBETPL && G.SMD_SCRIBETPL.get) {
      var sp = _specialtyPrompt(G.SMD_SCRIBETPL.get(scribeSpecialtyId()));
      if (sp) out.opts.specialtyPrompt = sp;        // SMD_AI.extract merges an options OBJECT into the body as-is
    }
    return out;
  }

  // All the clinical panels in one slot, safety first (it is the one a doctor must not scroll past).
  function scribeClinicalPanels(st) {
    if (!scribeClinicalOn()) return "";
    return safetyPanel(st) + scribeRxPanel(st) + scribeIcdPanel(st) + drugHintPanel(st) + drugFixPanel(st);
  }

  // ---- Item 15: correction feedback log (localStorage, capped ring buffer, NO transcript/audio/PHI) --
  // Records only: which scribe-filled field, what the doctor did with it (accepted/edited/rejected),
  // the dictation language, and when. This is how the owner finds which fields MaiK gets wrong most -
  // never the words themselves.
  var SCRIBE_FEEDBACK_KEY = "smd_scribe_feedback_log", SCRIBE_FEEDBACK_CAP = 200;
  function scribeFeedbackOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_feedback") === "off") return false; } catch (e) {} return true; }
  // PURE: push one entry into a capped ring buffer, dropping the OLDEST when over cap. Never mutates
  // `buf`. Exposed for tests.
  function _feedbackPush(buf, entry, cap) {
    var out = (buf || []).slice();
    out.push(entry);
    cap = cap || 200;
    if (out.length > cap) out = out.slice(out.length - cap);
    return out;
  }
  function scribeFeedbackRead() {
    try { var raw = G.localStorage && G.localStorage.getItem(SCRIBE_FEEDBACK_KEY); return raw ? (JSON.parse(raw) || []) : []; } catch (e) { return []; }
  }
  function scribeFeedbackWrite(list) {
    try { if (G.localStorage) G.localStorage.setItem(SCRIBE_FEEDBACK_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function logScribeFeedback(field, action) {
    if (!scribeFeedbackOn()) return;
    var entry = { field: String(field || ""), action: action, lang: st.voiceLang || "auto", t: now() };
    scribeFeedbackWrite(_feedbackPush(scribeFeedbackRead(), entry, SCRIBE_FEEDBACK_CAP));
  }

  // ---- Item 18: recording consent, remembered PER VISIT (not per app, not permanently per patient) --
  // Store shape: { "<visitKey>": "granted" | "declined" }.
  // Capped like the feedback ring buffer (FIX 4): one key per visit was never evicted, and every
  // consent check parses the whole blob. Oldest-inserted keys are dropped first; re-deciding an
  // existing visit keeps its original position (an eviction heuristic, not an LRU - a doctor who has
  // seen 200 visits since is not coming back to that one, and the worst case is one extra prompt).
  var SCRIBE_CONSENT_KEY = "smd_scribe_consent_visits", SCRIBE_CONSENT_CAP = 200;
  function scribeConsentFlagOn() { try { if (G.localStorage && G.localStorage.getItem("smd_scribe_consent") === "off") return false; } catch (e) {} return true; }
  // PURE: consent state machine. `store` is a plain {visitKey: "granted"|"declined"} map; returns a
  // NEW store, never mutates the one it was given. Exposed for tests.
  function _consentReducer(store, visitKey, action, cap) {
    store = store || {};
    if (!visitKey || (action !== "grant" && action !== "decline")) return store;
    var next = {}, keys = [], k;
    for (k in store) if (store.hasOwnProperty(k)) { next[k] = store[k]; keys.push(k); }
    if (!next.hasOwnProperty(visitKey)) keys.push(visitKey);
    next[visitKey] = action === "grant" ? "granted" : "declined";
    cap = cap || SCRIBE_CONSENT_CAP;
    if (keys.length <= cap) return next;
    var out = {}, keep = keys.slice(keys.length - cap);          // newest `cap` keys, oldest dropped
    for (var i = 0; i < keep.length; i++) out[keep[i]] = next[keep[i]];
    return out;
  }
  // PURE: "granted" | "declined" | "unknown" (no decision recorded for this visit yet). Exposed for tests.
  function _consentStatus(store, visitKey) { return (store && visitKey && store[visitKey]) || "unknown"; }
  function consentStoreRead() { try { var raw = G.localStorage && G.localStorage.getItem(SCRIBE_CONSENT_KEY); return raw ? (JSON.parse(raw) || {}) : {}; } catch (e) { return {}; } }
  function consentStoreWrite(store) { try { if (G.localStorage) G.localStorage.setItem(SCRIBE_CONSENT_KEY, JSON.stringify(store)); } catch (e) {} }
  // Keyed by the visit, not the patient or the app: the same GHIS episode/visit never re-asks once
  // decided; a NEW visit for the same patient (or no visit id at all, e.g. a fresh unsaved profile)
  // always does.
  // A personal-clinic patient can have NO episode/visit/ticket id and no MR number at all. That used
  // to key to "", so setConsent stored nothing and the doctor was asked again on every single start.
  // Such a consult falls back to one random key per app session: it identifies nothing (no patient
  // id is invented, nothing identifying is written), it is stable for the session so the prompt comes
  // once, and it is gone on relaunch. The cap above evicts these like any other key.
  var _sessionConsentKey = "";
  function sessionConsentKey() {
    if (!_sessionConsentKey) _sessionConsentKey = "s:" + Math.random().toString(36).slice(2, 10) + now().toString(36);
    return _sessionConsentKey;
  }
  function visitConsentKey() { return String((st.episodeId || st.visitId || st.ticketId || (st.patient && st.patient.mrn) || "")) || sessionConsentKey(); }
  function consentStatus() { var k = visitConsentKey(); if (!k) return "unknown"; return _consentStatus(consentStoreRead(), k); }
  function setConsent(action) { var k = visitConsentKey(); if (!k) return; consentStoreWrite(_consentReducer(consentStoreRead(), k, action)); }
  // Gate for the FIRST recording of a visit: already granted -> start immediately, no re-ask. Anything
  // else (unknown OR a prior decline - so the doctor can change their mind) shows the exact wording
  // asked for, with a clear decline. Declining never touches any other EMR function - it just does not
  // call onGranted, so startVoice() never runs.
  function askScribeConsent(onGranted) {
    if (!scribeConsentFlagOn() || consentStatus() === "granted") { onGranted(); return; }
    var ok = confirmed("Record this consultation? The audio stays on this phone and is not uploaded.");
    setConsent(ok ? "grant" : "decline");
    if (ok) onGranted();
    else toast("Recording is off for this visit. Tap the mic again any time to turn it on.");
  }

  function openProfile(opts) {
    opts = opts || {};
    if (!flagOn()) return;                       // inert unless smd_opd_emr is on
    // Reopened the app straight into OPD with a stale GHIS session? Verify (and silently refresh)
    // BEFORE opening an empty EMR — if the doctor must sign in again, show Ward Sync up front
    // instead of failing mid-load. Local (personal clinic) source needs no GHIS session.
    if (!opts.noStore && (opts.source || "ghis") === "ghis" && G.GHIS && G.GHIS.ensureSession && !opts._sessionOk) {
      G.GHIS.ensureSession().then(function (ok) { if (ok) { opts._sessionOk = true; openProfile(opts); } });
      return;
    }
    var el = root(); el.classList.add("on");
    el.removeEventListener("click", onClick); el.addEventListener("click", onClick);
    el.removeEventListener("input", onInput); el.addEventListener("input", onInput);
    el.removeEventListener("toggle", onToggle, true); el.addEventListener("toggle", onToggle, true);
    st = freshState(); st.rx2Draft = null;
    // age/sex are carried ONLY when the caller actually has them (the scribe safety check reads them);
    // nothing infers them, so an absent age stays absent rather than becoming a guessed one.
    st.patient = { name: opts.name || "", mrn: opts.patientId || "", stewardId: opts.stewardId || opts.patientId || "", displayId: opts.displayId || "", age: opts.age != null ? opts.age : "", sex: opts.sex || opts.gender || "" };   // displayId = human hospital id (SMD-XXX-nnn) for no-MRN clinic patients; mrn stays the storage key
    st.phone = opts.phone || "";
    // Follow-up consult (Wave 3): a NEW encounter linked to the prior one via parentEncounterId,
    // so the new note references history instead of overwriting it.
    st.isFollowUp = !!opts.isFollowUp;
    st.parentEncounterId = opts.parentEncounterId || null;
    if (st.isFollowUp) st.patient.isFollowUp = true;   // the header names it a follow-up consult
    st.recordNo = opts.recordNo || "";
    st.episodeId = opts.episodeId || "";                      // GHIS visit/episode id — an Initial Assessment attaches to a visit
    st.visitId = opts.visitId || opts.episodeId || "";        // GHIS OPMR visit number — the Getopcard id for the history timeline
    st.ticketId = opts.ticketId || ""; st.sessionId = opts.sessionId || "";   // queue context -> mirror actions into the visit summary
    st.ticketVitals = opts.vitals || null; st.orgId = opts.orgId || "";   // MaikOS: triage vitals prefill the assessment; orgId scopes the unified catalog
    st.source = opts.source || "ghis";                       // "ghis" (hospital) | "local" (personal clinic) | "shared" (shared clinic), on-device | "wardsynq" (WardSynQ-native hospital)
    st.noStore = !!opts.noStore && !usesLocal(st.source);    // no hospital MRN + no local store: Ask MaiK decision-support only, nothing is saved
    _localStore = usesLocal(st.source) ? (opts.localStore || null) : null;   // "wardsynq" never gets a localStore - it writes to the WardSynQ record, not this device
    st.saveNote = opts.saveNote || "";                                      // said with every on-device save ("Not sent to the hospital EMR.")
    st.author = opts.author || "";                                          // who is documenting this consult (for the timeline footprint)
    if (_localStore && _localStore.startConsult) { try { _localStore.startConsult(st.patient.mrn); } catch (e) {} }   // each open = a new dated entry
    st.emrLabel = opts.emrLabel || (st.source === "shared" ? "Shared Clinic" : (st.source === "local" ? "My Clinic" : (st.source === "wardsynq" ? "WardSynQ" : (opts.source && opts.source !== "ghis" ? "EMR" : "GHIS"))));
    // local/shared save is always allowed (on-device, no server gate); "wardsynq" likewise - its Save
    // button must not depend on smd_opd_emr_write/QUEUE_EMR_WRITE, which gate GHIS write-back only and
    // are meaningless for a hospital with no GHIS relationship at all.
    st.writeOn = (usesLocal(st.source) || st.source === "wardsynq" || st.noStore) ? true : writeFlagOn();
    st.hospitalId = opts.hospitalId || opts.orgId || "";
    if (opts.oncoPlan) st.oncoPlan = opts.oncoPlan;            // test/Phase-4 seam: inject a treatment plan already in state
    if (opts.oncoCycle) st.oncoCycle = opts.oncoCycle;         // test/Phase-5 seam: inject a cycle already in state (nurse view)
    if (opts.oncoView) st.oncoView = opts.oncoView;            // test/Phase-5 seam: open directly on the nurse view
    if (opts.tab) st.tab = opts.tab;                          // open directly on a tab (e.g. "assess")
    if (st.noStore) { st.loading = false; st.tab = "assess"; st.assessLoaded = true; st.assessVals = {}; applyTicketVitals(st.ticketVitals); paint(); return; }   // blank form for Ask MaiK; skip GHIS/local load
    paint();
    loadProfile(opts);
    loadTimeline();                                           // visit timeline (queue-ticket encounters only)
    if (opts.tab === "assess") { loadAssessment(); maybeLoadOncoProtocols(); }   // Initial Assessment (+ offer active oncology protocols)
    // Real nurse/doctor session (GAP-1 fix): no injected oncoCycle object - fetch it for real over
    // GET /onco/cycle instead of leaving the Oncology tab permanently empty for anyone but a test.
    if (!opts.oncoCycle && opts.oncoCycleId) loadOncoCycle(opts.oncoCycleId);
  }
  var _localStore = null;   // personal-clinic backend (getConsult/saveConsult), set when source === "local"
  // ---- per-field dictation (fill ONLY the tapped column) ---------------------------------------
  var _fieldSession = null;
  function fmicNode(name) { var l = document.querySelectorAll("#smdOpdEmr .oe-fmic"); for (var i = 0; i < l.length; i++) { if (l[i].getAttribute("data-oe-act") === "fieldmic:" + name) return l[i]; } return null; }
  function setFmicUI(name, on) { var b = fmicNode(name); if (b) { b.classList.toggle("on", !!on); b.innerHTML = ms(on ? "stop" : "mic"); } }
  /* Dictation feedback. A red button was the ONLY sign anything was happening, and on iOS the Whisper
   * plugin is record-then-transcribe — there are no partials — so between tapping the mic and the text
   * landing the app looked frozen with nothing to confirm it had heard a word. This is a persistent
   * strip: what is happening, for how long, and how to stop. Fixed, so it stays visible wherever the
   * form is scrolled. */
  var _fmicTmr = null, _fmicT0 = 0, _fmicEngine = "";
  // Same plain sentences the Rx pad uses — a doctor cannot act on "mic-denied".
  var RX_VOICE_ERR_OE = {
    "mic-denied": "Microphone is blocked - allow mic access for StewardMD, then try again.",
    "no-voice-engine": "This device has no dictation engine available.",
    "stt-unavailable": "On-device dictation is not available on this build.",
    "stt-unavailable-ondevice": "This phone can't recognise speech without sending the audio off the device. Use Clinical dictation (on the phone), or type.",
    "clinical-unavailable": "Clinical dictation is not ready on this device.",
    "transcription-failed": "Could not transcribe that - try again.",
    "stt-fallback-exhausted": "Your dictation credits are used up. Top up, or use Clinical dictation on the phone.",
    "stt-fallback-signin": "Sign in and verify your mobile number to use cloud dictation.",
    "speech-error": "Dictation stopped - try again.",
  };
  // Human label for the field being dictated ("BP systolic"), so the strip says what it is filling.
  function fieldLabel(name) {
    try {
      var el = document.getElementById("oefld-" + name) || document.querySelector('#smdOpdEmr [data-k="' + name + '"]');
      var lab = el && el.closest ? el.closest(".oe-fld") : null;
      var l = lab && lab.querySelector ? lab.querySelector("label") : null;
      if (l && l.textContent) return l.textContent.replace(/\s*\*\s*$/, "").trim();
    } catch (e) {}
    return String(name || "this field").replace(/_/g, " ");
  }
  function fmicBar() {
    var el = document.getElementById("oeFmicBar");
    if (!el) {
      var host = document.getElementById("smdOpdEmr"); if (!host) return null;
      el = document.createElement("div"); el.id = "oeFmicBar"; el.className = "oe-fmicbar";
      el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
      host.appendChild(el);
    }
    return el;
  }
  function fmicSay(txt, kind) {
    var el = fmicBar(); if (!el) return;
    if (!txt) { el.classList.remove("on"); el.textContent = ""; return; }
    el.className = "oe-fmicbar on" + (kind ? " " + kind : "");
    el.textContent = txt;
  }
  function fmicElapsed() {
    if (!_fmicT0) return "";
    var s = Math.max(0, Math.round((now() - _fmicT0) / 1000));
    return " " + Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }
  function fmicListening(label) {
    _fmicT0 = now(); _fmicEngine = "";
    if (_fmicTmr) clearInterval(_fmicTmr);
    // The engine that really runs ("On-device" / "Device speech (cloud)"), as voice.js reports it, so the
    // doctor sees where the audio goes (Edge A1.2).
    var tick = function () { fmicSay("Listening" + fmicElapsed() + " - " + label + (_fmicEngine ? ", " + _fmicEngine : "") + ". Tap the mic again to stop.", "live"); };
    tick(); _fmicTmr = setInterval(tick, 1000);
  }
  function fmicDone(txt, kind) {
    if (_fmicTmr) { clearInterval(_fmicTmr); _fmicTmr = null; }
    _fmicT0 = 0;
    if (!txt) { fmicSay(""); return; }
    fmicSay(txt, kind);
    setTimeout(function () { var el = document.getElementById("oeFmicBar"); if (el && ((window.SMD_EMOJI_ICONS && SMD_EMOJI_ICONS.same) ? SMD_EMOJI_ICONS.same(el.textContent, txt) : el.textContent === txt)) fmicSay(""); }, 3200);
  }
  function stopFieldMic() {
    if (_fieldSession) { try { _fieldSession.stop(); } catch (x) {} _fieldSession = null; }
    if (st.fieldMic) { setFmicUI(st.fieldMic, false); st.fieldMic = null; }
  }
  function coerceFieldValue(name, transcript) {
    var t = (transcript || "").trim(); if (!t) return null;
    if (OPD_KIND[name] === "number") { var m = t.match(/-?\d+(\.\d+)?/); return m ? m[0] : null; }   // vitals etc: keep the first number the doctor said
    return t;
  }
  // Dictate into one field only. Uses the device's on-device STT (noCloud: audio never leaves the
  // phone) and degrades gracefully via voice.js. Never touches any other column - deterministic placement.
  function toggleFieldMic(name) {
    if (st.voiceOn || st.voiceProcessing) { toast("Stop MaiK Scribe first to dictate a single field."); return; }
    // Tapping the live mic = "I've finished speaking". On a record-then-transcribe engine the words
    // arrive AFTER this, so say "Transcribing…" rather than going blank and looking broken.
    if (st.fieldMic === name) { fmicDone("Transcribing what you said…", "busy"); stopFieldMic(); return; }
    stopFieldMic();                                        // only one field mic at a time
    if (!G.SMD_VOICE || !G.SMD_VOICE.listen) { toast("On-device voice not available on this build."); return; }
    st.fieldMic = name; setFmicUI(name, true);
    fmicListening(fieldLabel(name));
    var heard = false;
    function put(transcript, done) {
      var v = coerceFieldValue(name, transcript);
      if (v != null) { heard = true; st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {}; st.assessVals[name] = v; st.assessTouched[name] = true; putVoiceDom(name); }
      if (done) { fmicDone(v != null ? ("Filled " + fieldLabel(name) + ": " + String(v).slice(0, 40)) : "Nothing was heard - try again, closer to the mic.", v != null ? "ok" : "warn"); stopFieldMic(); }
    }
    _fieldSession = G.SMD_VOICE.listen({
      language: (st.voiceLang && st.voiceLang !== "auto") ? st.voiceLang : undefined,
      noCloud: true,
      // Partials only exist on streaming engines. When they do, echo them so the doctor can see it is
      // hearing them; when they don't (on-device Whisper), the timer above is the only honest signal.
      onPartial: function (t) { put(t, false); if (t) fmicSay("Heard: " + String(t).slice(0, 60), "live"); },
      onFinal: function (t) {
        var s = String(t || "");
        // GHIS + MaiK must be English — if the dictation is Telugu/Hindi, translate the final before filling.
        if (/[ऀ-ॿఀ-౿஀-௿ಀ-೿]/.test(s) && G.SMD_AI && G.SMD_AI.translate) {
          setVoiceStatus("Translating…");
          G.SMD_AI.translate(s).then(function (r) {
            put((r && r.text && !r.error) ? r.text : s, true); setVoiceStatus("");
            // Refused by the engine (Local mode, language not yet verified offline): the dictation is
            // kept as spoken and the doctor is told why, instead of a silent native-script field.
            if (r && (r.error === "LOCAL_CAPABILITY_REQUIRED" || r.error === "kb-only") && r.message) { try { toast(r.message); } catch (e) {} }
          })
            .catch(function () { put(s, true); setVoiceStatus(""); });
        } else { put(s, true); }
      },
      onError: function (code) { fmicDone(RX_VOICE_ERR_OE[code] || "Dictation stopped - try again.", "warn"); setVoiceStatus(""); stopFieldMic(); },
      onState: function (s, engine) {
        if (s === "transcribing") fmicSay("Transcribing what you said…", "busy");
        else if (s === "listening" && engine && _fmicT0) _fmicEngine = engine;   // shown on the next 1 s tick
      }
    });
    if (!_fieldSession) { st.fieldMic = null; setFmicUI(name, false); fmicDone("On-device voice could not start. Type the value instead.", "warn"); }   // listen returned null (engine present but couldn't start) - tell the doctor instead of silently flicking the mic off
  }

  // ---- finish the consult (shown after a GHIS save) --------------------------------------------
  // The queue (queue.js) owns the session, so we bridge with a DOM event it listens for.
  /* Authorise = the doctor signing the note off. It is deliberately explicit (a confirm), because it
   * ends the consult and advances the OPD queue to the next patient — the same thing the swipe did,
   * but discoverable, and named for what the doctor is actually doing.
   *
   * Scope, stated plainly: this signs off in StewardMD's queue. GHIS exposes no authorise/finalise
   * action on the Initial Assessment that I could find — the live form has no such field and the OPD
   * list carries no such row action — so this does NOT set an authorisation flag inside GHIS. The note
   * itself is already saved there. If GHIS does have one, point me at where you authorise today and
   * this button can call it too. */
  function authoriseConsult() {
    if (st.assessAuthorized) { toast("This assessment is already authorised."); return; }
    // WardSynQ-native hospital: there is no GHIS doc id (oeDocId()) to gate on - the WardSynQ save
    // itself (st.savedConsult) is what "there is something to sign" means here.
    if (st.source === "wardsynq") {
      if (!st.savedConsult) { toast("Save the assessment first, then authorise it."); return; }
      if (!confirmed("Authorise this assessment?\n\nIt is signed off in " + emrLabel() + ". The record is then LOCKED - you cannot edit or save it again.")) return;
      postWardsynqAssessment(null, "Authorised in " + emrLabel() + ".", true, function (v) {
        v.assessAuthorized = { by: v.author || "", on: "" };
        if (st === v) endConsult();   // never the consult of a patient opened since
      });
      return;
    }
    if (usesLocal(st.source)) {   // on this phone there is no hospital record to lock: saved means finished
      if (!st.savedConsult) { toast("Save the consult first."); return; }
      if (confirmed("Finish this consult and move the queue on?")) endConsult();
      return;
    }
    if (!oeDocId()) { toast("Save the assessment first, then authorise it."); return; }
    // Spelled out because it is irreversible: GHIS locks the record on sign-off.
    if (!confirmed("Authorise this assessment?\n\nIt is signed off in " + emrLabel() + " and moves into Clinical notes. The record is then LOCKED - you cannot edit or save it again.")) return;
    // GHIS's own Authorize button (signOff1 -> Home/signoffinitialAssessmentnew). The consult is only
    // finished once GHIS confirms the sign-off, so a failed authorise never silently advances the queue.
    var signedFor = st;
    postWrite("/assessment-authorize",
      { patientId: (st.patient && st.patient.mrn) || "", episodeId: st.episodeId || "", docId: oeDocId() },
      "Authorised in " + emrLabel() + ". It is now in Clinical notes.",
      { kind: "assessment", text: "Authorised (signed off)", signOff: true },
      function () {
        // Reflect the lock immediately: GHIS will no longer accept a write for this record.
        signedFor.assessAuthorized = { by: signedFor.author || "", on: "" };
        // The "Authorised by" line is a second timeline entry for the reader; it is NOT a second
        // sign-off, so it carries neither fields nor the signOff flag and the record ignores it.
        try { addToTimeline("assessment", "Authorised by " + (signedFor.author || "the doctor"), null, false, null, null, signedFor); } catch (e) {}
        if (st !== signedFor) return;   // another patient is open now: do not end THEIR consult
        endConsult();
      });
  }
  function endConsult() {
    try { document.dispatchEvent(new CustomEvent("smd:consult-end", { detail: { ticketId: st.ticketId || "" } })); } catch (e) {}
    close();
  }
  function consultToER() {
    if (!confirmed("Send this patient to Emergency (ER)?")) return;
    // The queue is told first and once: nothing about saving the note may hold up an emergency.
    if (!st.erSent) {
      st.erSent = true;
      try { document.dispatchEvent(new CustomEvent("smd:consult-emergency", { detail: { ticketId: st.ticketId || "" } })); } catch (e) {}
    }
    if (st.noStore || st.assessAuthorized || !assessReady()) { close(); return; }   // nowhere to save, locked, or nothing loaded to save
    st.assessVals = st.assessVals || {}; st.assessTouched = st.assessTouched || {};
    var cur = st.assessVals.refered_management_plan || "", said = "Referred to Emergency (ER).";
    if (!/emergency/i.test(cur)) { st.assessVals.refered_management_plan = (cur ? cur + " " : "") + "Refer to Emergency (ER)."; st.assessTouched.refered_management_plan = true; }
    var was = st, done = function () { if (st === was) close(); };   // a slow save must not shut the next patient's form
    // Same record the Save button writes to. Closes only once saved, so a failed save keeps the note on screen.
    if (usesLocal(st.source)) { saveLocalConsult(said, done); return; }
    if (st.source === "wardsynq") { postWardsynqAssessment(buildAssessPayload(st.assessVals), said, false, done); return; }
    postWrite("/assessment-save", { patientId: st.patient.mrn || "", episodeId: st.episodeId || "", docId: oeDocId(), fields: buildAssessPayload(st.assessVals) }, said, { kind: "assessment", text: "Referred to Emergency (ER)", vals: buildAssessPayload(st.assessVals) }, done);
  }
  // swipe-to-close: a deliberate drag (0.85 of the track) ends the consult; a short drag snaps back.
  function initCloseSwipe() {
    var track = document.getElementById("oeSwipe"), knob = document.getElementById("oeSwipeKnob");
    if (!track || !knob) return;
    var fill = track.querySelector(".oe-swipe-fill");
    var startX = 0, curX = 0, maxX = 0, dragging = false, DONE = 0.85;
    function px(e) { return e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX; }
    function move(e) { if (!dragging) return; curX = Math.max(0, Math.min(maxX, px(e) - startX)); knob.style.transform = "translateX(" + curX + "px)"; if (fill) fill.style.width = (curX + knob.offsetWidth + 4) + "px"; track.classList.toggle("armed", !!maxX && curX / maxX > DONE); if (e.cancelable) e.preventDefault(); }
    function up() { if (!dragging) return; dragging = false; document.removeEventListener("touchmove", move); document.removeEventListener("touchend", up); document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); if (maxX && curX / maxX > DONE) { endConsult(); } else { curX = 0; knob.style.transform = "translateX(0)"; if (fill) fill.style.width = ""; track.classList.remove("armed"); } }
    function down(e) { dragging = true; maxX = track.clientWidth - knob.offsetWidth - 8; startX = px(e) - curX; document.addEventListener("touchmove", move, { passive: false }); document.addEventListener("touchend", up); document.addEventListener("mousemove", move); document.addEventListener("mouseup", up); if (e.cancelable) e.preventDefault(); }
    knob.addEventListener("touchstart", down, { passive: false });
    knob.addEventListener("mousedown", down);
    // Keyboard / VoiceOver / Switch-Control path (the swipe alone excluded anyone who can't drag).
    track.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") { e.preventDefault(); endConsult(); } });
  }

  function close() { stopVoice(); stopFieldMic(); var el = document.getElementById("smdOpdEmr"); if (el) el.classList.remove("on"); try { document.documentElement.classList.remove("oe-kit-calc"); } catch (e) {} }

  // Thin delegate so tests/callers can reach the matrix builder off OPDEMR without reaching into
  // window.SMD_ONCOUI directly (onco-protocols.js owns the real, pure implementation).
  function _buildOncoMatrixDelegate(plan) { return (G.SMD_ONCOUI && G.SMD_ONCOUI._buildOncoMatrix) ? G.SMD_ONCOUI._buildOncoMatrix(plan) : ""; }
  // OncoTree handoff: when the navigator's "Continue in treatment workflow" fires, stage the dose
  // preview for the open patient. Registered once; guarded (no-op unless a patient profile is open).
  try { if (typeof document !== "undefined") document.addEventListener("smd-oncotree-select", function (e) { try { receiveOncoTreeProtocol(e && e.detail); } catch (err) {} }); } catch (e) {}

  // Small standalone accessor for the item-15 correction-feedback log, so a later analysis pass (or a
  // support/debug screen) can read or wipe it without reaching into OPDEMR internals.
  G.SMD_SCRIBE_FEEDBACK = { list: scribeFeedbackRead, clear: function () { scribeFeedbackWrite([]); } };

  G.OPDEMR = { openProfile: openProfile, close: close, kitHost: kitHost, _submitAssessment: submitAssessment, _authoriseConsult: authoriseConsult, _scribeRxOrder: scribeRxOrder, _pickDrug: pickDrug, _render: _render, _drugPickText: _drugPickText, _drugSuggest: scribeDrugSuggest, _assessPayload: buildAssessPayload, _voiceMerge: _voiceMerge, VOICE_MAP: VOICE_MAP, _applyRefine: _applyRefine, _groundOpts: groundOpts, _differentialFor: differentialFor, _toggleFieldMic: toggleFieldMic, _endConsult: endConsult, _consultToER: consultToER, _askMaik: askMaik, _assessFindingsText: assessFindingsText, _treatmentLines: treatmentLines, _buildMaikSuggestions: buildMaikSuggestions, _rankDifferential: rankDifferential, _clinicalRerank: clinicalRerank, _emrCorrections: emrCorrections, _askMaikPro: askMaikPro, _assessProText: assessProText, _alcoholCalc: alcoholCalc, _detectInvestigations: detectInvestigations, _expandQuery: expandQuery, _mergeNoteIntoHistory: mergeNoteIntoHistory, _buildOncoMatrix: _buildOncoMatrixDelegate, oncoTab: oncoTab, _wardsynqSafetyNote: wardsynqSafetyNote, _submitPrescribe: submitPrescribe, _calcBmiBsa: calcBmiBsa, _checkAllergyConflicts: checkAllergyConflicts, _detectTriageRedFlags: detectTriageRedFlags, _visitSummaryHtml: visitSummaryHtml, _rxSheetHtml: rxSheetHtml, _followUpSheetHtml: followUpSheetHtml, _liveRefineGate: _liveRefineGate, _refineStale: _refineStale, _shouldOfflineFallback: _shouldOfflineFallback, _scribeReviewOn: scribeReviewOn, _scribeBannerOn: scribeBannerOn, _scribeFeedbackOn: scribeFeedbackOn, _visitConsentKey: visitConsentKey, _askScribeConsent: askScribeConsent, _consentCap: SCRIBE_CONSENT_CAP, _doRefine: function (t, isFinal) { _finishPending = !!isFinal; return doRefine(t); }, _setField: setField, _state: function () { return st; }, _buildReviewRows: _buildReviewRows, _feedbackPush: _feedbackPush, _consentReducer: _consentReducer, _consentStatus: _consentStatus, _isUnreachableError: isUnreachableError, _scribeOfflineDraftOn: scribeOfflineDraftOn, _scribeClinicalOn: scribeClinicalOn, _drugFixText: _drugFixText, _drugFixRows: _drugFixRows, _mergeRxRows: _mergeRxRows, _icdCandidateRows: _icdCandidateRows, _safetyRows: _safetyRows, _speakerTurns: _speakerTurns, _specialtyPrompt: _specialtyPrompt, _requiredMissing: _requiredMissing, _specialtyKey: _specialtyKey, _scribeSafetyCtx: _scribeSafetyCtx, _scribeSendPrep: scribeSendPrep, _scribeDeltaOn: scribeDeltaOn, _deltaPlan: _deltaPlan, _enAccum: _enAccum, _draftAccum: _draftAccum, _snapOption: _snapOption, _voiceCoerce: voiceCoerce, _inferHistory: _inferHistory, _dedupeSkip: _dedupeSkip, _applyVoice: applyVoice, _startVoice: startVoice, _stopVoice: stopVoice, _setTranscript: setTranscript, _followUpLink: followUpLink, _rx2On: rx2On, _rx2Paper: rx2Paper, _rx2Lang: rx2Lang, _rx2PreviousVisit: rx2PreviousVisit, _rx2Draft: rx2Draft, _rx2DraftForPatient: rx2DraftForPatient, _rx2CheckLines: rx2CheckLines, _rx2Favs: rx2Favs, _rx2SaveFav: rx2SaveFav, _rx2TrExact: rx2TrExact, _rx2InstrFor: rx2InstrFor, _rx2TranslatedBlock: rx2TranslatedBlock, _rx2PanelHtml: rx2PanelHtml, _rx2SaveTicked: rx2SaveTicked, _rx2LoadRepeat: rx2LoadRepeat, _rx2InsertFav: rx2InsertFav, _rx2InsertTemplate: rx2InsertTemplate, _rx2MakeLine: rx2MakeLine, _rx2ParseDateTime: rx2ParseDateTime, _rx2SetLineText: rx2SetLineText, _rx2PickChoice: rx2PickChoice, _rx2LoadLangs: rx2LoadLangs, _rx2Effective: rx2Effective }
  if (typeof module !== "undefined" && module.exports) module.exports = { kitHost: kitHost, _render: _render, _assessPayload: buildAssessPayload, _voiceMerge: _voiceMerge, VOICE_MAP: VOICE_MAP, _applyRefine: _applyRefine, _groundOpts: groundOpts, _differentialFor: differentialFor, _assessFindingsText: assessFindingsText, _treatmentLines: treatmentLines, _buildMaikSuggestions: buildMaikSuggestions, _rankDifferential: rankDifferential, _clinicalRerank: clinicalRerank, _emrCorrections: emrCorrections, _askMaikPro: askMaikPro, _assessProText: assessProText, _alcoholCalc: alcoholCalc, _detectInvestigations: detectInvestigations, _expandQuery: expandQuery, _mergeNoteIntoHistory: mergeNoteIntoHistory, _buildOncoMatrix: _buildOncoMatrixDelegate, oncoTab: oncoTab, _wardsynqSafetyNote: wardsynqSafetyNote, _submitPrescribe: submitPrescribe, _calcBmiBsa: calcBmiBsa, _checkAllergyConflicts: checkAllergyConflicts, _detectTriageRedFlags: detectTriageRedFlags, _visitSummaryHtml: visitSummaryHtml, _rxSheetHtml: rxSheetHtml, _followUpSheetHtml: followUpSheetHtml, _liveRefineGate: _liveRefineGate, _refineStale: _refineStale, _shouldOfflineFallback: _shouldOfflineFallback, _scribeReviewOn: scribeReviewOn, _scribeBannerOn: scribeBannerOn, _scribeFeedbackOn: scribeFeedbackOn, _visitConsentKey: visitConsentKey, _askScribeConsent: askScribeConsent, _consentCap: SCRIBE_CONSENT_CAP, _doRefine: function (t, isFinal) { _finishPending = !!isFinal; return doRefine(t); }, _setField: setField, _state: function () { return st; }, _buildReviewRows: _buildReviewRows, _feedbackPush: _feedbackPush, _consentReducer: _consentReducer, _consentStatus: _consentStatus, _isUnreachableError: isUnreachableError, _scribeOfflineDraftOn: scribeOfflineDraftOn, _scribeClinicalOn: scribeClinicalOn, _drugFixText: _drugFixText, _drugFixRows: _drugFixRows, _mergeRxRows: _mergeRxRows, _icdCandidateRows: _icdCandidateRows, _safetyRows: _safetyRows, _speakerTurns: _speakerTurns, _specialtyPrompt: _specialtyPrompt, _requiredMissing: _requiredMissing, _specialtyKey: _specialtyKey, _scribeSafetyCtx: _scribeSafetyCtx, _scribeSendPrep: scribeSendPrep, _scribeDeltaOn: scribeDeltaOn, _deltaPlan: _deltaPlan, _enAccum: _enAccum, _draftAccum: _draftAccum, _snapOption: _snapOption, _inferHistory: _inferHistory, _voiceCoerce: voiceCoerce, _dedupeSkip: _dedupeSkip, _applyVoice: applyVoice, _startVoice: startVoice, _stopVoice: stopVoice, _setTranscript: setTranscript, _followUpLink: followUpLink, _rx2On: rx2On, _rx2Paper: rx2Paper, _rx2Lang: rx2Lang, _rx2PreviousVisit: rx2PreviousVisit, _rx2Draft: rx2Draft, _rx2DraftForPatient: rx2DraftForPatient, _rx2CheckLines: rx2CheckLines, _rx2Favs: rx2Favs, _rx2SaveFav: rx2SaveFav, _rx2TrExact: rx2TrExact, _rx2InstrFor: rx2InstrFor, _rx2TranslatedBlock: rx2TranslatedBlock, _rx2PanelHtml: rx2PanelHtml, _rx2SaveTicked: rx2SaveTicked, _rx2LoadRepeat: rx2LoadRepeat, _rx2InsertFav: rx2InsertFav, _rx2InsertTemplate: rx2InsertTemplate, _rx2MakeLine: rx2MakeLine }
})();
