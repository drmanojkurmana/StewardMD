/* cme-model.js - Pure CME/CPD tracker domain logic.
 * ES5 IIFE, dual-exported (window.SMD_CME_MODEL + module.exports) so Node unit
 * tests and the mobile app execute the exact same cycle, deadline, validation,
 * import/export, and summary calculations.
 */
(function () {
  "use strict";

  var DEFAULT_CATEGORIES = [
    "Conference / Workshop",
    "Scientific Meeting / Seminar",
    "Online / Journal CME",
    "Teaching / Academic",
    "Research / Publication",
    "Clinical Bulletin / Module",
    "Other"
  ];

  var DEFAULT_COUNCIL = {
    id: "nmc",
    name: "National Medical Commission (NMC baseline)",
    shortName: "NMC",
    state: "National",
    hoursRequired: 30,
    cycleYears: 5,
    unit: "credit hours",
    notes: "Baseline national benchmark of 30 CME credit hours every 5 years; state council rules govern renewal.",
    sourceUrl: "https://www.nmc.org.in/",
    review: "ai_drafted"
  };

  var EXPORT_FORMAT = "stewardmd-cme-v1";
  var EXPORT_VERSION = 1;
  var DUE_SOON_DAYS = 90;

  function str(v) { return String(v == null ? "" : v); }
  function trim(v) { return str(v).replace(/^\s+|\s+$/g, ""); }
  function escHtml(s) {
    return str(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function httpsOnly(u) {
    var s = trim(u);
    return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : "";
  }
  function roundHours(n) {
    var v = Number(n);
    if (!isFinite(v)) return 0;
    return Math.round(v * 100) / 100;
  }

  /* ── Date helpers (strict YYYY-MM-DD, UTC calendar math) ─────────────────── */

  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function pad4(n) {
    var s = String(n);
    while (s.length < 4) s = "0" + s;
    return s;
  }

  function parseIsoDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trim(s));
    if (!m) return null;
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }

  function formatIsoParts(y, m, d) {
    return pad4(y) + "-" + pad2(m) + "-" + pad2(d);
  }

  function todayIso(now) {
    var d = now instanceof Date ? now : (now != null ? new Date(now) : new Date());
    if (isNaN(d.getTime())) d = new Date();
    return formatIsoParts(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  function utcMs(iso) {
    var p = parseIsoDate(iso);
    if (!p) return NaN;
    return Date.UTC(p.y, p.m - 1, p.d);
  }

  function addDaysIso(iso, days) {
    var p = parseIsoDate(iso);
    if (!p) return null;
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d + (parseInt(days, 10) || 0)));
    return formatIsoParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  function daysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  function addYearsIso(iso, years) {
    var p = parseIsoDate(iso);
    if (!p) return null;
    var ny = p.y + (parseInt(years, 10) || 0);
    var maxD = daysInMonth(ny, p.m);
    var nd = p.d > maxD ? maxD : p.d;
    return formatIsoParts(ny, p.m, nd);
  }

  function diffDaysIso(fromIso, toIso) {
    var a = utcMs(fromIso);
    var b = utcMs(toIso);
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((b - a) / 86400000);
  }

  /* ── Councils & Review state ────────────────────────────────────────────── */

  function isUnreviewed(council) {
    if (!council || typeof council !== "object") return true;
    return council.review !== "approved";
  }

  function findCouncil(councilsData, idOrName) {
    var list = (councilsData && councilsData.councils) || (Array.isArray(councilsData) ? councilsData : []);
    var q = trim(idOrName).toLowerCase();
    if (!q) return null;
    var i, c;
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (!c) continue;
      if (trim(c.id).toLowerCase() === q) return c;
    }
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (!c) continue;
      if (trim(c.shortName).toLowerCase() === q ||
          trim(c.name).toLowerCase() === q ||
          trim(c.state).toLowerCase() === q) {
        return c;
      }
    }
    return null;
  }

  function resolveCouncil(councilsData, idOrName) {
    return findCouncil(councilsData, idOrName) || DEFAULT_COUNCIL;
  }

  /* ── Cycle & Deadline maths ─────────────────────────────────────────────── */

  function computeCycle(opts) {
    opts = opts || {};
    var cycleYears = parseInt(opts.cycleYears, 10);
    if (!cycleYears || cycleYears < 1 || cycleYears > 20) cycleYears = 5;
    var today = parseIsoDate(opts.today) ? trim(opts.today) : todayIso();
    var renewal = parseIsoDate(opts.renewalDate) ? trim(opts.renewalDate) : "";
    var start = parseIsoDate(opts.cycleStartDate) ? trim(opts.cycleStartDate) : "";

    var startDate = null;
    var endDate = null;
    var hasDeadline = false;

    if (renewal) {
      endDate = renewal;
      startDate = addDaysIso(addYearsIso(endDate, -cycleYears), 1);
      hasDeadline = true;
    } else if (start) {
      startDate = start;
      endDate = addDaysIso(addYearsIso(startDate, cycleYears), -1);
      hasDeadline = true;
    } else {
      endDate = today;
      startDate = addDaysIso(addYearsIso(today, -cycleYears), 1);
      hasDeadline = false;
    }

    var daysRemaining = hasDeadline ? diffDaysIso(today, endDate) : null;
    var isOverdue = hasDeadline && daysRemaining < 0;
    var isDueSoon = hasDeadline && !isOverdue && daysRemaining <= DUE_SOON_DAYS;
    var statusLabel = "Renewal date not set";
    if (hasDeadline) {
      if (isOverdue) {
        var od = Math.abs(daysRemaining);
        statusLabel = "Renewal overdue by " + od + (od === 1 ? " day" : " days");
      } else if (daysRemaining === 0) {
        statusLabel = "Renewal due today";
      } else {
        statusLabel = daysRemaining + (daysRemaining === 1 ? " day" : " days") + " until renewal";
      }
    }

    return {
      cycleYears: cycleYears,
      today: today,
      startDate: startDate,
      endDate: endDate,
      hasDeadline: hasDeadline,
      daysRemaining: daysRemaining,
      isOverdue: isOverdue,
      isDueSoon: isDueSoon,
      statusLabel: statusLabel
    };
  }

  function shiftCycleWindow(startDate, endDate, cycleYears, offset) {
    var k = offset * cycleYears;
    return {
      startDate: addYearsIso(startDate, k),
      endDate: addYearsIso(endDate, k)
    };
  }

  /* ── Entries, Validation, Totals ────────────────────────────────────────── */

  function normalizeAttachmentMeta(att) {
    if (!att || typeof att !== "object" || !att.id) return null;
    var mime = trim(att.mime).toLowerCase();
    var kind = att.kind === "pdf" || mime === "application/pdf" ? "pdf" : "image";
    return {
      id: trim(att.id).slice(0, 80),
      name: trim(att.name || (kind === "pdf" ? "certificate.pdf" : "certificate.jpg")).slice(0, 140),
      mime: mime || (kind === "pdf" ? "application/pdf" : "image/jpeg"),
      size: Math.max(0, parseInt(att.size, 10) || 0),
      kind: kind
    };
  }

  function normalizeSourceRef(ref) {
    if (!ref || typeof ref !== "object" || !ref.type) return null;
    return {
      type: trim(ref.type).slice(0, 40),
      id: trim(ref.id).slice(0, 120),
      label: trim(ref.label).slice(0, 160)
    };
  }

  function normalizeEntry(raw, opts) {
    opts = opts || {};
    raw = raw || {};
    var now = typeof opts.now === "number" ? opts.now : Date.now();
    var id = trim(raw.id) || ("cme_" + now + "_" + Math.floor(Math.random() * 100000));
    var hours = roundHours(raw.hours);
    return {
      id: id.slice(0, 80),
      title: trim(raw.title).slice(0, 200),
      organiser: trim(raw.organiser).slice(0, 200),
      date: trim(raw.date).slice(0, 10),
      hours: hours,
      category: trim(raw.category).slice(0, 80),
      accreditingCouncil: trim(raw.accreditingCouncil).slice(0, 140),
      notes: trim(raw.notes).slice(0, 500),
      attachment: normalizeAttachmentMeta(raw.attachment),
      sourceRef: normalizeSourceRef(raw.sourceRef),
      createdAt: Number(raw.createdAt) || now,
      updatedAt: Number(raw.updatedAt) || now
    };
  }

  function validateEntry(raw) {
    var e = raw && typeof raw === "object" ? raw : {};
    var fieldErrors = {};
    var errors = [];
    if (!trim(e.title)) {
      fieldErrors.title = "Enter a title for the CME activity.";
      errors.push(fieldErrors.title);
    }
    if (!trim(e.organiser)) {
      fieldErrors.organiser = "Enter the organiser or institution.";
      errors.push(fieldErrors.organiser);
    }
    if (!parseIsoDate(e.date)) {
      fieldErrors.date = "Enter a valid date (YYYY-MM-DD).";
      errors.push(fieldErrors.date);
    }
    var hrs = Number(e.hours);
    if (!isFinite(hrs) || hrs <= 0 || hrs > 500) {
      fieldErrors.hours = "Enter credit hours greater than 0 (up to 500).";
      errors.push(fieldErrors.hours);
    }
    if (!trim(e.category)) {
      fieldErrors.category = "Choose a category.";
      errors.push(fieldErrors.category);
    }
    if (!trim(e.accreditingCouncil)) {
      fieldErrors.accreditingCouncil = "Enter the accrediting council.";
      errors.push(fieldErrors.accreditingCouncil);
    }
    return {
      ok: errors.length === 0,
      errors: errors,
      fieldErrors: fieldErrors
    };
  }

  function entriesInRange(entries, startDate, endDate) {
    var out = [];
    var list = entries || [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || !parseIsoDate(e.date)) continue;
      if (startDate && e.date < startDate) continue;
      if (endDate && e.date > endDate) continue;
      out.push(e);
    }
    out.sort(function (a, b) {
      if (a.date !== b.date) return a.date > b.date ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return out;
  }

  function summarizeCycle(entries, council, cycleOpts) {
    var c = council && typeof council === "object" ? council : DEFAULT_COUNCIL;
    var reqHours = Number(c.hoursRequired);
    if (!isFinite(reqHours) || reqHours <= 0) reqHours = 30;
    var cycle = computeCycle({
      cycleYears: c.cycleYears || (cycleOpts && cycleOpts.cycleYears) || 5,
      renewalDate: cycleOpts && cycleOpts.renewalDate,
      cycleStartDate: cycleOpts && cycleOpts.cycleStartDate,
      today: cycleOpts && cycleOpts.today
    });
    var matched = entriesInRange(entries, cycle.startDate, cycle.endDate);
    var total = 0;
    var byCategory = {};
    for (var i = 0; i < matched.length; i++) {
      var h = roundHours(matched[i].hours);
      if (h <= 0) continue;
      total = roundHours(total + h);
      var cat = trim(matched[i].category) || "Other";
      byCategory[cat] = roundHours((byCategory[cat] || 0) + h);
    }
    var remaining = roundHours(Math.max(0, reqHours - total));
    var pct = reqHours > 0 ? Math.min(100, Math.round((total / reqHours) * 100)) : 0;
    return {
      council: c,
      unreviewed: isUnreviewed(c),
      cycle: cycle,
      entries: matched,
      entryCount: matched.length,
      totalHours: total,
      requiredHours: reqHours,
      remainingHours: remaining,
      pct: pct,
      met: total >= reqHours,
      unit: c.unit || "credit hours",
      byCategory: byCategory
    };
  }

  /* Group all entries into cycle buckets (active cycle + prior cycles that contain entries). */
  function summarizeByCycle(entries, council, cycleOpts) {
    var active = summarizeCycle(entries, council, cycleOpts);
    var cy = active.cycle;
    var list = (entries || []).filter(function (e) { return e && parseIsoDate(e.date); });
    var reqHours = active.requiredHours;
    var buckets = {};
    var keys = [];

    function addBucket(idx, win) {
      var k = String(idx);
      if (!buckets[k]) {
        buckets[k] = {
          offset: idx,
          label: idx === 0 ? "Current cycle" : (idx === -1 ? "Previous cycle" : "Cycle (" + win.startDate.slice(0, 4) + " to " + win.endDate.slice(0, 4) + ")"),
          startDate: win.startDate,
          endDate: win.endDate,
          entries: [],
          totalHours: 0,
          requiredHours: reqHours,
          remainingHours: reqHours,
          pct: 0,
          met: false
        };
        keys.push(k);
      }
      return buckets[k];
    }

    addBucket(0, { startDate: cy.startDate, endDate: cy.endDate });

    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var placed = false;
      // Search offsets -10..+2 relative to active cycle
      for (var off = 2; off >= -10; off--) {
        var win = shiftCycleWindow(cy.startDate, cy.endDate, cy.cycleYears, off);
        if (win.startDate && win.endDate && e.date >= win.startDate && e.date <= win.endDate) {
          var b = addBucket(off, win);
          b.entries.push(e);
          b.totalHours = roundHours(b.totalHours + roundHours(e.hours));
          placed = true;
          break;
        }
      }
      if (!placed) {
        if (!buckets.older) {
          buckets.older = {
            offset: -99,
            label: "Earlier entries",
            startDate: null,
            endDate: null,
            entries: [],
            totalHours: 0,
            requiredHours: reqHours,
            remainingHours: reqHours,
            pct: 0,
            met: false
          };
          keys.push("older");
        }
        buckets.older.entries.push(e);
        buckets.older.totalHours = roundHours(buckets.older.totalHours + roundHours(e.hours));
      }
    }

    var out = [];
    for (var j = 0; j < keys.length; j++) {
      var bk = buckets[keys[j]];
      bk.entries.sort(function (a, b) { return a.date > b.date ? -1 : (a.date < b.date ? 1 : 0); });
      bk.remainingHours = roundHours(Math.max(0, reqHours - bk.totalHours));
      bk.pct = reqHours > 0 ? Math.min(100, Math.round((bk.totalHours / reqHours) * 100)) : 0;
      bk.met = bk.totalHours >= reqHours;
      bk.entryCount = bk.entries.length;
      out.push(bk);
    }
    out.sort(function (a, b) { return b.offset - a.offset; });
    return { active: active, cycles: out };
  }

  /* ── Import / Export Round Trip ─────────────────────────────────────────── */

  function buildExportPayload(state, opts) {
    opts = opts || {};
    state = state || {};
    var now = typeof opts.now === "number" ? opts.now : Date.now();
    var prof = state.profile || {};
    var entries = (state.entries || []).map(function (e) { return normalizeEntry(e, { now: now }); });
    var atts = {};
    if (state.attachments && typeof state.attachments === "object") {
      for (var k in state.attachments) {
        if (Object.prototype.hasOwnProperty.call(state.attachments, k) && state.attachments[k]) {
          atts[k] = state.attachments[k];
        }
      }
    }
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: now,
      profile: {
        stateCouncilId: trim(prof.stateCouncilId || ""),
        renewalDate: parseIsoDate(prof.renewalDate) ? trim(prof.renewalDate) : "",
        cycleStartDate: parseIsoDate(prof.cycleStartDate) ? trim(prof.cycleStartDate) : ""
      },
      entries: entries,
      attachments: atts
    };
  }

  function parseImportPayload(rawOrObj) {
    var doc = rawOrObj;
    if (typeof rawOrObj === "string") {
      try { doc = JSON.parse(rawOrObj); }
      catch (e) { return { ok: false, error: "invalid_json" }; }
    }
    if (!doc || typeof doc !== "object") return { ok: false, error: "invalid_payload" };
    if (doc.format !== EXPORT_FORMAT) return { ok: false, error: "unsupported_format" };
    if (Number(doc.version) !== EXPORT_VERSION) return { ok: false, error: "unsupported_version" };
    if (!Array.isArray(doc.entries)) return { ok: false, error: "missing_entries" };

    var entries = [];
    var skipped = 0;
    for (var i = 0; i < doc.entries.length; i++) {
      var n = normalizeEntry(doc.entries[i]);
      var v = validateEntry(n);
      if (v.ok) entries.push(n);
      else skipped++;
    }

    var p = doc.profile && typeof doc.profile === "object" ? doc.profile : {};
    var profile = {
      stateCouncilId: trim(p.stateCouncilId || ""),
      renewalDate: parseIsoDate(p.renewalDate) ? trim(p.renewalDate) : "",
      cycleStartDate: parseIsoDate(p.cycleStartDate) ? trim(p.cycleStartDate) : ""
    };

    var atts = {};
    if (doc.attachments && typeof doc.attachments === "object") {
      for (var k in doc.attachments) {
        if (Object.prototype.hasOwnProperty.call(doc.attachments, k) && doc.attachments[k]) {
          atts[k] = doc.attachments[k];
        }
      }
    }

    return {
      ok: true,
      error: "",
      exportedAt: Number(doc.exportedAt) || 0,
      profile: profile,
      entries: entries,
      attachments: atts,
      skippedCount: skipped
    };
  }

  function mergeImport(currentState, parsedImport, mode) {
    currentState = currentState || {};
    var replace = mode === "replace";
    var curEntries = replace ? [] : (currentState.entries || []).slice();
    var byId = {};
    var i, item;
    for (i = 0; i < curEntries.length; i++) {
      item = curEntries[i];
      if (item && item.id) byId[item.id] = item;
    }

    var added = 0, updated = 0, kept = curEntries.length;
    var incoming = (parsedImport && parsedImport.entries) || [];
    for (i = 0; i < incoming.length; i++) {
      item = normalizeEntry(incoming[i]);
      var ex = byId[item.id];
      if (!ex) {
        byId[item.id] = item;
        added++;
      } else if ((item.updatedAt || 0) > (ex.updatedAt || 0)) {
        byId[item.id] = item;
        updated++;
      }
    }

    var merged = [];
    for (var id in byId) {
      if (Object.prototype.hasOwnProperty.call(byId, id)) merged.push(byId[id]);
    }
    merged.sort(function (a, b) {
      if (a.date !== b.date) return a.date > b.date ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    var curProf = currentState.profile || {};
    var impProf = (parsedImport && parsedImport.profile) || {};
    var nextProfile = replace ? {
      stateCouncilId: impProf.stateCouncilId || "",
      renewalDate: impProf.renewalDate || "",
      cycleStartDate: impProf.cycleStartDate || ""
    } : {
      stateCouncilId: curProf.stateCouncilId || impProf.stateCouncilId || "",
      renewalDate: curProf.renewalDate || impProf.renewalDate || "",
      cycleStartDate: curProf.cycleStartDate || impProf.cycleStartDate || ""
    };

    return {
      profile: nextProfile,
      entries: merged,
      attachments: (parsedImport && parsedImport.attachments) || {},
      stats: { added: added, updated: updated, kept: kept, total: merged.length }
    };
  }

  /* ── Summary PDF HTML builder (uses existing SMD_NATIVE / SMD_PDF path) ── */

  function buildSummaryHtml(opts) {
    opts = opts || {};
    var summary = opts.summary || summarizeCycle(opts.entries || [], opts.council, opts.cycleOpts);
    var docInfo = opts.doctor || {};
    var c = summary.council || DEFAULT_COUNCIL;
    var cy = summary.cycle;
    var src = httpsOnly(c.sourceUrl);
    var generatedOn = todayIso(opts.now);

    var catRows = "";
    var cats = Object.keys(summary.byCategory || {});
    for (var i = 0; i < cats.length; i++) {
      catRows += "<tr><td>" + escHtml(cats[i]) + "</td><td class=\"num\">" + escHtml(String(summary.byCategory[cats[i]])) + "</td></tr>";
    }
    if (!catRows) {
      catRows = "<tr><td colspan=\"2\" class=\"mut\">No entries logged in this cycle.</td></tr>";
    }

    var entryRows = "";
    for (var j = 0; j < summary.entries.length; j++) {
      var e = summary.entries[j];
      var certText = e.attachment ? escHtml(e.attachment.kind === "pdf" ? "PDF attached" : "Photo attached") : "None";
      entryRows += "<tr>" +
        "<td>" + escHtml(e.date) + "</td>" +
        "<td><strong>" + escHtml(e.title) + "</strong><br><span class=\"sub\">" + escHtml(e.organiser) + "</span></td>" +
        "<td>" + escHtml(e.category) + "</td>" +
        "<td>" + escHtml(e.accreditingCouncil) + "</td>" +
        "<td class=\"num\">" + escHtml(String(e.hours)) + "</td>" +
        "<td>" + certText + "</td>" +
        "</tr>";
    }
    if (!entryRows) {
      entryRows = "<tr><td colspan=\"6\" class=\"mut\">No CME/CPD entries recorded for this cycle window.</td></tr>";
    }

    var doctorLine = "";
    if (trim(docInfo.name)) doctorLine += "<div><strong>Clinician:</strong> " + escHtml(docInfo.name) + "</div>";
    if (trim(docInfo.regNo)) doctorLine += "<div><strong>Registration no.:</strong> " + escHtml(docInfo.regNo) + "</div>";

    var reviewNote = summary.unreviewed
      ? "<div class=\"note\">Requirement to be confirmed: this council entry is marked ai_drafted and has not yet been confirmed by a clinician." +
        (src ? " Reference: <a href=\"" + escHtml(src) + "\">" + escHtml(src) + "</a>." : "") + "</div>"
      : (src ? "<div class=\"meta\">Council reference: <a href=\"" + escHtml(src) + "\">" + escHtml(src) + "</a></div>" : "");

    return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
      "<title>CME/CPD Summary Report</title>" +
      "<style>" +
      "@page{margin:16mm;}" +
      "body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;font-size:12px;line-height:1.45;margin:0;}" +
      "h1{font-size:18px;margin:0 0 4px;color:#071318;}" +
      "h2{font-size:13px;margin:18px 0 8px;color:#0d1d23;border-bottom:1px solid #cbd5e1;padding-bottom:4px;}" +
      ".meta{font-size:11px;color:#475569;margin-bottom:10px;}" +
      ".box{border:1px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin:10px 0;background:#f8fafc;}" +
      ".grid{display:flex;gap:16px;flex-wrap:wrap;}" +
      ".stat{min-width:120px;}" +
      ".stat-v{font-size:18px;font-weight:700;color:#0f766e;}" +
      ".stat-k{font-size:10.5px;color:#475569;}" +
      ".note{border:1px solid #d97706;background:#fffbeb;color:#78350f;border-radius:6px;padding:8px 10px;margin:10px 0;font-size:11px;}" +
      "table{width:100%;border-collapse:collapse;margin-top:6px;}" +
      "th,td{border:1px solid #cbd5e1;padding:6px 7px;text-align:left;vertical-align:top;}" +
      "th{background:#f1f5f9;font-weight:600;font-size:11px;}" +
      ".num{text-align:right;font-variant-numeric:tabular-nums;}" +
      ".sub{font-size:10.5px;color:#475569;}" +
      ".mut{color:#64748b;text-align:center;padding:12px;}" +
      ".foot{margin-top:18px;font-size:10px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px;}" +
      "</style></head><body>" +
      "<h1>CME / CPD Credit Summary</h1>" +
      "<div class=\"meta\">Generated on " + escHtml(generatedOn) + " via StewardMD</div>" +
      (doctorLine ? "<div class=\"box\">" + doctorLine + "<div><strong>State Medical Council:</strong> " + escHtml(c.name) + "</div></div>" :
        "<div class=\"box\"><div><strong>State Medical Council:</strong> " + escHtml(c.name) + "</div></div>") +
      reviewNote +
      "<div class=\"box grid\">" +
        "<div class=\"stat\"><div class=\"stat-v\">" + escHtml(String(summary.totalHours)) + " / " + escHtml(String(summary.requiredHours)) + "</div><div class=\"stat-k\">" + escHtml(summary.unit) + " logged</div></div>" +
        "<div class=\"stat\"><div class=\"stat-v\">" + escHtml(String(summary.pct)) + "%</div><div class=\"stat-k\">Cycle progress</div></div>" +
        "<div class=\"stat\"><div class=\"stat-v\">" + escHtml(String(summary.remainingHours)) + "</div><div class=\"stat-k\">Remaining</div></div>" +
        "<div class=\"stat\"><div class=\"stat-v\">" + escHtml(cy.hasDeadline ? cy.endDate : "Not set") + "</div><div class=\"stat-k\">" + escHtml(cy.statusLabel) + "</div></div>" +
      "</div>" +
      "<div class=\"meta\">Cycle window: " + escHtml(cy.startDate) + " to " + escHtml(cy.endDate) + " (" + escHtml(String(cy.cycleYears)) + " years)</div>" +
      "<h2>Hours by category</h2>" +
      "<table><thead><tr><th>Category</th><th class=\"num\">Hours / Points</th></tr></thead><tbody>" + catRows + "</tbody></table>" +
      "<h2>Logged activities (" + escHtml(String(summary.entryCount)) + ")</h2>" +
      "<table><thead><tr><th>Date</th><th>Activity &amp; organiser</th><th>Category</th><th>Accrediting council</th><th class=\"num\">Credits</th><th>Certificate</th></tr></thead><tbody>" + entryRows + "</tbody></table>" +
      "<div class=\"foot\">Self-logged clinician record stored on device. Attach official certificates separately when submitting to your State Medical Council.</div>" +
      "</body></html>";
  }

  var API = {
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    DEFAULT_COUNCIL: DEFAULT_COUNCIL,
    EXPORT_FORMAT: EXPORT_FORMAT,
    EXPORT_VERSION: EXPORT_VERSION,
    DUE_SOON_DAYS: DUE_SOON_DAYS,
    parseIsoDate: parseIsoDate,
    todayIso: todayIso,
    addDaysIso: addDaysIso,
    addYearsIso: addYearsIso,
    diffDaysIso: diffDaysIso,
    isUnreviewed: isUnreviewed,
    findCouncil: findCouncil,
    resolveCouncil: resolveCouncil,
    computeCycle: computeCycle,
    normalizeEntry: normalizeEntry,
    validateEntry: validateEntry,
    entriesInRange: entriesInRange,
    summarizeCycle: summarizeCycle,
    summarizeByCycle: summarizeByCycle,
    buildExportPayload: buildExportPayload,
    parseImportPayload: parseImportPayload,
    mergeImport: mergeImport,
    buildSummaryHtml: buildSummaryHtml,
    _escHtml: escHtml,
    _roundHours: roundHours
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_CME_MODEL = API;
})();
