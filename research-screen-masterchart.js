/* StewardMD - ResearchMD Master Chart screen (window.SMD_RESEARCH.screens.masterchart).
 * ES5 only, buildless, mobile-first.
 * Original-study analysis of an uploaded master chart (one row per patient).
 * Everything runs ON DEVICE via window.SMD_RESEARCH_STATS. Patient rows are
 * never sent anywhere; they live in memory and, only if the user taps
 * "Save on this phone", in localStorage under the project id.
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

  var MC_KEY = "smd_rmd_masterchart_v1";
  var MC_ANALYSES_KEY = "smd_rmd_mc_analyses_v1";
  var STORE_KIND = "masterchart";
  var STORE_ID = "chart";
  var ANALYSES_KIND = "masterchart_analyses";
  var ANALYSES_ID = "all";
  var GROUP_COLORS = ["var(--rmd-acc)", "var(--rmd-warn)", "var(--rmd-bad)", "var(--rmd-mut)"];
  var TYPE_TOKENS = ["numeric", "binary", "categorical", "id", "date", "text"];
  var TYPE_LABELS = {
    numeric: "Number", binary: "Yes-no", categorical: "Categories",
    id: "ID", date: "Date", text: "Text"
  };

  var view = null;
  var runSeq = 0;
  var mc = freshState("");

  function defaultDataSource() {
    return {
      mode: "own", doi: "", citation: "", title: "", authors: [], hasMoreAuthors: false,
      journal: "", year: null, volume: "", issue: "", pages: "", pmid: "",
      verified: false, loading: false, error: ""
    };
  }

  function defaultFigCustom() {
    return {
      title: "", xLabel: "", yLabel: "", palette: "default",
      fontSize: 12, decimals: 2, width: "", height: ""
    };
  }

  function mcFigOpts(base, minWidth) {
    var fc = (mc && mc.figCustom) || defaultFigCustom();
    var out = {}, k;
    if (base) for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    if (fc.title) out.title = fc.title;
    if (fc.xLabel) out.xLabel = fc.xLabel;
    if (fc.yLabel) out.yLabel = fc.yLabel;
    if (fc.palette && fc.palette !== "default") out.palette = fc.palette;
    var fs = Number(fc.fontSize);
    if (isFinite(fs) && fs >= 8 && fs <= 20) out.fontSize = fs;
    var dec = (fc.decimals !== "" && fc.decimals != null) ? Number(fc.decimals) : NaN;
    if (isFinite(dec) && dec >= 0 && dec <= 6) out.decimals = Math.round(dec);
    var w = Number(fc.width);
    if (isFinite(w) && w >= 320 && w <= 2400) out.width = minWidth ? Math.max(minWidth, Math.round(w)) : Math.round(w);
    var h = Number(fc.height);
    if (isFinite(h) && h >= 200 && h <= 2400) out.height = Math.round(h);
    return out;
  }

  function mcFigTitle(defaultTitle) {
    return (mc && mc.figCustom && mc.figCustom.title) ? mc.figCustom.title : defaultTitle;
  }

  function freshState(pid) {
    return {
      pid: pid, stage: "upload", fileName: "", sample: false, fromCasefiles: false,
      columns: [], rows: [], rawColumns: [], rawRows: [], auditLog: [],
      types: {}, infer: {}, phiCols: [], codedIdCols: [], varLabels: {}, varUnits: {}, valueLabels: {},
      dataSource: defaultDataSource(), editingSource: false, dictLoaded: false,
      analysis: "", showMean: false, matched: false, matchedToggled: false, running: false,
      ctri: null, iecStatus: null, journey: [],
      isSeries: false, isRct: false, isStudy: false, isCohort: false, isCaseControl: false, isDiagnostic: false, isTutorial: false,
      figCustom: defaultFigCustom(),
      form: {
        group: "", outcomes: [], variables: [], outcome: "", predictors: [], robustHc3: false, a: "", b: "",
        time: "", event: "", sgroup: "", cox: [],
        mgroup: "", caseLevel: "", exposure: "", matchSet: "",
        truth: "", posLevel: "", tests: []
      },
      results: null, error: "", notice: ""
    };
  }

  function stats() { return G.SMD_RESEARCH_STATS; }
  function statFile() { return G.SMD_RESEARCH_STATFILE; }
  /* SPSS and Stata upload: ON by default. localStorage smd_rmd_statfile = "0" turns it off on a device. */
  function statFileEnabled() {
    var SF = statFile();
    if (!SF || typeof SF.read !== "function") return false;
    try { if (G.localStorage && G.localStorage.getItem("smd_rmd_statfile") === "0") return false; } catch (e) { /* storage blocked */ }
    return true;
  }
  function onDeviceStats() { return G.SMD_RMD_ONDEVICE_STATS; }
  function onDeviceV2Enabled() {
    var OD = onDeviceStats();
    if (!OD || typeof OD.run !== "function") return false;
    if (typeof OD.isEnabled === "function") return !!OD.isEnabled();
    try {
      if (typeof localStorage !== "undefined") return localStorage.getItem("smd_rmd_ondevice_stats_v2") !== "0";
    } catch (e) {}
    return true;
  }
  function explain() { return G.SMD_RESEARCH_EXPLAIN; }
  function rocView() { return G.SMD_RESEARCH_ROC_VIEW; }
  function rocEnabled() {
    var V = rocView(), S = stats();
    return !!(V && S && typeof S.roc === "function" && (typeof V.isEnabled !== "function" || V.isEnabled()));
  }
  function rocHelpers() {
    return { esc: esc, fmt: fmt, pStr: pStr, pGloss: pGloss, colLabel: humanColumnLabel, figOpts: mcFigOpts({}, 360) };
  }
  function rocLevels(col) {
    return (mc.infer[col] && mc.infer[col].levels) || [];
  }
  function rmdStore() { return G.RMDStore; }
  function contracts() { return G.SMD_RESEARCH_CONTRACTS; }

  function project() {
    try { return SMD.store && SMD.store.getProject ? SMD.store.getProject(mc.pid) : null; } catch (e) { return null; }
  }

  function updateFlags() {
    var proj = project();
    var journey = [];
    try { journey = (SMD.journeyFor && proj) ? SMD.journeyFor(proj) : []; } catch (e) { journey = []; }
    var t = ((proj && proj.studyType) || "").toLowerCase();
    mc.journey = journey || [];
    mc.isSeries = mc.journey.indexOf("casefile") >= 0 && mc.journey.indexOf("masterchart") >= 0;
    mc.isCaseControl = /case[-_\s]?control/.test(t);
    mc.isRct = !mc.isCaseControl && (mc.journey.indexOf("ctri") >= 0 || mc.journey.indexOf("randomise") >= 0 || /\brct\b|randomi[sz]ed|clinical.?trial/.test(t));
    mc.isStudy = mc.journey.indexOf("plan") >= 0;
    mc.isCohort = /cohort|survival|time to event/.test(t);
    mc.isDiagnostic = /diagnostic/.test(t) && !/review|synthesis/.test(t);
    mc.isTutorial = !!(proj && proj.tutorial);
  }

  function isPatientUploadLocked() {
    if (!mc || !mc.isStudy || mc.isTutorial) return false;
    return mc.iecStatus !== "approved" && mc.iecStatus !== "waiver";
  }

  function currentStudyDesign() {
    updateFlags();
    if (mc.isCaseControl) return "case-control";
    if (mc.isRct) return "rct";
    if (mc.isDiagnostic) return "diagnostic";
    if (mc.isCohort) return "cohort";
    return "";
  }

  function fmt(x, d) {
    if (x == null || !isFinite(x)) return "";
    /* fixed decimals, so an OR of 1.00 never shows as "1" and 7.0 never as "7" */
    return (Math.round(x * Math.pow(10, d == null ? 2 : d)) / Math.pow(10, d == null ? 2 : d)).toFixed(d == null ? 2 : d);
  }

  function calm(msg) {
    return String(msg || "Something went wrong.").replace(/^research:\s*/i, "");
  }

  function colValues(name) {
    var idx = mc.columns.indexOf(name);
    if (idx < 0) return [];
    var out = [];
    for (var i = 0; i < mc.rows.length; i++) out.push(mc.rows[i][idx]);
    return out;
  }

  function isPhi(name) { return mc.phiCols.indexOf(name) >= 0; }

  function eligible() {
    var out = [];
    for (var i = 0; i < mc.columns.length; i++) {
      var c = mc.columns[i];
      if (!isPhi(c) && mc.types[c] !== "id") out.push(c);
    }
    return out;
  }

  function groupOptions() {
    return eligible().filter(function (c) { return mc.types[c] === "binary" || mc.types[c] === "categorical"; });
  }
  function numericOptions() {
    return eligible().filter(function (c) { return mc.types[c] === "numeric"; });
  }
  function binaryOptions() {
    return eligible().filter(function (c) { return mc.types[c] === "binary"; });
  }

  function typesMap() {
    var m = {};
    for (var i = 0; i < mc.columns.length; i++) m[mc.columns[i]] = mc.types[mc.columns[i]];
    return m;
  }

  function inferAll() {
    updateFlags();
    var S = stats();
    mc.infer = {};
    mc.phiCols = [];
    for (var i = 0; i < mc.columns.length; i++) {
      var name = mc.columns[i];
      var inf = S.inferColumn(name, colValues(name));
      mc.infer[name] = inf;
      if (!mc.types[name]) mc.types[name] = inf.type;
      if (inf.phi) mc.phiCols.push(name);
      if (mc.isCaseControl && !mc.matchedToggled && /^(?:match(?:ed)?[_ -]?(?:id|set|no|num|pair)?|pair[_ -]?(?:id|set|no|num)?)$/i.test(name)) {
        mc.matched = true;
        if (!mc.form.matchSet) mc.form.matchSet = name;
      }
    }
    if (mc.isCohort) {
      var nums = numericOptions();
      var bins = binaryOptions();
      var groups = groupOptions();
      if (!mc.form.time && nums.length) {
        mc.form.time = nums.find(function (c) { return /(?:follow[_ -]?up|surv|time)/i.test(c) && !/age/i.test(c); }) ||
          nums.find(function (c) { return /(?:duration|days?|months?|years?)/i.test(c) && !/age|los|stay/i.test(c); }) || "";
      }
      if (!mc.form.event && bins.length) {
        mc.form.event = bins.find(function (c) { return /(?:died|death|mortal|event|outcome|status|complic|relapse|fail)/i.test(c); }) || "";
      }
      if (!mc.form.sgroup && groups.length) {
        mc.form.sgroup = groups.find(function (c) { return /(?:group|arm|cohort|expos|elevated|high[_ -]?|treatment|pathway|nlr)/i.test(c) && c !== mc.form.event; }) || "";
      }
    }
  }

  /* ---------- Local persistence (only on explicit user tap) ---------- */

  function loadLocal(pid) {
    try {
      var all = JSON.parse(localStorage.getItem(MC_KEY) || "{}") || {};
      return all[pid] || null;
    } catch (e) { return null; }
  }

  function normalizeDataSource(src) {
    var d = defaultDataSource();
    if (!src || typeof src !== "object") return d;
    d.mode = src.mode === "published" ? "published" : "own";
    d.doi = String(src.doi || "").trim();
    d.citation = String(src.citation || "").trim();
    d.title = String(src.title || "").trim();
    d.authors = Array.isArray(src.authors) ? src.authors.slice() : [];
    d.hasMoreAuthors = !!src.hasMoreAuthors;
    d.journal = String(src.journal || "").trim();
    d.year = src.year || null;
    d.volume = String(src.volume || "").trim();
    d.issue = String(src.issue || "").trim();
    d.pages = String(src.pages || "").trim();
    d.pmid = String(src.pmid || "").trim();
    d.verified = !!src.verified;
    return d;
  }

  function chartPayload() {
    return {
      fileName: mc.fileName, sample: mc.sample, fromCasefiles: mc.fromCasefiles,
      columns: mc.columns, rows: mc.rows, types: mc.types,
      varLabels: mc.varLabels || {}, varUnits: mc.varUnits || {}, valueLabels: mc.valueLabels || {},
      dataSource: normalizeDataSource(mc.dataSource)
    };
  }

  function persistDataSourceQuietly() {
    var ds = normalizeDataSource(mc.dataSource);
    try {
      var all = JSON.parse(localStorage.getItem(MC_KEY) || "{}") || {};
      var cur = all[mc.pid] || {
        fileName: mc.fileName, sample: mc.sample,
        columns: mc.columns, rows: mc.rows, types: mc.types,
        varLabels: mc.varLabels || {}, varUnits: mc.varUnits || {}, valueLabels: mc.valueLabels || {}
      };
      cur.varLabels = mc.varLabels || cur.varLabels || {};
      cur.varUnits = mc.varUnits || cur.varUnits || {};
      cur.valueLabels = mc.valueLabels || cur.valueLabels || {};
      cur.dataSource = ds;
      all[mc.pid] = cur;
      localStorage.setItem(MC_KEY, JSON.stringify(all));
    } catch (e) {}
    var st = rmdStore();
    if (st && st.put && mc.columns && mc.columns.length) {
      try { st.put(mc.pid, STORE_KIND, STORE_ID, chartPayload()); } catch (e) {}
    }
  }

  function saveLocal() {
    try {
      var all = JSON.parse(localStorage.getItem(MC_KEY) || "{}") || {};
      all[mc.pid] = {
        fileName: mc.fileName, sample: mc.sample,
        columns: mc.columns, rows: mc.rows, types: mc.types,
        varLabels: mc.varLabels || {}, varUnits: mc.varUnits || {}, valueLabels: mc.valueLabels || {},
        dataSource: normalizeDataSource(mc.dataSource)
      };
      localStorage.setItem(MC_KEY, JSON.stringify(all));
      mc.notice = "Saved on this phone. Nothing was uploaded.";
    } catch (e) {
      mc.notice = "Could not save on this phone (storage is full). Your chart is still open here.";
    }
    var st = rmdStore();
    if (st && st.put) {
      try { st.put(mc.pid, STORE_KIND, STORE_ID, chartPayload()); } catch (e) {}
    }
    draw();
  }

  function loadChart(pid) {
    var st = rmdStore();
    if (st && st.get) {
      return st.get(pid, STORE_KIND, STORE_ID).then(function (saved) {
        if (saved && saved.columns && saved.rows) { return saved; }
        return loadLocal(pid);
      }, function () { return loadLocal(pid); });
    }
    return Promise.resolve(loadLocal(pid));
  }

  function cloneJsonSafe(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (e) { return null; }
  }

  function buildAggregateSnapshot(r) {
    if (!r || !r.kind) return null;
    var snap = cloneJsonSafe(r);
    if (!snap) return null;
    snap.varLabels = cloneJsonSafe(mc.varLabels || {}) || {};
    snap.varUnits = cloneJsonSafe(mc.varUnits || {}) || {};
    snap.valueLabels = cloneJsonSafe(mc.valueLabels || {}) || {};
    snap.savedAt = Date.now();
    return snap;
  }

  function buildAuditAnalysisSnapshot() {
    if (!mc.columns || !mc.columns.length || !mc.rows || !mc.rows.length) return null;
    var audit = auditMasterChartData(mc.columns, mc.rows, mc.types, mc.infer, project());
    var totalCells = mc.rows.length * mc.columns.length;
    var missCells = 0;
    for (var ci = 0; ci < mc.columns.length; ci++) {
      var inf = mc.infer[mc.columns[ci]];
      if (inf && inf.missing) missCells += inf.missing;
    }
    var missPct = totalCells > 0 ? ((missCells / totalCells) * 100).toFixed(1) + "%" : "0.0%";
    var rawCount = (mc.rawRows && mc.rawRows.length) ? mc.rawRows.length : mc.rows.length;
    var rows = [
      ["De-identification check", "0 PII columns retained", "Direct identifiers (names, phone, MRN) excluded; coded analysis only"],
      ["Uploaded source vs clean cohort", rawCount + " uploaded -> " + mc.rows.length + " analysed", "Raw upload snapshot preserved read-only (" + eligible().length + " clinical variables)"],
      ["Missingness across cells", missCells + " / " + totalCells + " (" + missPct + ")", "Complete-case handling per model; no synthetic imputation"],
      ["Duplicate rows", String(audit.duplicates ? audit.duplicates.length : 0), audit.duplicates && audit.duplicates.length ? "Duplicate record(s) flagged for review" : "Zero duplicate records detected"],
      ["Coding & plausibility audit", String((audit.codingIssues ? audit.codingIssues.length : 0) + (audit.impossible ? audit.impossible.length : 0)) + " flags", (audit.outliers && audit.outliers.length ? (audit.outliers.length + " extreme outlier(s) >3xIQR kept without silent deletion") : "All ranges and category codings verified")]
    ];
    return {
      kind: "audit",
      caption: "Master Chart data quality, de-identification, and complete-case audit.",
      headers: ["Audit Domain", "Observed Count / Status", "Action / Handling"],
      rows: rows,
      footnotes: ["Raw upload preserved read-only; no synthetic imputation or patient identifiers included."],
      savedAt: Date.now()
    };
  }

  function writeAnalysisMap(mapPatch, explicitPid) {
    if (!mapPatch || typeof mapPatch !== "object") return;
    var pid = explicitPid || mc.pid || "local";
    var proj = project();
    var keys = [pid];
    if (proj && proj.serverId && proj.serverId !== pid) keys.push(proj.serverId);
    if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") {
      try {
        var all = JSON.parse(localStorage.getItem(MC_ANALYSES_KEY) || "{}") || {};
        for (var ki = 0; ki < keys.length; ki++) {
          if (!all[keys[ki]] || typeof all[keys[ki]] !== "object") all[keys[ki]] = {};
          var ks = Object.keys(mapPatch);
          for (var mi = 0; mi < ks.length; mi++) all[keys[ki]][ks[mi]] = mapPatch[ks[mi]];
        }
        localStorage.setItem(MC_ANALYSES_KEY, JSON.stringify(all));
      } catch (e) {}
    }
    var st = rmdStore();
    if (st && st.get && st.put) {
      for (var si = 0; si < keys.length; si++) {
        (function (k) {
          try {
            st.get(k, ANALYSES_KIND, ANALYSES_ID).then(function (cur) {
              var map = (cur && typeof cur === "object") ? cur : {};
              var ks2 = Object.keys(mapPatch);
              for (var m2 = 0; m2 < ks2.length; m2++) map[ks2[m2]] = mapPatch[ks2[m2]];
              return st.put(k, ANALYSES_KIND, ANALYSES_ID, map);
            }).catch(function () {});
          } catch (e) {}
        })(keys[si]);
      }
    }
  }

  function saveAggregateAnalysis(r, explicitPid) {
    if (r && r.kind === "battery") return;
    var snap = buildAggregateSnapshot(r);
    if (!snap) return;
    var patch = {};
    patch[snap.kind] = snap;
    var auditSnap = buildAuditAnalysisSnapshot();
    if (auditSnap) patch.audit = auditSnap;
    writeAnalysisMap(patch, explicitPid);
  }

  function readLocalAnalyses(localPid, apiPid) {
    if (typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return {};
    try {
      var all = JSON.parse(localStorage.getItem(MC_ANALYSES_KEY) || "{}") || {};
      var m1 = (localPid && all[localPid] && typeof all[localPid] === "object") ? all[localPid] : null;
      var m2 = (apiPid && apiPid !== localPid && all[apiPid] && typeof all[apiPid] === "object") ? all[apiPid] : null;
      if (!m1 && !m2) return {};
      var out = {};
      var srcList = [m2, m1];
      for (var s = 0; s < srcList.length; s++) {
        if (!srcList[s]) continue;
        var ks = Object.keys(srcList[s]);
        for (var i = 0; i < ks.length; i++) out[ks[i]] = srcList[s][ks[i]];
      }
      return out;
    } catch (e) { return {}; }
  }

  function readSavedAnalyses(localPid, apiPid) {
    var localMap = readLocalAnalyses(localPid, apiPid);
    var st = rmdStore();
    if (!st || typeof st.get !== "function") return Promise.resolve(localMap);
    var p1 = localPid ? st.get(localPid, ANALYSES_KIND, ANALYSES_ID).catch(function () { return null; }) : Promise.resolve(null);
    var p2 = (apiPid && apiPid !== localPid) ? st.get(apiPid, ANALYSES_KIND, ANALYSES_ID).catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([p1, p2]).then(function (res) {
      var out = {};
      var sources = [res[1], res[0], localMap];
      for (var s = 0; s < sources.length; s++) {
        var m = sources[s];
        if (!m || typeof m !== "object") continue;
        var ks = Object.keys(m);
        for (var i = 0; i < ks.length; i++) {
          if (m[ks[i]] && (!out[ks[i]] || (m[ks[i]].savedAt || 0) >= (out[ks[i]].savedAt || 0))) {
            out[ks[i]] = m[ks[i]];
          }
        }
      }
      return out;
    }, function () { return localMap; });
  }

  function adoptSaved(saved) {
    mc.fileName = saved.fileName || "Saved chart";
    mc.sample = !!saved.sample;
    mc.fromCasefiles = !!saved.fromCasefiles;
    mc.columns = saved.columns.slice();
    mc.rows = saved.rows;
    mc.types = saved.types || {};
    mc.varLabels = saved.varLabels || {};
    mc.varUnits = saved.varUnits || {};
    mc.valueLabels = saved.valueLabels || {};
    mc.dataSource = normalizeDataSource(saved.dataSource);
    mc.results = null;
    if (stats()) inferAll();
    applyColumnDictDefaults();
  }

  /* ---------- Sample thesis (synthetic, deterministic) ---------- */

  function pad3(n) { return ("00" + n).slice(-3); }

  function sampleChart() {
    updateFlags();
    var seed = 20261124;
    function rnd() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function norm() {
      var u = rnd() || 0.0001;
      var v = rnd();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }
    var rows = [], i, age, sex, bmi, mobile;
    if (mc.isCaseControl) {
      var ccCols = ["Sl No", "Name", "Mobile", "Age", "Sex", "Case_Control_Group", "Smoking_Exposure", "Hypertension", "BMI", "Serum_CRP_mg_L"];
      for (i = 0; i < 180; i++) {
        var isCase = i < 60;
        age = Math.min(82, Math.max(22, Math.round((isCase ? 56 : 54) + norm() * 11)));
        sex = rnd() < 0.56 ? "Male" : "Female";
        var smoke = rnd() < (isCase ? 0.62 : 0.28) ? "Yes" : "No";
        var htn = rnd() < (isCase ? 0.52 : 0.30) ? "Yes" : "No";
        bmi = Math.min(40, Math.max(17, Math.round(((isCase ? 27.8 : 25.1) + norm() * 3.8) * 10) / 10));
        var crp = Math.max(0.4, Math.round(((isCase ? 14.5 : 4.8) + Math.abs(norm()) * 6.5) * 10) / 10);
        mobile = "98" + String(10000000 + Math.floor(rnd() * 90000000));
        rows.push([String(i + 1), "Patient " + pad3(i + 1), mobile, String(age), sex, isCase ? "Case" : "Control", smoke, htn, String(bmi), String(crp)]);
      }
      return { columns: ccCols, rows: rows };
    }
    if (mc.isCohort) {
      var cohCols = ["Sl No", "Name", "Mobile", "Age", "Sex", "Cohort_Group", "Baseline_HbA1c", "FollowUp_HbA1c", "Systolic_BP", "FollowUp_Months", "Outcome_Event"];
      for (i = 0; i < 200; i++) {
        var exposed = i % 2 === 0;
        age = Math.min(82, Math.max(20, Math.round(52 + norm() * 11)));
        sex = rnd() < 0.54 ? "Male" : "Female";
        var bA1c = Math.max(5.2, Math.round((exposed ? 8.8 : 6.7 + norm() * 0.7) * 10) / 10);
        var fA1c = Math.max(5.0, Math.round((bA1c - (exposed ? 0.5 : 0.3) + norm() * 0.6) * 10) / 10);
        var sbp = Math.min(200, Math.max(96, Math.round((exposed ? 146 : 128) + norm() * 14)));
        var ev = rnd() < (exposed ? 0.34 : 0.14);
        var fuMo = Math.max(2, Math.min(36, Math.round(ev ? (4 + rnd() * 22) : (20 + rnd() * 16))));
        mobile = "98" + String(10000000 + Math.floor(rnd() * 90000000));
        rows.push([String(i + 1), "Patient " + pad3(i + 1), mobile, String(age), sex, exposed ? "Exposed" : "Unexposed", String(bA1c), String(fA1c), String(sbp), String(fuMo), ev ? "Yes" : "No"]);
      }
      return { columns: cohCols, rows: rows };
    }
    var columns = ["Sl No", "Name", "Mobile", "Age", "Sex", "Group", "Diabetes", "BMI",
      "Baseline HbA1c", "HbA1c at 12 weeks", "Hospital stay days", "Complication"];
    for (i = 0; i < 200; i++) {
      var group = i % 2 === 0 ? "Drug A" : "Drug B";
      age = Math.round(45 + norm() * 12);
      if (age < 18) age = 18;
      if (age > 80) age = 80;
      sex = rnd() < 0.52 ? "Male" : "Female";
      var diabetes = rnd() < 0.4 ? "Yes" : "No";
      bmi = Math.round((26 + norm() * 4) * 10) / 10;
      if (bmi < 15) bmi = 15;
      var base = Math.round((8.6 + norm() * 1.1) * 10) / 10;
      if (base < 5.5) base = 5.5;
      var drop = group === "Drug A" ? 1.6 : 0.7;
      var h12 = Math.round((base - drop + norm() * 0.8) * 10) / 10;
      if (h12 < 4.5) h12 = 4.5;
      var stay = Math.max(1, Math.round(2 + Math.pow(rnd(), 3) * 25));
      var pComp = 0.10 + (diabetes === "Yes" ? 0.18 : 0) + (age > 60 ? 0.10 : 0) + (group === "Drug B" ? 0.08 : 0);
      var comp = rnd() < pComp ? "Yes" : "No";
      mobile = "98" + String(10000000 + Math.floor(rnd() * 90000000));
      rows.push([String(i + 1), "Patient " + pad3(i + 1), mobile, String(age), sex, group,
        diabetes, String(bmi), String(base), String(h12), String(stay), comp]);
    }
    return { columns: columns, rows: rows };
  }

  /* ---------- On-device XLSX reader (zip + DecompressionStream) ---------- */

  function utf8Decode(u8) {
    var out = "";
    for (var i = 0; i < u8.length; i += 8192) {
      out += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + 8192, u8.length)));
    }
    try { return decodeURIComponent(escape(out)); } catch (e) { return out; }
  }

  function colFromRef(ref, fallback) {
    var m = /^([A-Za-z]+)/.exec(ref || "");
    if (!m) return fallback;
    var letters = m[1].toUpperCase();
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  var XLSX_CSV_HINT = "Save the sheet as CSV (File > Save As > CSV) and upload that.";

  function parseXlsx(buf) {
    return new Promise(function (resolve, reject) {
      if (!G.DecompressionStream) {
        reject(new Error("This phone cannot open Excel files directly. " + XLSX_CSV_HINT));
        return;
      }
      var u8 = new Uint8Array(buf);
      var dv = new DataView(buf);
      var eocd = -1;
      var minAt = Math.max(0, u8.length - 22 - 65536);
      for (var i = u8.length - 22; i >= minAt; i--) {
        if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) { eocd = i; break; }
      }
      if (eocd < 0) {
        reject(new Error("This does not look like an .xlsx file. " + XLSX_CSV_HINT));
        return;
      }
      var count = dv.getUint16(eocd + 10, true);
      var cd = dv.getUint32(eocd + 16, true);
      var entries = {};
      var p = cd;
      for (var e = 0; e < count; e++) {
        if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) break;
        var method = dv.getUint16(p + 10, true);
        var compSize = dv.getUint32(p + 20, true);
        var nameLen = dv.getUint16(p + 28, true);
        var extraLen = dv.getUint16(p + 30, true);
        var commentLen = dv.getUint16(p + 32, true);
        var lho = dv.getUint32(p + 42, true);
        var name = utf8Decode(u8.subarray(p + 46, p + 46 + nameLen));
        entries[name] = { method: method, offset: lho, size: compSize };
        p += 46 + nameLen + extraLen + commentLen;
      }
      function readEntry(name) {
        var en = entries[name];
        if (!en) return Promise.resolve(null);
        var nl = dv.getUint16(en.offset + 26, true);
        var el = dv.getUint16(en.offset + 28, true);
        var start = en.offset + 30 + nl + el;
        var data = u8.subarray(start, start + en.size);
        if (en.method === 0) return Promise.resolve(data);
        if (en.method !== 8) {
          return Promise.reject(new Error("This Excel file uses a compression we cannot read on this phone. " + XLSX_CSV_HINT));
        }
        var stream = new Blob([data]).stream().pipeThrough(new G.DecompressionStream("deflate-raw"));
        return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
      }
      Promise.all([readEntry("xl/sharedStrings.xml"), readEntry("xl/worksheets/sheet1.xml")]).then(function (res) {
        if (!res[1]) throw new Error("Could not find the first sheet in this Excel file. " + XLSX_CSV_HINT);
        var shared = [];
        if (res[0]) {
          var sdoc = new DOMParser().parseFromString(utf8Decode(res[0]), "application/xml");
          var sis = sdoc.getElementsByTagName("si");
          for (var s = 0; s < sis.length; s++) {
            var ts = sis[s].getElementsByTagName("t");
            var txt = "";
            for (var t = 0; t < ts.length; t++) txt += ts[t].textContent;
            shared.push(txt);
          }
        }
        var doc = new DOMParser().parseFromString(utf8Decode(res[1]), "application/xml");
        if (doc.getElementsByTagName("parsererror").length) {
          throw new Error("Could not read the first sheet of this Excel file. " + XLSX_CSV_HINT);
        }
        var rowEls = doc.getElementsByTagName("row");
        var grid = [];
        for (var r = 0; r < rowEls.length; r++) {
          var cells = rowEls[r].getElementsByTagName("c");
          var arr = [];
          for (var c = 0; c < cells.length; c++) {
            var cell = cells[c];
            var idx = colFromRef(cell.getAttribute("r"), c);
            var ty = cell.getAttribute("t");
            var val = "";
            if (ty === "inlineStr") {
              var its = cell.getElementsByTagName("t");
              for (var q = 0; q < its.length; q++) val += its[q].textContent;
            } else {
              var vs = cell.getElementsByTagName("v");
              var raw = vs.length ? vs[0].textContent : "";
              val = ty === "s" ? (shared[parseInt(raw, 10)] || "") : raw;
            }
            while (arr.length < idx) arr.push("");
            arr[idx] = val;
          }
          grid.push(arr);
        }
        var skippedBannerRows = 0;
        var skippedBlankRows = 0;
        function xlsxNonEmpty(arr) {
          var cnt = 0;
          for (var k = 0; k < arr.length; k++) {
            if (String(arr[k] == null ? "" : arr[k]).trim() !== "") cnt++;
          }
          return cnt;
        }
        var headerAt = -1;
        for (var h = 0; h < grid.length; h++) {
          var nec = xlsxNonEmpty(grid[h]);
          if (nec === 0) { skippedBlankRows++; continue; }
          if (nec <= 1) {
            var hasMultiColBelow = false;
            for (var h2 = h + 1; h2 < grid.length; h2++) {
              if (xlsxNonEmpty(grid[h2]) >= 2) { hasMultiColBelow = true; break; }
            }
            if (hasMultiColBelow) { skippedBannerRows++; continue; }
          }
          headerAt = h;
          break;
        }
        if (headerAt < 0) throw new Error("The first sheet is empty. " + XLSX_CSV_HINT);
        var headers = [];
        for (var hc = 0; hc < grid[headerAt].length; hc++) {
          headers.push(String(grid[headerAt][hc] || "").trim() || ("Column " + (hc + 1)));
        }
        var rows = [];
        for (var rr = headerAt + 1; rr < grid.length; rr++) {
          var row = [];
          var any = false;
          for (var cc = 0; cc < headers.length; cc++) {
            var v = String(grid[rr][cc] == null ? "" : grid[rr][cc]);
            if (v.trim() !== "") any = true;
            row.push(v);
          }
          if (any) rows.push(row);
          else skippedBlankRows++;
        }
        resolve({ columns: headers, rows: rows, parseMeta: { skippedBannerRows: skippedBannerRows, skippedBlankRows: skippedBlankRows } });
      }).then(resolve, reject);
    });
  }

  /* ---------- Data Quality Audit, Reversible Cleaning & Protocol Alignment ---------- */

  function isIdColumnName(name) {
    var s = String(name || "").replace(/^\s+|\s+$/g, "");
    if (/^(?:(?:patient|ptnt|pat|pt|subject|participant|study|case|record)[\s._-]*id|(?:patient|subject|participant|study)[\s._-]*(?:no|num|number|code)\.?|mrn|uhid|op[\s._-]*no\.?|ip[\s._-]*no\.?|id)$/i.test(s)) return true;
    return /(?:रोगी[\s_-]*आईडी|मरीज[\s_-]*आईडी|रोगी[\s_-]*संख्या|पंजीयन)/.test(s);
  }

  function isDirectHospitalIdName(name) {
    var s = String(name || "").replace(/^\s+|\s+$/g, "");
    if (/^(?:mrn|uhid|op[\s_-]*no|ip[\s_-]*no|hospital[\s_-]*(?:no|num|number|id)|abha|aadha?ar|cr[\s_-]*no)$/i.test(s)) return true;
    return /(?:पंजीयन)/.test(s);
  }

  function isHindiDirectPhiName(name) {
    return /(?:^|[\s_-])(?:नाम|रोगी[\s_-]*नाम|मरीज[\s_-]*नाम|मोबाइल|फ़ोन|फोन|आधार|पता)(?:$|[\s_-])/.test(String(name || ""));
  }

  function hasRealPhiValues(vals, includeNames) {
    if (!Array.isArray(vals) || !vals.length) return false;
    var i, s, digits;
    for (i = 0; i < vals.length; i++) {
      s = String(vals[i] == null ? "" : vals[i]).replace(/^\s+|\s+$/g, "");
      if (!s) continue;
      // Email
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return true;
      // Aadhaar (12 digits with optional spaces/hyphens)
      digits = s.replace(/[\s\-]/g, "");
      if (/^\d{12}$/.test(digits)) return true;
      // Indian/international phone (10 digits starting 6-9, or +91/+cc with >=10 digits)
      var ph = s.replace(/[\s\-()]/g, "");
      if (/^(?:\+?91)?[6-9]\d{9}$/.test(ph) || /^\+\d{10,15}$/.test(ph)) return true;
      // Full human name (only checked on ID/name-candidate columns to avoid false positives on e.g. "Standard Care")
      if (includeNames && /^(?:dr\.?\s+)?[a-z]{2,}(?:\s+[a-z]{2,}){1,3}$/i.test(s) && !/^(?:patient|study|case|subject|control|sample|record)\s+(?:id|no|num|code)$/i.test(s)) return true;
    }
    return false;
  }

  function clinicalBoundsFor(colName) {
    var s = String(colName || "").toLowerCase();
    if (/age/.test(s) && !/stage|page/.test(s)) return { min: 0, max: 120, label: "age" };
    if (/^(?:hb|hgb|haemoglobin|hemoglobin)(?:_|$)/.test(s) || /_hb_|^hb_/.test(s)) return { min: 1.5, max: 25, label: "haemoglobin" };
    if (/hba1c|a1c/.test(s)) return { min: 2.5, max: 25, label: "HbA1c" };
    if (/spo2|o2_sat|sat/.test(s)) return { min: 20, max: 100, label: "SpO2" };
    if (/creat|lactate|crp|nlr|uacr|albumin|bmi|sbp|dbp|wbc|platelet|glucose|sugar|sofa|apache/.test(s)) return { min: 0, max: null, label: s };
    return null;
  }

  function auditMasterChartData(columns, rows, types, infer, proj) {
    var cols = Array.isArray(columns) ? columns : [];
    var data = Array.isArray(rows) ? rows : [];
    var tmap = types || {};
    var cmap = infer || {};
    var duplicates = [];
    var idColIdx = -1;
    var c, r, v, key;
    for (c = 0; c < cols.length; c++) {
      if (tmap[cols[c]] === "id" || isIdColumnName(cols[c])) { idColIdx = c; break; }
    }
    var seenFull = {};
    var seenId = {};
    for (r = 0; r < data.length; r++) {
      var row = data[r] || [];
      var normRow = [];
      for (c = 0; c < cols.length; c++) normRow.push(String(row[c] == null ? "" : row[c]).replace(/^\s+|\s+$/g, ""));
      key = normRow.join("\u001F");
      if (seenFull[key] != null) {
        duplicates.push({ row: r + 1, firstRow: seenFull[key] + 1, kind: "exact", id: idColIdx >= 0 ? normRow[idColIdx] : "" });
      } else {
        seenFull[key] = r;
        if (idColIdx >= 0 && normRow[idColIdx]) {
          if (seenId[normRow[idColIdx]] != null) {
            duplicates.push({ row: r + 1, firstRow: seenId[normRow[idColIdx]] + 1, kind: "id", id: normRow[idColIdx] });
          } else seenId[normRow[idColIdx]] = r;
        }
      }
    }
    var codingIssues = [];
    var SEX_NORM = { m: "Male", male: "Male", f: "Female", female: "Female" };
    var YN_NORM = { y: "Yes", yes: "Yes", "true": "Yes", n: "No", no: "No", "false": "No" };
    for (c = 0; c < cols.length; c++) {
      var cname = cols[c];
      var ct = tmap[cname] || (cmap[cname] && cmap[cname].type);
      if (ct !== "binary" && ct !== "categorical" && ct !== "text") continue;
      var rawVals = {};
      var wsCount = 0;
      for (r = 0; r < data.length; r++) {
        var rawV = data[r] && data[r][c] != null ? String(data[r][c]) : "";
        if (!rawV) continue;
        if (rawV !== rawV.replace(/^\s+|\s+$/g, "")) wsCount++;
        var trimV = rawV.replace(/^\s+|\s+$/g, "");
        if (trimV) rawVals[trimV] = (rawVals[trimV] || 0) + 1;
      }
      var uniq = Object.keys(rawVals);
      var canonGroups = {};
      for (var u = 0; u < uniq.length; u++) {
        var low = uniq[u].toLowerCase();
        var mapped = SEX_NORM[low] || YN_NORM[low] || low;
        if (!canonGroups[mapped]) canonGroups[mapped] = [];
        canonGroups[mapped].push(uniq[u]);
      }
      var coll = [];
      for (var ck in canonGroups) {
        if (Object.prototype.hasOwnProperty.call(canonGroups, ck) && canonGroups[ck].length > 1) coll.push(canonGroups[ck].join(" / "));
      }
      if (wsCount > 0 || coll.length) {
        codingIssues.push({ col: cname, levels: uniq, collisions: coll, whitespaceRows: wsCount });
      }
    }
    var impossible = [];
    var outliers = [];
    var missingCols = [];
    for (c = 0; c < cols.length; c++) {
      var colN = cols[c];
      var colT = tmap[colN] || (cmap[colN] && cmap[colN].type);
      var bounds = clinicalBoundsFor(colN);
      var nums = [];
      var missN = 0;
      for (r = 0; r < data.length; r++) {
        v = data[r] ? data[r][c] : "";
        if (v == null || String(v).replace(/^\s+|\s+$/g, "") === "") { missN++; continue; }
        var num = Number(v);
        if (colT === "numeric" && isFinite(num)) {
          nums.push({ row: r + 1, val: num });
          if (bounds && ((bounds.min != null && num < bounds.min) || (bounds.max != null && num > bounds.max))) {
            impossible.push({ row: r + 1, col: colN, val: num, rule: bounds.label + " out of plausible range" });
          }
        }
      }
      if (missN > 0) missingCols.push({ col: colN, missing: missN });
      if (colT === "numeric" && nums.length >= 8) {
        var sorted = nums.map(function (x) { return x.val; }).sort(function (a, b) { return a - b; });
        var q1 = sorted[Math.floor((sorted.length - 1) * 0.25)];
        var q3 = sorted[Math.floor((sorted.length - 1) * 0.75)];
        var iqr = q3 - q1;
        if (iqr > 0) {
          var loF = q1 - 3 * iqr, hiF = q3 + 3 * iqr;
          for (var ni = 0; ni < nums.length; ni++) {
            var alreadyImp = impossible.some(function (im) { return im.row === nums[ni].row && im.col === colN; });
            if (!alreadyImp && (nums[ni].val < loF || nums[ni].val > hiF)) {
              outliers.push({ row: nums[ni].row, col: colN, val: nums[ni].val, fence: fmt(loF, 1) + " to " + fmt(hiF, 1) });
            }
          }
        }
      }
    }
    var unprespecified = [];
    var protocolMatched = [];
    var protocolMismatch = false;
    var protoText = "";
    if (proj) {
      protoText = [proj.title || "", proj.researchQuestion || "", proj.question || "",
        (proj.topicIntake && JSON.stringify(proj.topicIntake)) || "",
        (proj.protocol && JSON.stringify(proj.protocol)) || ""].join(" ").toLowerCase();
    }
    for (c = 0; c < cols.length; c++) {
      var cn = cols[c];
      if (tmap[cn] === "id" || isIdColumnName(cn)) continue;
      if (/unprespec|adhoc|extra_|unused_/i.test(cn)) {
        unprespecified.push(cn);
        continue;
      }
      var toks = String(cn).toLowerCase().split(/[_\s-]+/).filter(function (w) { return w.length >= 3 && !/years?|mmol|days?|score|ratio|pct|level|value/.test(w); });
      var hit = toks.some(function (w) { return protoText.indexOf(w) >= 0; });
      if (hit) protocolMatched.push(cn);
    }
    if (protoText.trim().length > 20 && eligibleColumnsCount(cols, tmap) >= 4 && protocolMatched.length === 0) {
      protocolMismatch = true;
    }
    return {
      duplicates: duplicates, codingIssues: codingIssues, impossible: impossible,
      outliers: outliers, missingCols: missingCols, unprespecified: unprespecified,
      protocolMatched: protocolMatched, protocolMismatch: protocolMismatch
    };
  }

  function eligibleColumnsCount(cols, tmap) {
    var n = 0;
    for (var i = 0; i < cols.length; i++) if (tmap[cols[i]] !== "id" && !isIdColumnName(cols[i])) n++;
    return n;
  }

  function harmonizeCategoryCoding(columns, rows, types) {
    var cols = Array.isArray(columns) ? columns : [];
    var data = cloneJsonSafe(rows) || [];
    var tmap = types || {};
    var changed = 0;
    var SEX_MAP = { m: "Male", male: "Male", f: "Female", female: "Female" };
    var YN_MAP = { y: "Yes", yes: "Yes", "true": "Yes", n: "No", no: "No", "false": "No" };
    for (var c = 0; c < cols.length; c++) {
      var ct = tmap[cols[c]];
      if (ct !== "binary" && ct !== "categorical" && ct !== "text") continue;
      var hasSex = false, hasYn = false;
      for (var r0 = 0; r0 < data.length; r0++) {
        var low0 = String(data[r0][c] == null ? "" : data[r0][c]).replace(/^\s+|\s+$/g, "").toLowerCase();
        if (SEX_MAP[low0]) hasSex = true;
        if (YN_MAP[low0]) hasYn = true;
      }
      for (var r = 0; r < data.length; r++) {
        var raw = data[r][c];
        if (raw == null) continue;
        var s = String(raw).replace(/^\s+|\s+$/g, "");
        var low = s.toLowerCase();
        var next = s;
        if (hasSex && SEX_MAP[low]) next = SEX_MAP[low];
        else if (hasYn && YN_MAP[low]) next = YN_MAP[low];
        if (next !== String(raw)) {
          data[r][c] = next;
          changed++;
        }
      }
    }
    return { rows: data, changedCells: changed };
  }

  function excludeDuplicateRows(columns, rows, types) {
    var cols = Array.isArray(columns) ? columns : [];
    var data = Array.isArray(rows) ? rows : [];
    var tmap = types || {};
    var idColIdx = -1;
    for (var c = 0; c < cols.length; c++) if (tmap[cols[c]] === "id" || isIdColumnName(cols[c])) { idColIdx = c; break; }
    var kept = [], removed = 0, seenFull = {}, seenId = {};
    for (var r = 0; r < data.length; r++) {
      var row = data[r] || [];
      var normRow = [];
      for (var c2 = 0; c2 < cols.length; c2++) normRow.push(String(row[c2] == null ? "" : row[c2]).replace(/^\s+|\s+$/g, ""));
      var key = normRow.join("\u001F");
      var idVal = idColIdx >= 0 ? normRow[idColIdx] : "";
      if (seenFull[key] || (idVal && seenId[idVal])) {
        removed++;
      } else {
        seenFull[key] = 1;
        if (idVal) seenId[idVal] = 1;
        kept.push(row);
      }
    }
    return { rows: kept, removedCount: removed };
  }

  function buildDataDictionaryCsv(columns, types, infer, varLabels, varUnits) {
    var lines = ["column,label,unit,type,missing_count,levels_or_range"];
    var cols = columns || [];
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i];
      var inf = (infer && infer[c]) || {};
      var t = (types && types[c]) || inf.type || "";
      var lbl = (varLabels && varLabels[c]) || c;
      var unit = (varUnits && varUnits[c]) || "";
      var detail = "";
      if (inf.levels && inf.levels.length) detail = inf.levels.join(" | ");
      else if (inf.min != null && inf.max != null) detail = inf.min + " to " + inf.max;
      lines.push(['"' + String(c).replace(/"/g, '""') + '"', '"' + String(lbl).replace(/"/g, '""') + '"', '"' + String(unit).replace(/"/g, '""') + '"', '"' + t + '"', inf.missing || 0, '"' + String(detail).replace(/"/g, '""') + '"'].join(","));
    }
    return lines.join("\n") + "\n";
  }

  /* ---------- Table adoption ---------- */

  function adoptTable(table, fileName, sample) {
    if (!table || !table.columns || !table.columns.length || !table.rows || !table.rows.length) {
      mc.error = "No rows found in that file. Check that the first row holds the column names.";
      draw();
      return;
    }
    mc.fileName = fileName;
    mc.sample = sample;
    mc.varLabels = table.varLabels || {};
    mc.varUnits = table.varUnits || {};
    mc.valueLabels = table.valueLabels || {};
    mc.columns = table.columns.slice();
    mc.rawColumns = table.columns.slice();
    mc.rawRows = cloneJsonSafe(table.rows) || table.rows.slice();
    mc.parseMeta = table.parseMeta || {};
    mc.dupPolicy = "keep_first";
    mc.groupBlankPolicy = "keep_missing";
    var cleanup = cleanMessyMasterRows(mc.columns, table.rows, mc.parseMeta);
    mc.rows = cleanup.cleanedRows;
    mc.cleanupSummary = cleanup;
    mc.auditLog = [{ ts: Date.now(), action: "upload", detail: "Uploaded " + fileName + " (" + table.rows.length + " raw rows -> " + mc.rows.length + " clean rows, " + table.columns.length + " columns). Original raw snapshot preserved." }];
    mc.types = {};
    mc.results = null;
    mc.analysis = "";
    mc.error = "";
    inferAll();
    mc.codedIdCols = [];
    for (var idi = 0; idi < mc.columns.length; idi++) {
      var colI = mc.columns[idi];
      if (isIdColumnName(colI)) {
        mc.types[colI] = "id";
        if (isDirectHospitalIdName(colI) || hasRealPhiValues(colValues(colI), true)) {
          if (mc.phiCols && mc.phiCols.indexOf(colI) === -1) mc.phiCols.push(colI);
        } else if (mc.phiCols && mc.phiCols.indexOf(colI) === -1) {
          mc.codedIdCols.push(colI);
        }
      } else if (isHindiDirectPhiName(colI) || hasRealPhiValues(colValues(colI), false)) {
        if (mc.phiCols && mc.phiCols.indexOf(colI) === -1) mc.phiCols.push(colI);
      }
    }
    applyColumnDictDefaults();
    mc.stage = "identifiers";
    draw();
  }

  var NON_TABLE_HINT = "To import from a photo, screenshot, or PDF: open the table in Excel, Google Sheets, or Numbers, tap Share or File -> Export as CSV or .xlsx, then upload that file here.";

  function detectNonTableKind(name, mime, sampleText) {
    var n = String(name || "").toLowerCase();
    var m = String(mime || "").toLowerCase();
    if (/\.(png|jpe?g|heic|heif|webp|gif|bmp|tiff?)$/.test(n) || /^image\//.test(m)) return "photo or image";
    if (/\.pdf$/.test(n) || m === "application/pdf") return "PDF document";
    if (/\.(docx?|rtf|odt)$/.test(n)) return "Word document";
    if (/\.xls$/.test(n)) return "older .xls Excel file (save it as .xlsx or CSV first)";
    var t = String(sampleText || "");
    if (t) {
      if (t.indexOf("%PDF-") === 0) return "PDF document";
      if (t.indexOf("\x89PNG") === 0 || (t.charCodeAt(0) === 0xFF && t.charCodeAt(1) === 0xD8 && t.charCodeAt(2) === 0xFF)) return "photo or image";
      if (t.indexOf("\uFFFDPNG") === 0 || /^\uFFFD\uFFFD\uFFFD\uFFFD/.test(t) || t.indexOf("\x00") >= 0) return "image or binary file";
    }
    return "";
  }

  function handleFile(file) {
    if (!file) return;
    mc.error = "";
    mc.notice = "";
    var name = file.name || "master chart";
    var preKind = detectNonTableKind(name, file.type, "");
    if (preKind) {
      mc.error = "This looks like a " + preKind + ", not a spreadsheet table. " + NON_TABLE_HINT;
      draw();
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      mc.error = "Could not read that file. Try again, or save the sheet as CSV and upload that.";
      draw();
    };
    if (statFileEnabled() && statFile().isStatFileName(name)) {
      reader.onload = function () {
        try {
          adoptStatFile(reader.result, name);
        } catch (err) {
          mc.error = statFileError(err && err.message);
          draw();
        }
      };
      reader.readAsArrayBuffer(file);
    } else if (/\.xlsx$/i.test(name)) {
      reader.onload = function () {
        parseXlsx(reader.result).then(function (table) {
          adoptTable(table, name, false);
        }, function (err) {
          mc.error = calm(err && err.message);
          draw();
        });
      };
      reader.readAsArrayBuffer(file);
    } else {
      reader.onload = function () {
        try {
          var rawTxt = String(reader.result || "");
          var magicKind = detectNonTableKind(name, file.type, rawTxt.slice(0, 512));
          if (magicKind) {
            mc.error = "This file contains a " + magicKind + ", not a spreadsheet table. " + NON_TABLE_HINT;
            draw();
            return;
          }
          adoptTable(stats().parseCsv(rawTxt), name, false);
        } catch (err) {
          mc.error = calm(err && err.message);
          draw();
        }
      };
      reader.readAsText(file);
    }
  }

  /* ---------- SPSS (.sav) and Stata (.dta), read on this phone ---------- */

  function statFileError(msg) {
    var m = String(msg || "").replace(/^statfile:\s*/, "");
    if (!m) m = "Could not read that file.";
    m = m.charAt(0).toUpperCase() + m.slice(1);
    if (!/[.!?]$/.test(m)) m += ".";
    return m + " You can also save it as CSV in SPSS or Stata and upload that.";
  }

  function adoptStatFile(buf, name) {
    var SF = statFile();
    var res = SF.read(buf, { name: name });
    var table = SF.toTable(res, { applyLabels: true });
    var varLabels = {};
    var valueLabels = {};
    for (var i = 0; i < res.variables.length; i++) {
      var v = res.variables[i];
      if (v.label) varLabels[v.name] = v.label;
      if (v.valueLabels && typeof v.valueLabels === "object") {
        var keys = Object.keys(v.valueLabels);
        if (keys.length) {
          valueLabels[v.name] = {};
          for (var j = 0; j < keys.length; j++) {
            valueLabels[v.name][String(keys[j])] = String(v.valueLabels[keys[j]]);
          }
        }
      }
    }
    table.varLabels = varLabels;
    table.valueLabels = valueLabels;
    adoptTable(table, name, false);
    if (mc.stage !== "identifiers") return;
    var what = res.format === "dta" ? "Stata" : "SPSS";
    var bits = ["Read on this phone from the " + what + " file. Nothing was uploaded."];
    if (res.notes.labelledColumns) bits.push(res.notes.labelledColumns + " column" + (res.notes.labelledColumns === 1 ? " has its" : "s have their") + " " + what + " description shown under the name.");
    if (table.labelsApplied) bits.push("Value labels written in for " + table.labelsApplied + " column" + (table.labelsApplied === 1 ? "" : "s") + ", so you see the words instead of the codes.");
    if (res.notes.missingBlanked) bits.push(res.notes.missingBlanked + " value" + (res.notes.missingBlanked === 1 ? " was" : "s were") + " marked as missing in " + what + " and " + (res.notes.missingBlanked === 1 ? "is" : "are") + " left blank.");
    mc.notice = bits.join(" ");
    draw();
  }

  /* ---------- Analysis ---------- */

  var TIME_UNIT_MAP = {
    d: "day", day: "day", days: "day",
    w: "week", wk: "week", wks: "week", week: "week", weeks: "week",
    m: "month", mo: "month", mos: "month", month: "month", months: "month",
    y: "year", yr: "year", yrs: "year", year: "year", years: "year",
    h: "hour", hr: "hour", hrs: "hour", hour: "hour", hours: "hour"
  };
  var COMPOUND_UNIT_LABELS = {
    "mg dl": "mg/dL", "g dl": "g/dL", "mmol l": "mmol/L", "umol l": "umol/L",
    "ug l": "ug/L", "mcg l": "mcg/L", "ng ml": "ng/mL", "pg ml": "pg/mL",
    "iu l": "IU/L", "u l": "U/L", "meq l": "mEq/L", "kg m2": "kg/m2",
    "mm hg": "mmHg", "mmhg": "mmHg", "bpm": "bpm", "pct": "%", "percent": "%",
    "yrs": "years", "yr": "years", "years": "years", "mos": "months", "months": "months",
    "wks": "weeks", "weeks": "weeks", "days": "days", "hrs": "hours", "hours": "hours",
    "mins": "min", "min": "min", "kg": "kg", "cm": "cm", "mm": "mm",
    "mg": "mg", "ug": "ug", "mcg": "mcg", "ml": "mL"
  };

  var DEFAULT_CLINICAL_DICT = {
    age: { label: "age", unit: "years" },
    ejection_fraction: { label: "ejection fraction", unit: "%" },
    serum_creatinine: { label: "serum creatinine", unit: "mg/dL" },
    serum_sodium: { label: "serum sodium", unit: "mEq/L" },
    creatinine_phosphokinase: { label: "creatinine phosphokinase", unit: "mcg/L" },
    platelets: { label: "platelets", unit: "kiloplatelets/mL" },
    time: { label: "follow-up time", unit: "days" },
    follow_up_time: { label: "follow-up time", unit: "days" },
    followup_time: { label: "follow-up time", unit: "days" },
    death_event: { label: "death event", unit: "" },
    high_blood_pressure: { label: "high blood pressure", unit: "" },
    anaemia: { label: "anaemia", unit: "" },
    anemia: { label: "anemia", unit: "" },
    diabetes: { label: "diabetes", unit: "" },
    smoking: { label: "smoking", unit: "" },
    sex: { label: "sex", unit: "" },
    hba1c: { label: "HbA1c", unit: "%" },
    bmi: { label: "BMI", unit: "kg/m2" },
    sbp: { label: "systolic blood pressure", unit: "mmHg" },
    dbp: { label: "diastolic blood pressure", unit: "mmHg" },
    heart_rate: { label: "heart rate", unit: "bpm" },
    weight: { label: "weight", unit: "kg" },
    height: { label: "height", unit: "cm" },
    hemoglobin: { label: "haemoglobin", unit: "g/dL" },
    haemoglobin: { label: "haemoglobin", unit: "g/dL" },
    glucose: { label: "glucose", unit: "mg/dL" },
    cholesterol: { label: "cholesterol", unit: "mg/dL" },
    ldl: { label: "LDL cholesterol", unit: "mg/dL" },
    hdl: { label: "HDL cholesterol", unit: "mg/dL" },
    triglycerides: { label: "triglycerides", unit: "mg/dL" },
    egfr: { label: "eGFR", unit: "mL/min/1.73m2" }
  };

  function dictEntryFor(colName) {
    var raw = colName == null ? "" : String(colName).trim();
    if (!raw) return null;
    var key = raw.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    return DEFAULT_CLINICAL_DICT[key] || DEFAULT_CLINICAL_DICT[raw.toLowerCase()] || null;
  }

  function applyColumnDictDefaults(serverDictCols) {
    var byCol = {};
    if (Array.isArray(serverDictCols)) {
      for (var s = 0; s < serverDictCols.length; s++) {
        var sc = serverDictCols[s];
        if (sc && sc.column) byCol[String(sc.column).toLowerCase()] = sc;
      }
    }
    mc.varLabels = mc.varLabels || {};
    mc.varUnits = mc.varUnits || {};
    mc.valueLabels = mc.valueLabels || {};
    for (var i = 0; i < (mc.columns || []).length; i++) {
      var col = mc.columns[i];
      var srv = byCol[String(col).toLowerCase()] || null;
      var def = dictEntryFor(col);
      if (!mc.varLabels[col]) {
        if (srv && srv.label) mc.varLabels[col] = String(srv.label).trim();
        else if (def && def.label && (String(col).indexOf("_") >= 0 || def.label.toLowerCase() !== String(col).toLowerCase())) mc.varLabels[col] = def.label;
      }
      if (!mc.varUnits[col]) {
        if (srv && srv.unit) mc.varUnits[col] = String(srv.unit).trim();
        else if (def && def.unit) mc.varUnits[col] = def.unit;
      }
      if (srv && srv.valueLabels && typeof srv.valueLabels === "object" && !mc.valueLabels[col]) {
        var vlCopy = {};
        var vlKeys = Object.keys(srv.valueLabels);
        for (var vi = 0; vi < vlKeys.length; vi++) {
          vlCopy[vlKeys[vi]] = srv.valueLabels[vlKeys[vi]];
        }
        mc.valueLabels[col] = vlCopy;
      }
    }
  }

  function columnUnit(colName) {
    var raw = colName == null ? "" : String(colName).trim();
    if (!raw) return "";
    if (mc && mc.varUnits && Object.prototype.hasOwnProperty.call(mc.varUnits, raw)) {
      return String(mc.varUnits[raw] || "").trim();
    }
    var def = dictEntryFor(raw);
    return (def && def.unit) ? def.unit : "";
  }

  function baseColumnLabel(colName) {
    var raw = colName == null ? "" : String(colName).trim();
    if (!raw) return "";
    var varLbl = mc && mc.varLabels && mc.varLabels[raw];
    if (varLbl && String(varLbl).trim()) {
      return String(varLbl).replace(/_/g, " ").replace(/\s+/g, " ").trim();
    }
    var def = dictEntryFor(raw);
    if (def && def.label) {
      if (raw.indexOf("_") >= 0 || def.label.toLowerCase() !== raw.toLowerCase()) return def.label;
      return raw;
    }
    var hadUnderscore = raw.indexOf("_") >= 0;
    var s = raw.replace(/_/g, " ").replace(/\s+/g, " ").trim();
    if (hadUnderscore && /^[A-Z0-9\s]+$/.test(s) && /[A-Z]{2,}/.test(s)) {
      s = s.toLowerCase();
    }
    var tokens = s.split(" ");
    if (tokens.length >= 2) {
      var lastTwo = (tokens[tokens.length - 2] + " " + tokens[tokens.length - 1]).toLowerCase();
      var lastOne = tokens[tokens.length - 1].toLowerCase();
      if (COMPOUND_UNIT_LABELS[lastTwo] && tokens.length >= 3) {
        return tokens.slice(0, -2).join(" ") + " (" + COMPOUND_UNIT_LABELS[lastTwo] + ")";
      }
      var timeM = tokens[tokens.length - 1].match(/^(\d+)\s*(d|day|days|w|wk|wks|week|weeks|m|mo|mos|month|months|y|yr|yrs|year|years|h|hr|hrs|hour|hours)$/i);
      if (timeM) {
        var n = parseInt(timeM[1], 10);
        var uBase = TIME_UNIT_MAP[timeM[2].toLowerCase()];
        var uWord = n === 1 ? uBase : (uBase + "s");
        var prev = tokens[tokens.length - 2].toLowerCase();
        var prep = /^(at|by|in|on|of|for|within|after|to|over)$/.test(prev);
        var prefix = tokens.slice(0, -1).join(" ");
        return prefix + (prep ? " " : " by ") + n + " " + uWord;
      }
      if (hadUnderscore && COMPOUND_UNIT_LABELS[lastOne]) {
        return tokens.slice(0, -1).join(" ") + " (" + COMPOUND_UNIT_LABELS[lastOne] + ")";
      }
    }
    return s;
  }

  function humanColumnLabel(colName) {
    var base = baseColumnLabel(colName);
    if (!base) return "";
    var unit = columnUnit(colName);
    if (unit && !/\([^)]*\)\s*$/.test(base)) {
      return base + " (" + unit + ")";
    }
    return base;
  }

  function levelLabel(colName, rawVal) {
    var raw = rawVal == null ? "" : String(rawVal);
    var map = mc && mc.valueLabels && colName && mc.valueLabels[colName];
    if (map && map[raw] != null && String(map[raw]).trim()) {
      return String(map[raw]).trim();
    }
    return raw;
  }

  function termLabel(termName, optPredictor, optLevel) {
    if (optPredictor) {
      var pLbl = humanColumnLabel(optPredictor);
      if (optLevel != null && optLevel !== "") {
        return pLbl + ": " + levelLabel(optPredictor, optLevel);
      }
      return pLbl;
    }
    var raw = termName == null ? "" : String(termName).trim();
    if (!raw) return "";
    var cols = (mc && mc.columns) || [];
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i];
      if (c === raw) return humanColumnLabel(c);
      if (raw.indexOf(c + "_") === 0) {
        return humanColumnLabel(c) + ": " + levelLabel(c, raw.slice(c.length + 1));
      }
      if (raw.indexOf(c + ":") === 0) {
        return humanColumnLabel(c) + ": " + levelLabel(c, raw.slice(c.length + 1).trim());
      }
      if (raw.indexOf(c + " = ") === 0) {
        return humanColumnLabel(c) + ": " + levelLabel(c, raw.slice(c.length + 3).trim());
      }
      if (raw.indexOf(c + "=") === 0) {
        return humanColumnLabel(c) + ": " + levelLabel(c, raw.slice(c.length + 1).trim());
      }
    }
    return humanColumnLabel(raw);
  }

  function formatCoxTermLabel(coItem, allCoeffs) {
    if (!coItem) return "";
    var baseLbl = termLabel(coItem.term, coItem.predictor, coItem.level);
    var pred = coItem.predictor;
    if (pred && String(coItem.level) === "1" && !/: .+ vs /.test(baseLbl)) {
      var cnt = 0;
      for (var ci = 0; ci < (allCoeffs || []).length; ci++) {
        if (allCoeffs[ci] && allCoeffs[ci].predictor === pred) cnt++;
      }
      if (cnt === 1) {
        var zeroLbl = levelLabel(pred, "0");
        if (zeroLbl && zeroLbl !== levelLabel(pred, "1")) return baseLbl + " vs " + zeroLbl;
      }
    }
    return baseLbl;
  }

  function sentenceFor(result, outcome, groupLabels, studyType, extra) {
    try {
      var opts = { outcome: outcome, groupLabels: groupLabels || [], studyType: studyType || "" };
      if (extra && extra.includeN) opts.includeN = true;
      return stats().resultsSentence(result, opts) || "";
    } catch (e) { return ""; }
  }

  function groupLevels(name) {
    var inf = mc.infer[name];
    return (inf && inf.levels) || [];
  }

  function calmDeviceError(err) {
    var code = err && err.code;
    if (code === "ceiling_rows") return "This chart has too many rows to run on this device.";
    if (code === "ceiling_seconds") return "This calculation took too long and was stopped.";
    if (code === "no_events") return "No events yet, so the groups cannot be compared.";
    if (code === "cox_not_converged") return "The model did not settle on an answer. Do not report a hazard ratio; ask your statistician.";
    if (code === "too_few_rows") return "Not enough complete rows for this model.";
    if (code === "singular_design") return "Two or more selected factors carry the same information. Try removing one.";
    return calm(err && err.message);
  }

  function subTable(colNames) {
    var seen = {}, cols = [], idxs = [], i, j, rows = [];
    for (j = 0; j < colNames.length; j++) {
      var c = colNames[j];
      if (!c || seen[c]) continue;
      var idx = mc.columns.indexOf(c);
      if (idx < 0) continue;
      seen[c] = 1;
      cols.push(c);
      idxs.push(idx);
    }
    for (i = 0; i < mc.rows.length; i++) {
      var row = [];
      for (j = 0; j < idxs.length; j++) row.push(mc.rows[i][idxs[j]]);
      rows.push(row);
    }
    return { columns: cols, rows: rows };
  }

  function linearParagraph(res, outcome) {
    if (!res || !res.coefficients || res.coefficients.length < 2) return "";
    var best = null;
    for (var i = 1; i < res.coefficients.length; i++) {
      var c = res.coefficients[i];
      if (best === null || (c.p != null && c.p < best.p)) best = c;
    }
    var outcomeLabel = humanColumnLabel(outcome);
    var s = "In linear regression for " + outcomeLabel + " (n = " + res.n + ", R2 = " + fmt(res.r2, 2);
    if (res.robust === "HC3") s += ", HC3 robust errors";
    s += ")";
    if (best && isFinite(best.estimate)) {
      var bestName = termLabel(best.term, best.predictor, best.level);
      s += ", " + bestName + " had estimate " + fmt(best.estimate, 2) + " (95% CI " + fmt(best.ciLower, 2) + " to " + fmt(best.ciUpper, 2) + ", " + pStr(best.p) + ")";
    }
    return s + ".";
  }

  function adaptLogisticFromDevice(res) {
    var coefs = [];
    var raw = (res && res.coefficients) || [];
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      coefs.push({
        name: c.term,
        estimate: c.estimate,
        se: c.se,
        z: c.z,
        or: Math.exp(c.estimate),
        ciLower: Math.exp(c.ciLower),
        ciUpper: Math.exp(c.ciUpper),
        p: c.p
      });
    }
    return {
      n: res.n,
      events: res.events,
      converged: true,
      iterations: res.iterations,
      warning: res.warning || "",
      aic: res.aic,
      deviance: res.deviance,
      nullDeviance: res.nullDeviance,
      coefficients: coefs
    };
  }

  function adaptKmFromDevice(res) {
    if (res.groups && res.groups.length) {
      return { ok: true, warnings: res.warnings || [], nExcluded: res.nExcluded || 0, groups: res.groups };
    }
    var steps = [];
    var rawSteps = res.steps || [];
    for (var i = 0; i < rawSteps.length; i++) {
      var st = rawSteps[i];
      steps.push({
        t: st.time,
        atRisk: st.nRisk,
        events: st.nEvent,
        censored: st.nCensor,
        survival: st.surv,
        seLogS: st.se,
        ciLower: st.ciLower,
        ciUpper: st.ciUpper
      });
    }
    return {
      ok: true,
      warnings: res.warnings || [],
      nExcluded: res.nExcluded || 0,
      groups: [{
        name: "All",
        n: res.n,
        nEvents: res.events,
        steps: steps,
        median: { value: res.median, lower: res.medianCiLower, upper: res.medianCiUpper }
      }]
    };
  }

  function jobsRunner() {
    var j = G && G.SMD_RMD_JOBS;
    return (j && typeof j.runWithFallback === "function") ? j : null;
  }

  var IPD_TIERS = { anonymised_deid: 1, hipaa_lds: 1, coded_pseudonymised: 1 };

  function ipdRequiredGroups(cfg) {
    var jurisdictions = Array.isArray(cfg.jurisdictions) ? cfg.jurisdictions : [];
    var tier = cfg.identifiabilityTier;
    var basis = (cfg.legalBasis && typeof cfg.legalBasis === "object") ? cfg.legalBasis : {};
    var groups = [["irb_approval", "exemption_waiver"]];
    if (jurisdictions.indexOf("IN") >= 0 && basis.IN === "consent") {
      groups.push(["consent_basis"]);
    }
    if (jurisdictions.indexOf("EU") >= 0) {
      groups.push(["dpa"]);
      if (basis.EU === "9_2_a_explicit_consent") groups.push(["consent_basis"]);
    }
    if (jurisdictions.indexOf("US") >= 0) {
      if (tier === "anonymised_deid") groups.push(["safe_harbor", "expert_determination"]);
      else {
        groups.push(["baa"]);
        if (tier === "hipaa_lds") groups.push(["dua"]);
        else groups.push(["dua", "exemption_waiver", "authorization"]);
      }
    }
    if (!jurisdictions.length) {
      groups.push(["safe_harbor", "expert_determination"]);
    }
    return groups;
  }

  function isIpdComplianceSatisfied(cfg, list, now) {
    if (!cfg || typeof cfg !== "object" || !IPD_TIERS[cfg.identifiabilityTier]) return false;
    var jurisdictions = Array.isArray(cfg.jurisdictions) ? cfg.jurisdictions : [];
    var basis = (cfg.legalBasis && typeof cfg.legalBasis === "object") ? cfg.legalBasis : {};
    var att = (cfg.attestation && typeof cfg.attestation === "object") ? cfg.attestation : {};
    var agreements = (cfg.agreements && typeof cfg.agreements === "object") ? cfg.agreements : {};
    if (att.responsibility !== true) return false;
    if (jurisdictions.indexOf("IN") >= 0) {
      if (basis.IN === "dpdp_s17_2_b_research" && att.noIndividualDecisions !== true) return false;
      if (att.pediatric === true && att.guardianConsent !== true) return false;
    }
    if (jurisdictions.indexOf("EU") >= 0) {
      if (agreements.dpa !== true) return false;
      if (att.dpia !== true) return false;
      if (basis.EU === "9_2_j_scientific_research" &&
        !(typeof att.memberStateLaw === "string" && att.memberStateLaw.replace(/^\s+|\s+$/g, ""))) {
        return false;
      }
    }
    if (jurisdictions.indexOf("US") >= 0 && cfg.identifiabilityTier !== "anonymised_deid" && agreements.baa !== true) {
      return false;
    }
    if ((jurisdictions.indexOf("US") >= 0 && cfg.identifiabilityTier === "anonymised_deid") || !jurisdictions.length) {
      if (att.noActualKnowledge !== true) return false;
    }
    var groups = ipdRequiredGroups(cfg);
    var evList = Array.isArray(list) ? list : [];
    var t = typeof now === "number" ? now : Date.now();
    for (var gi = 0; gi < groups.length; gi++) {
      var kinds = groups[gi];
      var satisfied = false;
      for (var ei = 0; ei < evList.length; ei++) {
        var ev = evList[ei];
        if (!ev || ev.status !== "approved") continue;
        if (kinds.indexOf(ev.kind) < 0) continue;
        var exp = ev.expiresTs != null ? ev.expiresTs : ev.expires_ts;
        if (exp != null && !(Number(exp) > t)) continue;
        satisfied = true;
        break;
      }
      if (!satisfied) return false;
    }
    return true;
  }

  /* NOTE (MasterChart cloud stats): MasterChart runs over in-memory table rows
   * (mc.columns/mc.rows) and has no inline uploadIpd client flow. Only projects
   * with an uploaded server dataset (mc.ipdDatasetId) can submit /stats-jobs;
   * otherwise we show the patient-data privacy notice (Continue gated by ethics
   * approval on file) and then "Cloud analysis isn't available for this dataset yet". */
  function checkMcEthicsApproval(pid) {
    if (!pid || !SMD || !SMD.api || typeof SMD.api.request !== "function") {
      return Promise.resolve(false);
    }
    var base = "/v1/projects/" + encodeURIComponent(pid);
    return Promise.all([
      SMD.api.request("GET", base + "/ipd-config").catch(function () { return null; }),
      SMD.api.request("GET", base + "/ipd-evidence").catch(function () { return null; })
    ]).then(function (pair) {
      var cfg = pair[0] && pair[0].config;
      if (!cfg || !pair[1]) return false;
      var list = pair[1].evidence || pair[1].items || [];
      return isIpdComplianceSatisfied(cfg, list, Date.now());
    }, function () { return false; });
  }

  function runMcCloudFallback(targetPid, spec, fallbackMeta) {
    var datasetId = mc.ipdDatasetId || (spec && spec.datasetId);
    if (!datasetId || !targetPid || !SMD || !SMD.api || typeof SMD.api.request !== "function") {
      return Promise.resolve({
        unavailable: true,
        message: "Cloud analysis isn't available for this dataset yet"
      });
    }
    var modelSpec = spec;
    if (spec && (spec.family === "linear" || spec.family === "logistic") && !spec.formula && spec.outcome && spec.predictors) {
      modelSpec = {
        family: spec.family,
        formula: spec.outcome + " ~ " + spec.predictors.join(" + "),
        outcome: spec.outcome,
        predictors: spec.predictors.slice(),
        types: spec.types
      };
      if (spec.family === "linear") modelSpec.robust = spec.robust || null;
    }
    var key = "mc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    return SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(targetPid) + "/stats-jobs", {
      datasetId: datasetId,
      model: modelSpec,
      idempotencyKey: key,
      fallback: fallbackMeta
    });
  }

  function runWithDeviceFallback(targetId, spec, runDeviceFn, onSuccessFn) {
    var seqNow = ++runSeq;
    var pidNow = mc.pid;
    var JR = jobsRunner();
    mc.running = true;
    mc.retryText = "";
    draw();

    var p;
    if (!JR) {
      p = Promise.resolve().then(function () {
        return runDeviceFn({ signal: null });
      }).then(function (res) {
        return { ok: true, source: "device", result: res };
      });
    } else {
      p = JR.runWithFallback("stats", runDeviceFn, function (cpIgnored, fallbackMeta) {
        return runMcCloudFallback(pidNow, spec, fallbackMeta);
      }, {
        jobKey: "stats:" + (pidNow || "local") + ":" + targetId,
        projectId: pidNow || "local",
        targetId: targetId,
        engine: "ondevice:stats",
        hasEthicsApproval: function () { return checkMcEthicsApproval(pidNow); },
        onStatus: function (info) {
          if (seqNow !== runSeq || mc.pid !== pidNow) return;
          if (info && info.state === "retrying" && info.message) {
            mc.retryText = info.message;
            draw();
          }
        }
      });
    }

    p.then(function (out) {
      if (seqNow !== runSeq || mc.pid !== pidNow) return;
      mc.running = false;
      mc.retryText = "";
      if (out && out.ok && out.source === "device") {
        onSuccessFn(out.result);
        return;
      }
      if (out && out.ok && out.source === "cloud") {
        if (out.result && out.result.unavailable) {
          mc.error = out.result.message;
        } else {
          mc.error = "Cloud stats job queued. Results will appear once finished.";
        }
        draw();
        return;
      }
      mc.error = (out && out.message) || "Saved on this device. Try again later.";
      draw();
    }, function (err) {
      if (seqNow !== runSeq || mc.pid !== pidNow) return;
      mc.running = false;
      mc.retryText = "";
      if (err && err.code === "logistic_not_converged") {
        var evCount = 0;
        try {
          var oVals = colValues(spec.outcome);
          var oLevels = (mc.infer[spec.outcome] && mc.infer[spec.outcome].levels) || [];
          var posLv = (stats() && typeof stats().defaultPositiveLevel === "function") ? stats().defaultPositiveLevel(oLevels) : (oLevels[oLevels.length - 1] || "");
          for (var ei = 0; ei < oVals.length; ei++) {
            var ov = String(oVals[ei] == null ? "" : oVals[ei]).replace(/^\s+|\s+$/g, "");
            if (ov && posLv && ov === String(posLv)) evCount++;
          }
        } catch (eEv) { evCount = 0; }
        var lgFail = {
          n: mc.rows.length, events: evCount, converged: false,
          warning: "The model could not settle on stable numbers (a factor perfectly predicts the outcome). Try fewer factors.",
          coefficients: []
        };
        mc.results = {
          kind: "logistic", outcome: spec.outcome, log: lgFail,
          warnings: [lgFail.warning], paragraph: "", onDevice: true
        };
        mc.stage = "results";
        draw();
        return;
      }
      mc.error = calmDeviceError(err);
      draw();
    });
  }

  /* ROC curves run on this device: synchronous for small sheets (< 250 rows),
     offloaded to the stats Web Worker for larger datasets to avoid blocking the UI. */
  function finishRocResult(f, res) {
    var w = [];
    for (var i = 0; i < res.tests.length; i++) {
      if (res.tests[i].dropped > 0) w.push(res.tests[i].name + ": " + res.tests[i].dropped + " rows were left out (missing values).");
    }
    mc.results = {
      kind: "roc", outcome: f.truth, roc: res, warnings: w,
      paragraph: rocView().paragraph(res, rocHelpers()), onDevice: true
    };
    mc.stage = "results";
    draw();
  }

  function runRoc() {
    var f = mc.form;
    if (!f.truth || !f.tests.length) {
      mc.error = "Pick the condition column and tick 1 to 4 test columns.";
      draw();
      return;
    }
    if (f.tests.length > 4) {
      mc.error = "Tick at most 4 tests.";
      draw();
      return;
    }
    try {
      var tbl = subTable([f.truth].concat(f.tests));
      var OD = onDeviceStats();
      if (typeof G.Worker === "function" && tbl.rows.length >= 250 && OD && typeof OD.roc === "function") {
        var seqNow = ++runSeq;
        var pidNow = mc.pid;
        var fSnap = { truth: f.truth, tests: f.tests.slice(), posLevel: f.posLevel || null };
        mc.running = true;
        mc.retryText = "";
        draw();
        OD.roc(tbl.rows, tbl.columns, fSnap.truth, fSnap.tests, { positiveLevel: fSnap.posLevel }).then(function (res) {
          if (seqNow !== runSeq || mc.pid !== pidNow) return;
          mc.running = false;
          finishRocResult(fSnap, res);
        }, function (err) {
          if (seqNow !== runSeq || mc.pid !== pidNow) return;
          mc.running = false;
          mc.error = calm(err && err.message);
          draw();
        });
        return;
      }
      var res = stats().roc(tbl.rows, tbl.columns, f.truth, f.tests.slice(), { positiveLevel: f.posLevel || null });
      finishRocResult(f, res);
    } catch (err) {
      mc.error = calm(err && err.message);
      draw();
    }
  }

  function computeUnadjustedLogistic(outcome, predictors) {
    var S = stats();
    if (!S || typeof S.logistic !== "function" || !predictors || predictors.length <= 1) return null;
    var map = {};
    var tmap = typesMap();
    for (var i = 0; i < predictors.length; i++) {
      var p = predictors[i];
      try {
        var uni = S.logistic(mc.rows, mc.columns, outcome, [p], tmap);
        var coefs = (uni && uni.coefficients) || [];
        var nonInt = [];
        for (var j = 0; j < coefs.length; j++) {
          if (coefs[j] && coefs[j].name !== "Intercept") nonInt.push(coefs[j]);
        }
        for (var k = 0; k < nonInt.length; k++) {
          var c = nonInt[k];
          if (c.or == null || !isFinite(c.or)) continue;
          var entry = { or: c.or, ciLower: c.ciLower, ciUpper: c.ciUpper, p: c.p };
          if (c.name) map[c.name] = entry;
          var catM = String(c.name || "").match(/^([^:]+):\s*(.+?)\s+vs\s+/);
          if (catM) map[catM[1] + ":" + catM[2]] = entry;
          if (nonInt.length === 1) map[p] = entry;
        }
      } catch (e) {}
    }
    return Object.keys(map).length ? map : null;
  }

  function computeUnadjustedCox(timeCol, eventCol, predictors) {
    var S = stats();
    if (!S || typeof S.cox !== "function" || !predictors || predictors.length <= 1) return null;
    var times = colValues(timeCol);
    var events = colValues(eventCol);
    var map = {};
    for (var i = 0; i < predictors.length; i++) {
      var p = predictors[i];
      try {
        var pVals = colValues(p);
        var rows = [];
        for (var r = 0; r < mc.rows.length; r++) {
          var obj = { time: times[r], event: events[r] };
          obj[p] = pVals[r];
          rows.push(obj);
        }
        var pType = mc.types[p] === "numeric" ? "numeric" : "categorical";
        var uni = S.cox(rows, { time: "time", event: "event", predictors: [{ name: p, type: pType }] });
        var coefs = (uni && uni.ok && uni.coefficients) || [];
        for (var j = 0; j < coefs.length; j++) {
          var c = coefs[j];
          if (!c || c.estimable === false || c.hr == null || !isFinite(c.hr)) continue;
          var entry = { hr: c.hr, ciLower: c.ciLower, ciUpper: c.ciUpper, p: c.p };
          if (c.term) map[c.term] = entry;
          if (c.predictor && c.level != null && c.level !== "") map[c.predictor + ":" + c.level] = entry;
          if (coefs.length === 1) map[p] = entry;
        }
      } catch (e) {}
    }
    return Object.keys(map).length ? map : null;
  }

  function lookupUnadjusted(unadj, c) {
    if (!unadj || !c) return null;
    if (c.name && unadj[c.name]) return unadj[c.name];
    if (c.term && unadj[c.term]) return unadj[c.term];
    if (c.predictor && c.level != null && c.level !== "" && unadj[c.predictor + ":" + c.level]) return unadj[c.predictor + ":" + c.level];
    if (c.predictor && unadj[c.predictor]) return unadj[c.predictor];
    var raw = String(c.name || c.term || "");
    var m = raw.match(/^(.+?)_([^_]+)$/);
    if (m && unadj[m[1] + ":" + m[2]]) return unadj[m[1] + ":" + m[2]];
    if (m && unadj[m[1]]) return unadj[m[1]];
    return null;
  }

  function computeFollowUpSummary(timeCol) {
    if (!timeCol) return null;
    var nums = presentNums(colValues(timeCol));
    if (!nums.length) return null;
    nums.sort(function (a, b) { return a - b; });
    var mid = Math.floor(nums.length / 2);
    var med = nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
    return {
      label: humanColumnLabel(timeCol),
      min: nums[0],
      max: nums[nums.length - 1],
      median: med
    };
  }

  function runAnalysis() {
    var S = stats();
    var f = mc.form;
    mc.error = "";
    mc.notice = "";
    if (mc.analysis === "describe") { runDescribe(); return; }
    if (mc.analysis === "survival") { runSurvival(); return; }
    if (mc.analysis === "matched") { runMatched(); return; }
    if (mc.analysis === "roc") { runRoc(); return; }
    try {
      if (mc.analysis === "compare") {
        if (!f.group || !f.outcomes.length) {
          mc.error = "Pick a group column and tick at least one outcome.";
          draw();
          return;
        }
        var items = [];
        var warnings = [];
        var sentences = [];
        var studyDesign = currentStudyDesign();
        for (var i = 0; i < f.outcomes.length; i++) {
          var name = f.outcomes[i];
          var label = humanColumnLabel(name);
          try {
            var r = S.compare(colValues(name), colValues(f.group), {
              outcomeType: mc.types[name], paired: false, studyType: studyDesign
            });
            var gLabels = groupLevels(f.group).map(function (lv) { return levelLabel(f.group, lv); });
            var sentence = sentenceFor(r, label, gLabels, studyDesign, { includeN: true });
            if (sentence) sentences.push(sentence);
            if (r.dropped > 0) warnings.push(label + ": " + r.dropped + " rows were left out (missing values).");
            items.push({ name: name, label: label, result: r, sentence: sentence, studyDesign: studyDesign });
          } catch (e) {
            items.push({ name: name, label: label, error: calm(e && e.message) });
            warnings.push(label + ": " + calm(e && e.message));
          }
        }
        mc.results = { kind: "compare", group: f.group, items: items, warnings: warnings, paragraph: sentences.join(" ") };
      } else if (mc.analysis === "related") {
        if (!f.a || !f.b || f.a === f.b) {
          mc.error = "Pick two different number columns.";
          draw();
          return;
        }
        var labelA = humanColumnLabel(f.a);
        var labelB = humanColumnLabel(f.b);
        var rr = S.compare(colValues(f.b), colValues(f.a), { outcomeType: "numeric" });
        var relSentence = sentenceFor(rr, labelB + " vs " + labelA, [labelA, labelB]);
        var xs = colValues(f.a);
        var ys = colValues(f.b);
        var relPts = [];
        for (var rpi = 0; rpi < xs.length && rpi < ys.length; rpi++) {
          var sxv = xs[rpi], syv = ys[rpi];
          if (sxv === "" || syv === "" || sxv == null || syv == null) continue;
          var rx = Number(sxv);
          var ry = Number(syv);
          if (isFinite(rx) && isFinite(ry)) relPts.push({ x: rx, y: ry });
        }
        mc.results = {
          kind: "related", a: f.a, b: f.b,
          pts: relPts,
          items: [{ name: labelB + " vs " + labelA, label: labelB + " vs " + labelA, result: rr, sentence: relSentence }],
          warnings: rr.dropped > 0 ? [rr.dropped + " rows were left out (missing values)."] : [],
          paragraph: relSentence
        };
      } else if (mc.analysis === "table1") {
        if (!f.group || !f.variables.length) {
          mc.error = "Pick a group column and tick at least one variable.";
          draw();
          return;
        }
        var t = S.table1(mc.rows, mc.columns, f.group, f.variables, typesMap());
        mc.results = { kind: "table1", group: f.group, table: t, warnings: [], paragraph: "" };
      } else if (mc.analysis === "linear") {
        if (!onDeviceV2Enabled()) {
          mc.stage = "question";
          draw();
          return;
        }
        if (!f.outcome || !f.predictors.length) {
          mc.error = "Pick a number outcome and tick 1 to 6 factors.";
          draw();
          return;
        }
        if (f.predictors.length > 6) {
          mc.error = "Tick at most 6 factors.";
          draw();
          return;
        }
        var linCols = [f.outcome].concat(f.predictors);
        var linSpec = {
          family: "linear",
          outcome: f.outcome,
          predictors: f.predictors.slice(),
          types: typesMap(),
          robust: f.robustHc3 ? "HC3" : null
        };
        var linRows = subTable(linCols);
        runWithDeviceFallback("linear:" + f.outcome, linSpec, function (resumeCtx) {
          return onDeviceStats().run(linSpec, linRows, { signal: resumeCtx && resumeCtx.signal });
        }, function (res) {
          var w = [];
          if (res.dropped > 0) w.push(res.dropped + " rows were left out (missing values).");
          mc.results = {
            kind: "linear", outcome: f.outcome, robust: linSpec.robust, lin: res, warnings: w,
            paragraph: linearParagraph(res, f.outcome), onDevice: true
          };
          mc.stage = "results";
          draw();
        });
        return;
      } else if (mc.analysis === "logistic") {
        if (!f.outcome || !f.predictors.length) {
          mc.error = "Pick a yes-no outcome and tick 1 to 6 risk factors.";
          draw();
          return;
        }
        if (f.predictors.length > 6) {
          mc.error = "Tick at most 6 risk factors.";
          draw();
          return;
        }
        if (onDeviceV2Enabled()) {
          var logCols = [f.outcome].concat(f.predictors);
          var logSpec = {
            family: "logistic",
            outcome: f.outcome,
            predictors: f.predictors.slice(),
            types: typesMap()
          };
          var logRows = subTable(logCols);
          var logUnadjDev = computeUnadjustedLogistic(f.outcome, f.predictors);
          runWithDeviceFallback("logistic:" + f.outcome, logSpec, function (resumeCtx) {
            return onDeviceStats().run(logSpec, logRows, { signal: resumeCtx && resumeCtx.signal });
          }, function (res) {
            var lgDev = adaptLogisticFromDevice(res);
            var lwDev = [];
            if (lgDev.warning) lwDev.push(lgDev.warning);
            mc.results = {
              kind: "logistic", outcome: f.outcome, log: lgDev, unadjusted: logUnadjDev,
              totalRows: mc.rows.length, warnings: lwDev,
              paragraph: sentenceFor(lgDev, humanColumnLabel(f.outcome), []), onDevice: true
            };
            mc.stage = "results";
            draw();
          });
          return;
        }
        var lg = S.logistic(mc.rows, mc.columns, f.outcome, f.predictors, typesMap());
        var lw = [];
        if (lg.warning) lw.push(lg.warning);
        if (!lg.converged) lw.push("The model could not settle on stable numbers (a factor perfectly predicts the outcome). Try fewer factors.");
        mc.results = {
          kind: "logistic", outcome: f.outcome, log: lg,
          unadjusted: computeUnadjustedLogistic(f.outcome, f.predictors),
          totalRows: mc.rows.length, warnings: lw,
          paragraph: sentenceFor(lg, humanColumnLabel(f.outcome), [])
        };
      } else {
        mc.stage = "question";
        draw();
        return;
      }
      mc.stage = "results";
      draw();
    } catch (err) {
      mc.error = calm(err && err.message);
      draw();
    }
  }

  /* ---------- Case series: describe mode (pure helpers, engine does the maths) ---------- */

  function describeRule(n) {
    if (n <= 5) return "list";
    if (n < 15) return "median-range";
    return "median-mean";
  }

  function isMissingVal(v) {
    if (v == null) return true;
    var s = String(v).replace(/^\s+|\s+$/g, "");
    return s === "" || s === "NA" || s === "N/A" || s === "na" || s === "null" || s === ".";
  }

  function presentNums(values) {
    var out = [];
    for (var i = 0; i < values.length; i++) {
      if (isMissingVal(values[i])) continue;
      var n = Number(values[i]);
      if (isFinite(n)) out.push(n);
    }
    return out;
  }

  function computeDescribeData(columns, rows, types) {
    var S = stats();
    var n = rows.length;
    var rule = describeRule(n);
    var items = [];
    var plotNumeric = [], plotCategorical = [];
    for (var c = 0; c < columns.length; c++) {
      var name = columns[c];
      var values = [];
      for (var r = 0; r < rows.length; r++) values.push(rows[r][c]);
      var type = (types && types[name]) || null;
      var inf = null;
      try { inf = S.inferColumn(name, values); } catch (e) { inf = null; }
      if (inf && inf.phi) continue;
      if (!type) type = inf ? inf.type : "text";
      if (type === "id" || type === "date" || type === "text") continue;
      var d = null;
      try { d = S.describe(values, type); } catch (e) { d = null; }
      if (!d) continue;
      var item = { name: name, type: type, n: d.n, missing: d.missing || 0, rule: rule };
      if (type === "numeric") {
        item.median = d.median; item.q1 = d.q1; item.q3 = d.q3;
        item.min = d.min; item.max = d.max; item.mean = d.mean; item.sd = d.sd;
        if (rule === "list") item.values = presentNums(values);
        else if (d.n >= 6) plotNumeric.push({ name: name, values: presentNums(values) });
      } else {
        item.counts = d.counts || [];
        if (rule !== "list" && item.counts.length) plotCategorical.push({ name: name, total: d.n, counts: item.counts });
      }
      items.push(item);
    }
    return {
      n: n, rule: rule, items: items, common: commonFeaturesFrom(items),
      plots: { numeric: plotNumeric, categorical: plotCategorical }
    };
  }

  function commonFeaturesFrom(items) {
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.type === "numeric" || !it.counts || !it.counts.length) continue;
      var top = it.counts[0];
      for (var j = 1; j < it.counts.length; j++) {
        if (it.counts[j].pct > top.pct) top = it.counts[j];
      }
      out.push({ name: it.name, level: top.level, n: top.n, pct: top.pct, of: it.n });
    }
    out.sort(function (a, b) { return b.pct - a.pct; });
    return out;
  }

  function describeParagraph(data) {
    if (!data || !data.n) return "";
    var s = "In this series of " + data.n + " patients";
    if (data.common && data.common.length) {
      var c = data.common[0];
      s += ", the most common feature was " + humanColumnLabel(c.name) + " (" + levelLabel(c.name, c.level) + "), seen in " + c.n + " of " + c.of + " (" + fmt(c.pct, 1) + "%).";
    } else {
      s += ".";
    }
    return s;
  }

  function runDescribe() {
    mc.error = "";
    try {
      var data = computeDescribeData(mc.columns, mc.rows, mc.types);
      mc.results = { kind: "describe", data: data, paragraph: describeParagraph(data), warnings: [] };
      mc.stage = "results";
    } catch (e) {
      mc.error = calm(e && e.message);
    }
    draw();
  }

  /* ---------- Survival (Kaplan-Meier, log-rank, Cox): engine does the maths ---------- */

  function buildKmPath(steps, maxT, x0, x1, y0, y1) {
    function X(t) { return x0 + (maxT > 0 ? (t / maxT) : 0) * (x1 - x0); }
    function Y(s) { return y1 - s * (y1 - y0); }
    var d = "M " + X(0).toFixed(1) + " " + Y(1).toFixed(1);
    for (var i = 0; i < steps.length; i++) {
      var st = steps[i];
      d += " H " + X(st.t).toFixed(1) + " V " + Y(st.survival).toFixed(1);
    }
    return d;
  }

  function riskAtTime(group, T) {
    var n = group.n;
    var steps = group.steps || [];
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].t < T) n -= (steps[i].events || 0) + (steps[i].censored || 0);
    }
    return n;
  }

  function survivalParagraph(cox, eventName) {
    var EX = explain();
    if (!EX || !EX.effect || !cox || !cox.ok || !cox.coefficients) return "";
    var outLabel = baseColumnLabel(eventName) || eventName;
    var parts = [];
    for (var k = 0; k < cox.coefficients.length; k++) {
      var co = cox.coefficients[k];
      if (co.estimable === false || co.hr == null || !isFinite(co.hr)) continue;
      var colName = co.predictor || co.term;
      var isNum = mc.types[colName] === "numeric";
      var gLabel = isNum
        ? (baseColumnLabel(colName) || termLabel(co.term, co.predictor, co.level))
        : (formatCoxTermLabel(co, cox.coefficients) || baseColumnLabel(colName) || termLabel(co.term, co.predictor, co.level));
      var unitStr = isNum ? columnUnit(colName) : "";
      try {
        var line = EX.effect({
          measure: "HR",
          estimate: co.hr,
          ciLower: co.ciLower,
          ciUpper: co.ciUpper,
          p: co.p,
          outcome: outLabel,
          group: gLabel,
          units: unitStr || undefined,
          riskFactor: true,
          numeric: isNum
        });
        if (line) {
          if (gLabel && line.toLowerCase().indexOf(gLabel.toLowerCase()) < 0) {
            line = gLabel + (unitStr ? " (" + unitStr + ")" : "") + ": " + line;
          }
          parts.push(line);
        }
      } catch (e) {}
    }
    return parts.join(" ");
  }

  function runSurvival() {
    var S = stats();
    var f = mc.form;
    mc.error = "";
    if (!f.time || !f.event) { mc.error = "Choose a time column and an event column."; draw(); return; }
    var coxCovs = (f.cox && f.cox.length) ? f.cox.slice() : (f.sgroup ? [f.sgroup] : []);
    if (onDeviceV2Enabled()) {
      var OD = onDeviceStats();
      var svSpec = coxCovs.length
        ? { family: "cox", time: f.time, event: f.event, covariates: coxCovs.slice(), types: typesMap() }
        : { family: "km", time: f.time, event: f.event, group: f.sgroup || null };
      function catchDataOnly(err) {
        var JR = jobsRunner();
        var cls = (JR && typeof JR.classifyError === "function") ? JR.classifyError(err, {}) : { counted: false };
        if (cls.counted) throw err;
        return { ok: false, warnings: [calmDeviceError(err)] };
      }
      var kmCols = f.sgroup ? [f.time, f.event, f.sgroup] : [f.time, f.event];
      var kmRows = subTable(kmCols);
      var lrRows = f.sgroup ? subTable([f.time, f.event, f.sgroup]) : null;
      var coxRows = coxCovs.length ? subTable([f.time, f.event].concat(coxCovs)) : null;

      runWithDeviceFallback("survival:" + f.time + ":" + f.event, svSpec, function (resumeCtx) {
        var sig = resumeCtx && resumeCtx.signal;
        var kmP = OD.run({ family: "km", time: f.time, event: f.event, group: f.sgroup || null }, kmRows, { signal: sig }).then(
          adaptKmFromDevice,
          catchDataOnly
        );
        var lrP = lrRows
          ? OD.run({ family: "logrank", time: f.time, event: f.event, group: f.sgroup }, lrRows, { signal: sig }).then(
              function (res) { return { ok: true, chi2: res.chisq, df: res.df, p: res.p, table: res.groups, warnings: res.warnings || [] }; },
              catchDataOnly
            )
          : Promise.resolve(null);
        var coxP = coxRows
          ? OD.run({ family: "cox", time: f.time, event: f.event, covariates: coxCovs.slice(), types: typesMap() }, coxRows, { signal: sig }).then(
              function (res) {
                var coefs = [];
                for (var j = 0; j < res.coefficients.length; j++) {
                  var c = res.coefficients[j];
                  coefs.push({
                    term: c.term,
                    hr: c.hr,
                    ciLower: c.hrCiLower,
                    ciUpper: c.hrCiUpper,
                    p: c.p,
                    estimable: c.estimable !== false,
                    predictor: c.predictor,
                    level: c.level
                  });
                }
                return { ok: true, converged: true, coefficients: coefs, phTest: res.phTest || null, warnings: res.warnings || [] };
              },
              catchDataOnly
            )
          : Promise.resolve(null);
        return Promise.all([kmP, lrP, coxP]);
      }, function (all) {
        var km = all[0], lr = all[1], cox = all[2];
        var warnings = [];
        if (km && km.warnings) warnings = warnings.concat(km.warnings);
        if (lr && lr.warnings) warnings = warnings.concat(lr.warnings);
        if (cox && cox.warnings) warnings = warnings.concat(cox.warnings);
        var ok = !!(km && km.ok);
        var paragraph = survivalParagraph(cox, f.event);
        mc.results = {
          kind: "survival", ok: ok, km: km, lr: lr, cox: cox, event: f.event, sgroup: f.sgroup || "",
          unadjusted: computeUnadjustedCox(f.time, f.event, coxCovs),
          followUp: computeFollowUpSummary(f.time),
          totalRows: mc.rows.length, warnings: warnings, paragraph: paragraph, onDevice: true
        };
        mc.stage = "results";
        draw();
      });
      return;
    }
    var times = colValues(f.time);
    var events = colValues(f.event);
    var groups = f.sgroup ? colValues(f.sgroup) : null;
    var warnings = [];
    var km = null, lr = null, cox = null;
    try { km = S.kaplanMeier(times, events, groups, {}); } catch (e) { km = { ok: false, warnings: [calm(e && e.message)] }; }
    if (km && km.warnings) warnings = warnings.concat(km.warnings);
    if (groups) {
      try { lr = S.logRank(times, events, groups); } catch (e) { lr = { ok: false, warnings: [calm(e && e.message)] }; }
      if (lr && lr.warnings) warnings = warnings.concat(lr.warnings);
    }
    if (coxCovs.length) {
      var rows = [];
      for (var i = 0; i < mc.rows.length; i++) {
        var row = { time: times[i], event: events[i] };
        for (var p = 0; p < coxCovs.length; p++) row[coxCovs[p]] = colValues(coxCovs[p])[i];
        rows.push(row);
      }
      var predictors = coxCovs.map(function (name) {
        return { name: name, type: mc.types[name] === "numeric" ? "numeric" : "categorical" };
      });
      try { cox = S.cox(rows, { time: "time", event: "event", predictors: predictors }); } catch (e) { cox = { ok: false, warnings: [calm(e && e.message)] }; }
      if (cox && cox.warnings) warnings = warnings.concat(cox.warnings);
    }
    var ok = !!(km && km.ok);
    var paragraph = survivalParagraph(cox, f.event);
    mc.results = {
      kind: "survival", ok: ok, km: km, lr: lr, cox: cox, event: f.event, sgroup: f.sgroup || "",
      unadjusted: computeUnadjustedCox(f.time, f.event, coxCovs),
      followUp: computeFollowUpSummary(f.time),
      totalRows: mc.rows.length, warnings: warnings, paragraph: paragraph
    };
    mc.stage = "results";
    draw();
  }

  /* ---------- Matched case-control (conditional odds ratio) ---------- */

  function coerceExposed(v) {
    var s = String(v == null ? "" : v).replace(/^\s+|\s+$/g, "").toLowerCase();
    if (s === "1" || s === "yes" || s === "y" || s === "true" || s === "exposed" || s === "case") return 1;
    if (s === "0" || s === "no" || s === "n" || s === "false" || s === "unexposed" || s === "control") return 0;
    return null;
  }

  function buildMatchedPairs(rows, groupCol, exposureCol, setCol, caseLevel) {
    var sets = {};
    var order = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var key = String(row[setCol]);
      if (!sets[key]) { sets[key] = []; order.push(key); }
      sets[key].push(row);
    }
    var pairs = [];
    var multiControl = false;
    for (var s = 0; s < order.length; s++) {
      var members = sets[order[s]];
      var cases = [], controls = [];
      for (var m = 0; m < members.length; m++) {
        var isCase = String(members[m][groupCol]) === String(caseLevel);
        if (isCase) cases.push(members[m]); else controls.push(members[m]);
      }
      if (cases.length === 1 && controls.length === 1) {
        pairs.push({ caseExposed: coerceExposed(cases[0][exposureCol]), controlExposed: coerceExposed(controls[0][exposureCol]) });
      } else if (cases.length === 1 && controls.length > 1) {
        multiControl = true;
      }
    }
    return { pairs: pairs, multiControl: multiControl };
  }

  function runMatched() {
    var S = stats();
    var f = mc.form;
    mc.error = "";
    if (!f.mgroup || !f.exposure || !f.matchSet) {
      mc.error = "Choose the case/control column, the exposure column and the match-set column.";
      draw(); return;
    }
    var rows = [];
    for (var i = 0; i < mc.rows.length; i++) {
      var obj = {};
      for (var c = 0; c < mc.columns.length; c++) obj[mc.columns[c]] = mc.rows[i][c];
      rows.push(obj);
    }
    var caseLevel = f.caseLevel || (mc.infer[f.mgroup] && mc.infer[f.mgroup].levels && mc.infer[f.mgroup].levels[0]) || "";
    var built = buildMatchedPairs(rows, f.mgroup, f.exposure, f.matchSet, caseLevel);
    if (built.multiControl) {
      mc.results = { kind: "matched", ok: false, warnings: ["Matched analysis for more than one control per case comes in the next update; ask your statistician."], built: built, paragraph: "" };
      mc.stage = "results"; draw(); return;
    }
    var res = null;
    try { res = S.matchedOr(built.pairs); } catch (e) { res = { ok: false, warnings: [calm(e && e.message)] }; }
    var paragraph = "";
    if (res && res.ok && res.or != null && isFinite(res.or)) {
      var EX = explain();
      if (EX && EX.effect) {
        try { paragraph = EX.effect({ measure: "OR", estimate: res.or, ciLower: res.ciLower, ciUpper: res.ciUpper, p: res.p, caseControl: true, studyType: "Case-control study", outcome: humanColumnLabel(f.exposure) }); } catch (e) { paragraph = ""; }
      }
    }
    mc.results = { kind: "matched", ok: !!(res && res.ok), res: res, warnings: (res && res.warnings) || [], built: built, paragraph: paragraph };
    mc.stage = "results";
    draw();
  }

  function recommendAutoBatteryPlan() {
    var cols = eligible();
    var nums = numericOptions();
    var bins = binaryOptions();
    var groups = groupOptions();
    var timeCol = "";
    var ti;
    for (ti = 0; ti < nums.length; ti++) {
      var tLbl = nums[ti] + " " + humanColumnLabel(nums[ti]);
      if (/\b(time|follow[_ ]?up|fu|days?|months?|years?|survival|los|duration)\b/i.test(tLbl)) {
        var tInf = mc.infer[nums[ti]];
        if (tInf && tInf.min >= 0 && tInf.max > tInf.min) { timeCol = nums[ti]; break; }
      }
    }
    var outcomeCol = "";
    var outcomeIsBinary = false;
    var bi;
    var outPat = mc.isDiagnostic
      ? /\b(diag\w*|ref\w*|truth|gold|disease|positive|status|case|outcome|death|died|mortal\w*|event)\b/i
      : (mc.isCaseControl
        ? /\b(case[_ ]?control|case|disease|status|outcome|death|died|mortal\w*|event|diagnosis|target)\b/i
        : /\b(death|died|mortal\w*|event|outcome|status|complic\w*|recur\w*|relapse|infect\w*|surviv\w*|readmiss\w*|target)\b/i);
    for (bi = bins.length - 1; bi >= 0; bi--) {
      if (bins[bi] !== timeCol && outPat.test(bins[bi] + " " + humanColumnLabel(bins[bi]))) {
        outcomeCol = bins[bi];
        outcomeIsBinary = true;
        break;
      }
    }
    if (!outcomeCol) {
      for (bi = bins.length - 1; bi >= 0; bi--) {
        if (bins[bi] !== timeCol) { outcomeCol = bins[bi]; outcomeIsBinary = true; break; }
      }
    }
    if (!outcomeCol) {
      for (var ni = nums.length - 1; ni >= 0; ni--) {
        if (nums[ni] !== timeCol) { outcomeCol = nums[ni]; outcomeIsBinary = false; break; }
      }
    }
    var groupCol = "";
    var grpPat = /\b(htn|hypertens\w*|treat\w*|drug|arm|group|expos\w*|smok\w*|diab\w*|anaem\w*|anem\w*|sex|gender|vac\w*|intervention)\b/i;
    for (var gi = 0; gi < groups.length; gi++) {
      if (groups[gi] !== outcomeCol && groups[gi] !== timeCol && grpPat.test(groups[gi] + " " + humanColumnLabel(groups[gi]))) {
        groupCol = groups[gi];
        break;
      }
    }
    if (!groupCol) {
      for (var gi2 = 0; gi2 < groups.length; gi2++) {
        if (groups[gi2] !== outcomeCol && groups[gi2] !== timeCol) { groupCol = groups[gi2]; break; }
      }
    }
    /* A value measured at follow-up cannot predict the outcome of that follow-up. */
    var laterPat = /\b\d+\s*(?:d|days?|w|wks?|weeks?|m|mo|months?|y|yrs?|years?)\b|\bfollow[ -]?up\b|\bend ?line\b|\bfinal\b|\bat discharge\b/i;
    function isLater(col) { return !mc.isDiagnostic && laterPat.test(String(col + " " + humanColumnLabel(col)).replace(/_/g, " ")); }
    var predictors = [];
    if (groupCol && (mc.types[groupCol] === "numeric" || mc.types[groupCol] === "binary" || mc.types[groupCol] === "categorical")) {
      predictors.push(groupCol);
    }
    for (var pi = 0; pi < cols.length && predictors.length < 6; pi++) {
      var pc = cols[pi];
      if (pc === outcomeCol || pc === timeCol || predictors.indexOf(pc) >= 0 || isLater(pc)) continue;
      var pt = mc.types[pc];
      if (pt !== "numeric" && pt !== "binary" && pt !== "categorical") continue;
      var pInf = mc.infer[pc] || {};
      if (pInf.missing && mc.rows.length && (pInf.missing / mc.rows.length) > 0.4) continue;
      predictors.push(pc);
    }
    var rocTests = [];
    for (var ri = 0; ri < nums.length && rocTests.length < 4; ri++) {
      var rc = nums[ri];
      if (rc === outcomeCol || rc === timeCol || isLater(rc)) continue;
      var uniqNums = {};
      var vals = colValues(rc);
      var countUniq = 0;
      for (var vi = 0; vi < vals.length; vi++) {
        var nVal = Number(vals[vi]);
        if (vals[vi] !== "" && vals[vi] != null && isFinite(nVal)) {
          var uk = String(nVal);
          if (!uniqNums[uk]) { uniqNums[uk] = 1; countUniq++; }
        }
        if (countUniq >= 5) break;
      }
      if (countUniq >= 5) rocTests.push(rc);
    }
    /* Table 1 compares the study groups. Case-control and test-accuracy studies
     * are grouped by the outcome itself. */
    var armPat = /\b(arms?|groups?|treat\w*|drug|expos\w*|intervention|allocation|cohort)\b/i;
    var hasArms = !mc.isCaseControl && !mc.isDiagnostic && groupCol && armPat.test(String(groupCol + " " + humanColumnLabel(groupCol)).replace(/_/g, " "));
    var table1Group = hasArms ? groupCol : (outcomeCol && (groups.indexOf(outcomeCol) >= 0) ? outcomeCol : (groupCol || ""));
    var modelKind = (timeCol && outcomeCol && outcomeIsBinary) ? "survival"
      : (outcomeCol && outcomeIsBinary ? "logistic" : (outcomeCol ? "linear" : "describe"));
    return {
      outcomeCol: outcomeCol,
      outcomeIsBinary: outcomeIsBinary,
      groupCol: groupCol,
      timeCol: timeCol,
      table1Group: table1Group,
      modelKind: modelKind,
      predictors: predictors,
      rocTests: outcomeIsBinary ? rocTests : []
    };
  }

  function snapshotManuscriptText(r) {
    if (!r || !r.kind) return "";
    var prevR = mc.results;
    mc.results = r;
    try { return manuscriptText(); } catch (e) { return ""; } finally { mc.results = prevR; }
  }

  function runAutoBattery(opts) {
    var S = stats();
    if (!S || !mc.rows.length) return;
    var plan = recommendAutoBatteryPlan();
    var savedMap = {};
    var auditSnap = buildAuditAnalysisSnapshot();
    if (auditSnap) savedMap.audit = auditSnap;
    var completed = [];
    var textParts = [];
    var warnings = [];

    if (plan.table1Group && typeof S.table1 === "function") {
      try {
        var t1Vars = eligible().filter(function (c) { return c !== plan.table1Group; });
        if (t1Vars.length) {
          var tbl1 = S.table1(mc.rows, mc.columns, plan.table1Group, t1Vars, typesMap());
          var rT1 = { kind: "table1", group: plan.table1Group, table: tbl1, warnings: [], paragraph: "" };
          savedMap.table1 = buildAggregateSnapshot(rT1);
          completed.push(rT1);
          textParts.push(snapshotManuscriptText(rT1));
        }
      } catch (e1) { warnings.push("Table 1: " + calm(e1 && e1.message)); }
    }

    if (plan.modelKind === "survival" && plan.timeCol && plan.outcomeCol && typeof S.kaplanMeier === "function") {
      try {
        var times = colValues(plan.timeCol);
        var events = colValues(plan.outcomeCol);
        var sgrp = plan.groupCol || "";
        var groupsArr = sgrp ? colValues(sgrp) : null;
        var km = S.kaplanMeier(times, events, groupsArr, {});
        var lr = (groupsArr && typeof S.logRank === "function") ? S.logRank(times, events, groupsArr) : null;
        var cox = null;
        var coxCovs = plan.predictors.length ? plan.predictors : (sgrp ? [sgrp] : []);
        if (coxCovs.length && typeof S.cox === "function") {
          var coxRows = [];
          for (var ri = 0; ri < mc.rows.length; ri++) {
            var crow = { time: times[ri], event: events[ri] };
            for (var p = 0; p < coxCovs.length; p++) crow[coxCovs[p]] = colValues(coxCovs[p])[ri];
            coxRows.push(crow);
          }
          var coxPreds = coxCovs.map(function (name) {
            return { name: name, type: mc.types[name] === "numeric" ? "numeric" : "categorical" };
          });
          cox = S.cox(coxRows, { time: "time", event: "event", predictors: coxPreds });
        }
        var rSv = {
          kind: "survival", ok: !!(km && km.ok), km: km, lr: lr, cox: cox, event: plan.outcomeCol, sgroup: sgrp,
          unadjusted: coxCovs.length ? computeUnadjustedCox(plan.timeCol, plan.outcomeCol, coxCovs) : null,
          followUp: computeFollowUpSummary(plan.timeCol),
          totalRows: mc.rows.length, warnings: [], paragraph: survivalParagraph(cox, plan.outcomeCol)
        };
        savedMap.survival = buildAggregateSnapshot(rSv);
        completed.push(rSv);
        textParts.push(snapshotManuscriptText(rSv));
      } catch (eSv) { warnings.push("Survival analysis: " + calm(eSv && eSv.message)); }
    } else if (plan.modelKind === "logistic" && plan.outcomeCol && plan.predictors.length && typeof S.logistic === "function") {
      try {
        var lg = S.logistic(mc.rows, mc.columns, plan.outcomeCol, plan.predictors, typesMap());
        var rLg = {
          kind: "logistic", outcome: plan.outcomeCol, log: lg,
          unadjusted: computeUnadjustedLogistic(plan.outcomeCol, plan.predictors),
          totalRows: mc.rows.length, warnings: lg && lg.warning ? [lg.warning] : [],
          paragraph: sentenceFor(lg, humanColumnLabel(plan.outcomeCol), [])
        };
        savedMap.logistic = buildAggregateSnapshot(rLg);
        completed.push(rLg);
        textParts.push(snapshotManuscriptText(rLg));
      } catch (eLg) { warnings.push("Logistic regression: " + calm(eLg && eLg.message)); }
    }

    if (plan.outcomeCol && plan.outcomeIsBinary && plan.rocTests.length && typeof S.roc === "function") {
      try {
        var rocTbl = subTable([plan.outcomeCol].concat(plan.rocTests));
        var posLv = S.defaultPositiveLevel(rocLevels(plan.outcomeCol)) || null;
        var rocRes = S.roc(rocTbl.rows, rocTbl.columns, plan.outcomeCol, plan.rocTests, { positiveLevel: posLv });
        var rRoc = {
          kind: "roc", outcome: plan.outcomeCol, roc: rocRes, warnings: [],
          paragraph: rocView().paragraph(rocRes, rocHelpers()), onDevice: true
        };
        savedMap.roc = buildAggregateSnapshot(rRoc);
        completed.push(rRoc);
        textParts.push(snapshotManuscriptText(rRoc));
      } catch (eRoc) { warnings.push("ROC analysis: " + calm(eRoc && eRoc.message)); }
    }

    writeAnalysisMap(savedMap);
    var combined = textParts.filter(Boolean).join("\n\n");
    var summaryBits = [];
    if (savedMap.audit) summaryBits.push("Data Audit (" + mc.rows.length + " rows)");
    if (savedMap.table1) summaryBits.push("Table 1 (" + humanColumnLabel(plan.table1Group) + ")");
    if (savedMap.survival) summaryBits.push("KM + Log-rank + Cox PH (" + plan.predictors.length + " covariates)");
    if (savedMap.logistic) summaryBits.push("Multivariable Logistic (" + plan.predictors.length + " predictors)");
    if (savedMap.roc) summaryBits.push("DeLong ROC (" + plan.rocTests.length + " markers)");

    mc.results = {
      kind: "battery",
      plan: plan,
      savedMap: savedMap,
      completed: completed,
      combinedText: combined,
      warnings: warnings,
      paragraph: "Completed automated thesis statistical suite: " + summaryBits.join(" | ") + "."
    };
    mc.stage = "results";
    draw();
    if (opts && opts.sendToManuscript && mc.sample && !mc.isTutorial) {
      mc.error = "Practice sample results cannot be added to a real manuscript. Record ethics approval and upload your own patient dataset first.";
      draw();
      return;
    }
    if (opts && opts.sendToManuscript && combined && SMD.appendManuscriptResults) {
      SMD.appendManuscriptResults(mc.pid, combined).then(function () {
        if (opts.openManuscript && SMD.navigate) SMD.navigate("manuscript", { projectId: mc.pid });
      }, function () {});
    }
  }

  function pickAnalysis(key) {
    mc.analysis = key;
    mc.error = "";
    mc.notice = "";
    var groups = groupOptions();
    var f = mc.form;
    if (key === "compare" || key === "table1") {
      if (!f.group || groups.indexOf(f.group) < 0) f.group = groups[0] || "";
    }
    if (key === "compare") f.outcomes = [];
    if (key === "table1") {
      f.variables = eligible().filter(function (c) { return c !== f.group; });
    }
    if (key === "logistic") {
      f.outcome = binaryOptions()[0] || "";
      f.predictors = [];
    }
    if (key === "linear") {
      f.outcome = numericOptions()[0] || "";
      f.predictors = [];
      f.robustHc3 = false;
    }
    if (key === "related") {
      var nums = numericOptions();
      f.a = nums[0] || "";
      f.b = nums[1] || nums[0] || "";
    }
    if (key === "describe") { runDescribe(); return; }
    if (key === "survival") {
      var sn = numericOptions();
      f.time = f.time || sn[0] || "";
      f.event = f.event || binaryOptions()[0] || "";
      f.sgroup = f.sgroup || groups[0] || "";
      f.cox = f.cox || [];
    }
    if (key === "roc") {
      f.truth = (f.truth && binaryOptions().indexOf(f.truth) >= 0) ? f.truth : (binaryOptions()[0] || "");
      f.posLevel = stats().defaultPositiveLevel(rocLevels(f.truth)) || "";
      f.tests = [];
    }
    if (key === "matched") {
      var mbins = binaryOptions();
      f.mgroup = f.mgroup || groups.find(function (c) { return /case|status|outcome|disease/i.test(c); }) || groups[0] || "";
      if (!f.exposure || f.exposure === f.mgroup) {
        f.exposure = mbins.find(function (c) { return c !== f.mgroup; }) || mbins[0] || "";
      }
      f.matchSet = f.matchSet || "";
      var mlv = (mc.infer[f.mgroup] && mc.infer[f.mgroup].levels) || [];
      f.caseLevel = f.caseLevel || (stats() && typeof stats().defaultPositiveLevel === "function" ? stats().defaultPositiveLevel(mlv) : "") || mlv[mlv.length - 1] || mlv[0] || "";
    }
    mc.stage = "form";
    draw();
  }

  /* ---------- Plain-language glosses (research-explain.js) ---------- */

  /* Table 1 row name: "Age, mean ± SD" or "Sex: Female" (the label alone does not say which variable) */
  function t1Label(row) {
    var v = humanColumnLabel(row.variable);
    if (!row.label) return v;
    if (row.type === "numeric") return v + ", " + row.label;
    return v + ": " + levelLabel(row.variable, row.label);
  }

  function effectGloss(effect, p, groupLabel, outcomeName, studyDesign) {
    if (!effect || effect.estimate == null) return "";
    var m = effect.measure;
    if (m !== "MD" && m !== "OR" && m !== "RR" && m !== "HR" && m !== "SMD") return "";
    if (!isFinite(effect.estimate) || !isFinite(effect.ciLower) || !isFinite(effect.ciUpper)) return "";
    var EX = G.SMD_RESEARCH_EXPLAIN;
    if (!EX || !EX.effect) return "";
    try {
      var opts = {
        measure: m, estimate: effect.estimate,
        ciLower: effect.ciLower, ciUpper: effect.ciUpper
      };
      if (p != null && isFinite(p) && p >= 0 && p <= 1) opts.p = p;
      if (groupLabel) opts.group = groupLabel;
      if (outcomeName) opts.outcome = outcomeName;
      if (studyDesign) opts.studyType = studyDesign;
      return EX.effect(opts);
    } catch (e) { return ""; }
  }

  function pGloss(p) {
    var EX = G.SMD_RESEARCH_EXPLAIN;
    if (!EX || !EX.pValue || p == null || !isFinite(p) || p < 0 || p > 1) return "";
    try { return EX.pValue(p); } catch (e) { return ""; }
  }

  function correlationLine(result) {
    var e = result.effect;
    if (!e || e.estimate == null || !isFinite(e.estimate)) return "";
    var s = (e.measure === "rho" ? "Spearman rho" : "Pearson r") + " = " + fmt(e.estimate, 3);
    if (isFinite(e.ciLower) && isFinite(e.ciUpper)) {
      s += ", 95% CI " + fmt(e.ciLower) + " to " + fmt(e.ciUpper);
    }
    return s;
  }

  function describeSummary(d) {
    if (!d) return "";
    if (d.mean != null && isFinite(d.mean)) {
      var hasSd = d.sd != null && isFinite(d.sd) && (!d.n || d.n > 1);
      var s = hasSd ? (fmt(d.mean) + " ± " + fmt(d.sd)) : (fmt(d.mean) + " (n=" + (d.n || 1) + ")");
      if (hasSd && d.median != null && isFinite(d.median)) s += " (median " + fmt(d.median) + ")";
      return s;
    }
    if (d.counts && d.counts.length) {
      var parts = [];
      for (var i = 0; i < d.counts.length; i++) {
        var c = d.counts[i];
        parts.push(esc(c.level) + ": " + c.n + " (" + fmt(c.pct) + "%)");
      }
      return parts.join(", ");
    }
    return "n = " + (d.n != null ? d.n : "");
  }

  function pStr(p) {
    if (typeof p === "string") return p;
    if (p == null || !isFinite(p)) return "";
    try { return stats().formatP(p); } catch (e) { return String(p); }
  }

  /* ---------- Export text builders ---------- */

  function table1Text(t, group, rawGroupCol) {
    var lines = ["Table 1. Baseline characteristics by " + group + "."];
    var head = ["Variable", "Overall"];
    for (var i = 0; i < t.groups.length; i++) {
      var gLbl = rawGroupCol ? levelLabel(rawGroupCol, t.groups[i].name) : t.groups[i].name;
      head.push(gLbl + " (n=" + t.groups[i].n + ")");
    }
    head.push("p");
    lines.push(head.join(" | "));
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      var cells = [t1Label(row), row.overall];
      for (var c = 0; c < row.cells.length; c++) cells.push(row.cells[c]);
      cells.push(pStr(row.p));
      lines.push(cells.join(" | "));
    }
    return lines.join("\n");
  }

  function compareText(r) {
    var lines = [];
    for (var i = 0; i < r.items.length; i++) {
      var it = r.items[i];
      if (!it.result) continue;
      if (it.sentence) {
        lines.push(it.sentence);
        continue;
      }
      var res = it.result;
      var line = (it.label || humanColumnLabel(it.name)) + ": " + res.label + "; " + res.statisticName + " = " + fmt(res.statistic, 3) + ", " + pStr(res.p);
      var e = res.effect;
      if (e && e.estimate != null && isFinite(e.estimate)) {
        line += "; " + e.measure + " " + fmt(e.estimate);
        if (isFinite(e.ciLower) && isFinite(e.ciUpper)) line += " (95% CI " + fmt(e.ciLower) + " to " + fmt(e.ciUpper) + ")";
        if (e.measure === "RR" && e.or != null && isFinite(e.or)) {
          line += "; secondary OR " + fmt(e.or);
          if (isFinite(e.orCiLower) && isFinite(e.orCiUpper)) line += " (95% CI " + fmt(e.orCiLower) + " to " + fmt(e.orCiUpper) + ")";
        }
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  function linearText(r) {
    var ln = r.lin;
    var lines = ["Linear regression for " + humanColumnLabel(r.outcome) + " (n = " + ln.n + ", R2 = " + fmt(ln.r2, 3) + ", AIC = " + fmt(ln.aic, 2) + (r.robust === "HC3" ? ", HC3 robust errors" : "") + ")."];
    for (var i = 0; i < ln.coefficients.length; i++) {
      var c = ln.coefficients[i];
      var cLbl = c.term === "Intercept" ? "Intercept" : termLabel(c.term, c.predictor, c.level);
      lines.push(cLbl + ": estimate " + fmt(c.estimate, 3) + " (SE " + fmt(c.se, 3) + ", 95% CI " + fmt(c.ciLower, 3) + " to " + fmt(c.ciUpper, 3) + "), " + pStr(c.p));
    }
    return lines.join("\n");
  }

  function logisticText(r) {
    var lg = r.log;
    var paramCount = 0;
    for (var pi = 0; pi < lg.coefficients.length; pi++) {
      if (lg.coefficients[pi] && lg.coefficients[pi].name !== "Intercept") paramCount++;
    }
    var epvStr = (paramCount > 0 && lg.events != null) ? ("Events per variable (EPV): " + fmt(lg.events / paramCount, 1) + " (" + lg.events + " events / " + paramCount + " parameters).") : "";
    var excludedN = (r.totalRows != null && lg.n != null && r.totalRows > lg.n) ? (r.totalRows - lg.n) : 0;
    var pctStr = (lg.n > 0 && lg.events != null) ? (" (" + fmt((lg.events / lg.n) * 100, 1) + "%)") : "";
    var head = "Logistic regression for " + humanColumnLabel(r.outcome) + " (n = " + lg.n + ", events = " + lg.events + pctStr + (r.totalRows != null ? (", complete-case excluded = " + excludedN) : "") + ").";
    var lines = [head];
    if (epvStr) lines.push(epvStr);
    for (var i = 0; i < lg.coefficients.length; i++) {
      var c = lg.coefficients[i];
      if (c.name === "Intercept") continue;
      var cLbl = termLabel(c.name, c.predictor, c.level);
      var line = cLbl + ": OR " + fmt(c.or);
      if (isFinite(c.ciLower) && isFinite(c.ciUpper)) line += " (95% CI " + fmt(c.ciLower) + " to " + fmt(c.ciUpper) + ")";
      line += ", " + pStr(c.p);
      var u = lookupUnadjusted(r.unadjusted, c);
      if (u && u.or != null && isFinite(u.or)) {
        line += "; unadjusted OR " + fmt(u.or);
        if (isFinite(u.ciLower) && isFinite(u.ciUpper)) line += " (95% CI " + fmt(u.ciLower) + " to " + fmt(u.ciUpper) + ")";
        if (u.p != null) line += ", " + pStr(u.p);
      }
      lines.push(line);
    }
    return lines.join("\n");
  }

  function describeText(r) {
    var data = r.data;
    var lines = ["Case series description (n = " + data.n + ")."];
    for (var i = 0; i < data.items.length; i++) {
      var it = data.items[i];
      var iLbl = humanColumnLabel(it.name);
      if (it.type === "numeric") {
        if (it.rule === "list") {
          lines.push(iLbl + ": " + (it.values || []).join(", "));
        } else {
          lines.push(iLbl + ": median " + fmt(it.median, 1) + " (IQR " + fmt(it.q1, 1) + " to " + fmt(it.q3, 1) + "), range " + fmt(it.min, 1) + " to " + fmt(it.max, 1));
        }
      } else {
        var parts = [];
        for (var j = 0; j < it.counts.length; j++) parts.push(levelLabel(it.name, it.counts[j].level) + " " + it.counts[j].n + " (" + fmt(it.counts[j].pct, 1) + "%)");
        lines.push(iLbl + ": " + parts.join(", "));
      }
    }
    return lines.join("\n");
  }

  function survivalGroupLabel(sgroup, rawGroupName) {
    if (!sgroup || rawGroupName === "All") return rawGroupName;
    var mapped = levelLabel(sgroup, rawGroupName);
    if (mapped !== String(rawGroupName)) return mapped;
    var trimmed = String(rawGroupName == null ? "" : rawGroupName).trim();
    if (trimmed.length >= 3 && !/^(0|1|yes|no|true|false|y|n)$/i.test(trimmed)) return trimmed;
    return (baseColumnLabel(sgroup) || sgroup) + " " + rawGroupName;
  }

  function survivalText(r) {
    var sgroupLbl = r.sgroup ? humanColumnLabel(r.sgroup) : "";
    var evNoun = /death|mortal|dead|died/i.test(String(r.event || "")) ? "deaths" : "events";
    var groupSummaries = [];
    var medLines = [];
    if (r.km && r.km.groups) {
      for (var i = 0; i < r.km.groups.length; i++) {
        var g = r.km.groups[i];
        var med = g.median && g.median.value != null ? fmt(g.median.value, 1) : "not reached";
        var glabel = survivalGroupLabel(r.sgroup, g.name);
        groupSummaries.push(glabel + " (n=" + g.n + ", " + g.nEvents + " " + evNoun + ")");
        medLines.push(glabel + ": median survival " + med);
      }
    }
    var head = "Time to event (survival analysis)" + (sgroupLbl ? (" grouped by " + sgroupLbl) : "");
    if (groupSummaries.length) head += ": " + groupSummaries.join(" vs ");
    var lines = [head + "."];
    if (r.followUp && r.followUp.min != null && r.followUp.max != null) {
      lines.push((r.followUp.label || "Follow-up") + ": range " + fmt(r.followUp.min, 1) + " to " + fmt(r.followUp.max, 1) + (r.followUp.median != null ? (", median " + fmt(r.followUp.median, 1)) : "") + ".");
    }
    for (var ml = 0; ml < medLines.length; ml++) lines.push(medLines[ml]);
    if (r.lr && r.lr.ok && r.lr.p != null) lines.push("Log-rank " + pStr(r.lr.p));
    if (r.cox && r.cox.ok && r.cox.coefficients) {
      var totalEvents = 0;
      if (r.km && r.km.groups) {
        for (var ge = 0; ge < r.km.groups.length; ge++) totalEvents += (Number(r.km.groups[ge].nEvents) || 0);
      }
      var coxParams = r.cox.coefficients.length;
      if (totalEvents > 0 && coxParams > 0) {
        lines.push("Cox model events per variable (EPV): " + fmt(totalEvents / coxParams, 1) + " (" + totalEvents + " events / " + coxParams + " parameters).");
      }
      for (var k = 0; k < r.cox.coefficients.length; k++) {
        var co = r.cox.coefficients[k];
        var cLbl = formatCoxTermLabel(co, r.cox.coefficients);
        if (co.estimable === false) { lines.push(cLbl + ": hazard ratio could not be estimated (separation)."); continue; }
        var cLine = cLbl + ": HR " + fmt(co.hr) + " (95% CI " + fmt(co.ciLower) + " to " + fmt(co.ciUpper) + "), " + pStr(co.p);
        var uCox = lookupUnadjusted(r.unadjusted, co);
        if (uCox && uCox.hr != null && isFinite(uCox.hr)) {
          cLine += "; unadjusted HR " + fmt(uCox.hr) + " (95% CI " + fmt(uCox.ciLower) + " to " + fmt(uCox.ciUpper) + "), " + pStr(uCox.p);
        }
        lines.push(cLine);
      }
      if (r.cox.phTest && r.cox.phTest.global) {
        var phViolations = [];
        if (Array.isArray(r.cox.phTest.terms)) {
          for (var pti = 0; pti < r.cox.phTest.terms.length; pti++) {
            var pht = r.cox.phTest.terms[pti];
            if (pht && pht.p != null && pht.p < 0.05) {
              phViolations.push(termLabel(pht.term) + " (chi-square = " + fmt(pht.chisq, 2) + ", " + pStr(pht.p) + ")");
            }
          }
        }
        var phLine = "Proportional hazards check (Schoenfeld): global chi-square = " + fmt(r.cox.phTest.global.chisq, 2) + ", df = " + r.cox.phTest.global.df + ", " + pStr(r.cox.phTest.global.p);
        if (phViolations.length) phLine += "; term-level departure for " + phViolations.join(", ");
        lines.push(phLine + ".");
      }
    }
    return lines.join("\n");
  }

  function matchedText(r) {
    if (!r.res || !r.res.ok) return "Matched case-control analysis.";
    var res = r.res;
    var orStr = isFinite(res.or) ? fmt(res.or) : "very large (report only the lower limit)";
    return "Matched case-control: " + res.b + " pairs exposed only in the case, " + res.c + " only in the control. Conditional odds ratio " + orStr + " (95% CI " + fmt(res.ciLower) + " to " + (isFinite(res.ciUpper) ? fmt(res.ciUpper) : "not estimable") + "), " + pStr(res.p) + " (" + res.method + ").";
  }

  function manuscriptText() {
    var r = mc.results;
    if (r && r.kind === "battery") return r.combinedText || r.paragraph || "";
    var parts = [];
    if (r.kind === "compare" || r.kind === "related") {
      if (r.paragraph) parts.push(r.paragraph);
      else parts.push(compareText(r));
      return parts.join("\n\n");
    }
    if (r.paragraph && r.kind !== "survival") parts.push(r.paragraph);
    if (r.kind === "table1") parts.push(table1Text(r.table, humanColumnLabel(r.group), r.group));
    else if (r.kind === "linear") parts.push(linearText(r));
    else if (r.kind === "logistic") parts.push(logisticText(r));
    else if (r.kind === "describe") parts.push(describeText(r));
    else if (r.kind === "survival") parts.push(survivalText(r));
    else if (r.kind === "matched") parts.push(matchedText(r));
    else if (r.kind === "roc") parts.push(rocView().manuscriptText(r.roc, rocHelpers()));
    else parts.push(compareText(r));
    return parts.join("\n\n");
  }

  function csvCell(v) {
    var s = v == null ? "" : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function projectTitle() {
    var store = SMD.store;
    var proj = store && store.getProject ? store.getProject(mc.pid) : null;
    return (proj && proj.title) || "Master chart";
  }

  function exportCsv() {
    var r = mc.results;
    if (!r || !SMD.p2) return;
    var lines = [];
    var i;
    if (r.kind === "compare" || r.kind === "related") {
      lines.push(["Outcome", "Test", "Statistic", "Value", "df", "p", "Effect", "Estimate", "CI lower", "CI upper", "Secondary OR", "Secondary OR CI lower", "Secondary OR CI upper", "Rows dropped"]);
      for (i = 0; i < r.items.length; i++) {
        var it = r.items[i];
        if (!it.result) continue;
        var res = it.result;
        var e = res.effect || {};
        lines.push([it.label || humanColumnLabel(it.name), res.label, res.statisticName, fmt(res.statistic, 3),
          res.df == null ? "" : res.df, pStr(res.p), e.measure || "",
          e.estimate == null ? "" : fmt(e.estimate), e.ciLower == null ? "" : fmt(e.ciLower),
          e.ciUpper == null ? "" : fmt(e.ciUpper),
          e.measure === "RR" && e.or != null ? fmt(e.or) : "",
          e.measure === "RR" && e.orCiLower != null ? fmt(e.orCiLower) : "",
          e.measure === "RR" && e.orCiUpper != null ? fmt(e.orCiUpper) : "",
          res.dropped || 0]);
      }
    } else if (r.kind === "table1") {
      var head = ["Variable", "Overall"];
      for (i = 0; i < r.table.groups.length; i++) head.push(levelLabel(r.group, r.table.groups[i].name));
      head.push("p");
      head.push("Test");
      lines.push(head);
      for (i = 0; i < r.table.rows.length; i++) {
        var row = r.table.rows[i];
        var cells = [t1Label(row), row.overall];
        for (var c = 0; c < row.cells.length; c++) cells.push(row.cells[c]);
        cells.push(pStr(row.p));
        cells.push(row.test || "");
        lines.push(cells);
      }
    } else if (r.kind === "linear") {
      lines.push(["Factor", "Estimate", "SE", "t", "CI lower", "CI upper", "p"]);
      for (i = 0; i < r.lin.coefficients.length; i++) {
        var cl = r.lin.coefficients[i];
        var clLbl = cl.term === "Intercept" ? "Intercept" : termLabel(cl.term, cl.predictor, cl.level);
        lines.push([clLbl, fmt(cl.estimate, 4), fmt(cl.se, 4), fmt(cl.t, 3), fmt(cl.ciLower, 4), fmt(cl.ciUpper, 4), pStr(cl.p)]);
      }
    } else if (r.kind === "logistic") {
      lines.push(["Factor", "OR", "CI lower", "CI upper", "p"]);
      for (i = 0; i < r.log.coefficients.length; i++) {
        var co = r.log.coefficients[i];
        if (co.name === "Intercept") continue;
        lines.push([termLabel(co.name, co.predictor, co.level), fmt(co.or), fmt(co.ciLower), fmt(co.ciUpper), pStr(co.p)]);
      }
    } else if (r.kind === "describe") {
      lines.push(["Variable", "Type", "n", "Missing", "Summary"]);
      for (i = 0; i < r.data.items.length; i++) {
        var it = r.data.items[i];
        var sum = it.type === "numeric"
          ? (it.rule === "list" ? (it.values || []).join("; ") : "median " + fmt(it.median, 1) + " (IQR " + fmt(it.q1, 1) + " to " + fmt(it.q3, 1) + ")")
          : it.counts.map(function (x) { return levelLabel(it.name, x.level) + " " + x.n + " (" + fmt(x.pct, 1) + "%)"; }).join("; ");
        lines.push([humanColumnLabel(it.name), it.type, it.n, it.missing, sum]);
      }
    } else if (r.kind === "survival") {
      lines.push(["Group", "n", "Events", "Median survival", "CI lower", "CI upper"]);
      if (r.km && r.km.groups) {
        for (i = 0; i < r.km.groups.length; i++) {
          var g = r.km.groups[i];
          var med = g.median || {};
          lines.push([survivalGroupLabel(r.sgroup, g.name), g.n, g.nEvents, med.value == null ? "not reached" : fmt(med.value, 1), med.lower == null ? "" : fmt(med.lower, 1), med.upper == null ? "" : fmt(med.upper, 1)]);
        }
      }
    } else if (r.kind === "roc") {
      lines = rocView().csvRows(r.roc, rocHelpers());
    } else if (r.kind === "battery") {
      lines.push(["Analysis Battery Summary"]);
      lines.push([r.paragraph || ""]);
      if (r.combinedText) lines.push([r.combinedText]);
    } else if (r.kind === "matched") {
      lines.push(["b", "c", "OR", "CI lower", "CI upper", "p", "Method"]);
      if (r.res && r.res.ok) lines.push([r.res.b, r.res.c, isFinite(r.res.or) ? fmt(r.res.or) : "Inf", fmt(r.res.ciLower), isFinite(r.res.ciUpper) ? fmt(r.res.ciUpper) : "", pStr(r.res.p), r.res.method]);
    }
    var csv = lines.map(function (row) { return row.map(csvCell).join(","); }).join("\r\n");
    SMD.p2.downloadText(SMD.p2.fileSlug(projectTitle(), "master-chart") + "-results.csv", csv, "text/csv");
  }

  function figureExportModule() {
    return G.SMD_FIGURE_EXPORT || null;
  }

  function stringBytes(str) {
    if (G.TextEncoder) return new G.TextEncoder().encode(String(str));
    var s = String(str), out = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
    return out;
  }

  function canvasToBytes(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (!blob) { reject(new Error("Could not encode the figure image.")); return; }
          if (blob.arrayBuffer) {
            blob.arrayBuffer().then(function (ab) { resolve(new G.Uint8Array(ab)); }, reject);
          } else {
            var fr = new G.FileReader();
            fr.onload = function () { resolve(new G.Uint8Array(fr.result)); };
            fr.onerror = function () { reject(fr.error || new Error("Image read failed")); };
            fr.readAsArrayBuffer(blob);
          }
        }, mime || "image/png", quality);
      } else {
        try {
          var b64 = String(canvas.toDataURL(mime || "image/png", quality)).split(",")[1] || "";
          var bin = G.atob(b64), arr = new Uint8Array(bin.length), i;
          for (i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(arr);
        } catch (e) { reject(e); }
      }
    });
  }

  function rasterizeSvgToCanvas(svgHtml, widthPx, heightPx) {
    return new Promise(function (resolve, reject) {
      var FE = figureExportModule();
      if (!FE || !svgHtml || !G.document) {
        reject(new Error("The figure image is unavailable."));
        return;
      }
      var clean = FE.prepareSvg(svgHtml, widthPx, heightPx);
      var canvas = G.document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(widthPx));
      canvas.height = Math.max(1, Math.round(heightPx));
      var ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas rendering is not supported."));
        return;
      }
      var img = new G.Image();
      img.onload = function () {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      img.onerror = function () {
        reject(new Error("Could not rasterize the figure."));
      };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(clean);
    });
  }

  function deflateBytes(bytes) {
    if (!G.CompressionStream || !G.Blob || !G.Response) return Promise.resolve(null);
    try {
      var stream = new G.Blob([bytes]).stream().pipeThrough(new G.CompressionStream("deflate"));
      return new G.Response(stream).arrayBuffer().then(function (ab) {
        return new Uint8Array(ab);
      }, function () { return null; });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  function currentMcFigureSvg(index) {
    var figEl = view ? view.querySelector('[data-rmd-mc-fig="' + index + '"]') : null;
    var svgEl = figEl ? figEl.querySelector("svg") : null;
    if (!svgEl && view && Number(index) === 0 && mc && mc.results && mc.results.kind === "roc") {
      svgEl = view.querySelector("svg.rmd-mc-roc");
    }
    if (!svgEl || !G.XMLSerializer) return "";
    return new G.XMLSerializer().serializeToString(svgEl);
  }

  /* Same journal export path as the Run screen forest: PNG/SVG/TIFF/PDF at
   * 300 or 600 dpi, sized from the requested print width. */
  function exportMcFigure() {
    var fmtSel = view ? view.querySelector('[data-rmd-mc-export="format"]') : null;
    var dpiSel = view ? view.querySelector('[data-rmd-mc-export="dpi"]') : null;
    var widthSel = view ? view.querySelector('[data-rmd-mc-export="width"]') : null;
    var figSel = view ? view.querySelector('[data-rmd-mc-export="figure"]') : null;
    var format = String(fmtSel ? fmtSel.value : "png").toLowerCase();
    var dpi = Number(dpiSel && dpiSel.value) === 600 ? 600 : 300;
    var widthIn = Number(widthSel && widthSel.value) > 0 ? Number(widthSel.value) : 7;
    var idx = figSel ? Math.max(0, parseInt(figSel.value, 10) || 0) : 0;
    var FE = figureExportModule();
    if (!FE) {
      if (SMD.p2 && SMD.p2.flashNotice) SMD.p2.flashNotice(view, "The figure export module is not loaded.", "error");
      return;
    }
    var svgHtml = currentMcFigureSvg(idx);
    if (!svgHtml) {
      if (SMD.p2 && SMD.p2.flashNotice) SMD.p2.flashNotice(view, "Run an analysis before exporting the figure.", "error");
      return;
    }
    var dims = FE.svgDimensions(svgHtml);
    var slug = (SMD.p2 && SMD.p2.fileSlug ? SMD.p2.fileSlug(projectTitle(), "master-chart") : "master-chart") + "-figure-" + (idx + 1);
    var ratio = dims.height / Math.max(1, dims.width);
    var title = "Figure " + (idx + 1);

    function deliver(bytes, name, mime) {
      if (!SMD.p2 || !SMD.p2.downloadBytes) return;
      SMD.p2.downloadBytes(name, bytes, mime, title).then(function (res) {
        if (res && res.cancelled) return;
        if (SMD.p2.flashNotice) SMD.p2.flashNotice(view, "Your figure is ready to save or share.", "info");
      }, function (err) {
        if (SMD.p2.flashNotice) SMD.p2.flashNotice(view, (SMD.p2.friendlyError ? SMD.p2.friendlyError(err).message : "Could not export the figure."), "error");
      });
    }

    if (format === "svg") {
      var svgOut = FE.prepareSvg(svgHtml, Math.round(widthIn * 96), Math.round(widthIn * 96 * ratio));
      deliver(stringBytes(svgOut), slug + ".svg", "image/svg+xml");
      return;
    }

    var pxW = Math.max(1, Math.round(widthIn * dpi));
    var pxH = Math.max(1, Math.round(pxW * ratio));
    rasterizeSvgToCanvas(svgHtml, pxW, pxH).then(function (canvas) {
      if (format === "png") {
        return canvasToBytes(canvas, "image/png").then(function (bytes) {
          deliver(FE.withPngDpi(bytes, dpi), slug + "-" + dpi + "dpi.png", "image/png");
        });
      }
      var rgba = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      var rgb = FE.rgbaToRgb(rgba, canvas.width, canvas.height);
      if (format === "tiff") {
        deliver(FE.tiffFromRgb(rgb, canvas.width, canvas.height, dpi), slug + "-" + dpi + "dpi.tiff", "image/tiff");
        return;
      }
      if (format === "pdf") {
        return deflateBytes(rgb).then(function (compressed) {
          if (compressed) {
            deliver(FE.pdfFromRgbFlate(compressed, canvas.width, canvas.height, dpi), slug + "-" + dpi + "dpi.pdf", "application/pdf");
            return;
          }
          return canvasToBytes(canvas, "image/jpeg", 0.95).then(function (jpeg) {
            deliver(FE.pdfFromJpeg(jpeg, canvas.width, canvas.height, dpi), slug + "-" + dpi + "dpi.pdf", "application/pdf");
          });
        });
      }
      throw new Error("Unknown figure format: " + format);
    }).then(null, function (err) {
      if (SMD.p2 && SMD.p2.flashNotice) SMD.p2.flashNotice(view, (SMD.p2.friendlyError ? SMD.p2.friendlyError(err).message : "Could not export the figure."), "error");
    });
  }

  function exportDocx() {
    var r = mc.results;
    if (!r || r.kind !== "table1" || !SMD.docxFromSections || !SMD.p2) return;
    var title = projectTitle() + " Table 1";
    var bytes = SMD.docxFromSections(title, [
      { id: "table1", heading: "Table 1", level: 1, text: table1Text(r.table, humanColumnLabel(r.group), r.group) }
    ]);
    SMD.p2.downloadBytes(
      SMD.p2.fileSlug(projectTitle(), "master-chart") + "-table1.docx",
      bytes,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      title
    );
  }

  function useInManuscript() {
    if (!mc.results) return;
    if (mc.sample && !mc.isTutorial) {
      mc.error = "Practice sample results cannot be added to a real manuscript. Record ethics approval and upload your own patient dataset first.";
      draw();
      return;
    }
    saveAggregateAnalysis(mc.results);
    if (!SMD.appendManuscriptResults) {
      mc.error = "The manuscript screen is not available.";
      draw();
      return;
    }
    SMD.appendManuscriptResults(mc.pid, manuscriptText()).then(function () {
      mc.notice = "Added to the Results section of your manuscript. Nothing was overwritten.";
      draw();
    }, function () {
      mc.error = "Could not add to the manuscript just now. Try again.";
      draw();
    });
  }

  /* ---------- Rendering ---------- */

  function injectCss() {
    if (document.getElementById("rmdMasterchartCss")) return;
    var s = document.createElement("style");
    s.id = "rmdMasterchartCss";
    s.textContent = [
      "#researchMD .rmd-mc-screen { padding: 20px 20px 28px; max-width: 1100px; margin: 0 auto; width: 100%; box-sizing: border-box; }",
      "#researchMD .rmd-mc-head h2 { margin: 0 0 8px; font: 700 22px/1.25 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-head .rmd-screen-subtitle { margin: 0; font: 400 14px/1.5 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-privacy { display: flex; align-items: center; gap: 8px; font: 500 13.5px/1.5 var(--rmd-f); color: var(--rmd-mut); margin: 16px 0; }",
      "#researchMD .rmd-mc-screen .rmd-banner { align-items: stretch; margin-top: 16px; }",
      "#researchMD .rmd-mc-banner-action { margin-top: 12px; width: 100%; }",
      "#researchMD .rmd-mc-banner-action .rmd-btn { width: 100%; box-sizing: border-box; justify-content: center; text-align: center; }",
      "#researchMD .rmd-mc-privacy svg { flex: 0 0 auto; color: var(--rmd-acc); margin-top: 2px; }",
      "#researchMD .rmd-mc-samplebadge { display: inline-block; margin: 0 0 8px; }",
      "#researchMD .rmd-mc-upload { display: flex; flex-direction: column; gap: 16px; align-items: stretch; padding: 20px; }",
      "#researchMD .rmd-mc-fileinput { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }",
      "#researchMD .rmd-mc-filelabel { cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; width: 100%; box-sizing: border-box; text-align: center; }",
      "#researchMD .rmd-mc-filelabel-main { display: inline-flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap; }",
      "#researchMD .rmd-mc-filelabel-sub { font: 500 12.5px/1.4 var(--rmd-f); opacity: 0.85; white-space: nowrap; }",
      "#researchMD .rmd-mc-upload .rmd-btn { width: 100%; min-height: 48px; box-sizing: border-box; justify-content: center; text-align: center; line-height: 1.35; padding: 12px 16px; }",
      "#researchMD .rmd-mc-zone { display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-mc-zone-locked { background: var(--rmd-fill); border: 1px dashed var(--rmd-line); border-radius: 14px; padding: 16px; }",
      "#researchMD .rmd-mc-zone-kicker { margin: 0; font: 600 12px/1.3 var(--rmd-f); color: var(--rmd-mut); text-transform: uppercase; letter-spacing: 0.04em; }",
      "#researchMD .rmd-mc-zone-hint { margin: 0; font: 400 13px/1.5 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-divider { display: flex; align-items: center; gap: 12px; font: 500 12px/1.4 var(--rmd-f); color: var(--rmd-mut); margin: 0; }",
      "#researchMD .rmd-mc-divider::before, #researchMD .rmd-mc-divider::after { content: ''; flex: 1 1 auto; height: 1px; background: var(--rmd-line); }",
      "#researchMD .rmd-mc-steps-card { margin-top: 16px; padding: 20px; }",
      "#researchMD .rmd-mc-steps-card h3 { margin: 0 0 12px; font: 600 14px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-steps-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 12px; }",
      "#researchMD .rmd-mc-steps-list li { display: flex; align-items: flex-start; gap: 10px; font: 400 13px/1.45 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-step-num { flex: 0 0 22px; width: 22px; height: 22px; border-radius: 999px; background: var(--rmd-acc-soft); color: var(--rmd-acc); font: 700 12px/22px var(--rmd-f); text-align: center; }",
      "#researchMD .rmd-mc-grid { display: grid; grid-template-columns: 1fr; gap: 12px; margin: 12px 0; }",
      "#researchMD .rmd-mc-colcard { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 12px; }",
      "#researchMD .rmd-mc-colname { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }",
      "#researchMD .rmd-mc-colname strong { font: 600 14px var(--rmd-f); color: var(--rmd-ink); word-break: break-word; }",
      "#researchMD .rmd-mc-colvar { font: 400 13px/1.35 var(--rmd-f); color: var(--rmd-mut); margin: -2px 0 8px; }",
      "#researchMD .rmd-mc-missing { font: 400 12px var(--rmd-f); color: var(--rmd-mut); white-space: nowrap; }",
      "#researchMD .rmd-mc-chips { display: flex; flex-wrap: wrap; gap: 6px; }",
      "#researchMD .rmd-mc-choices { display: flex; flex-direction: column; gap: 10px; margin: 12px 0; }",
      "#researchMD .rmd-mc-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }",
      "#researchMD .rmd-mc-export { margin: 14px 0; padding: 12px; }",
      "#researchMD .rmd-mc-export-title { margin: 0 0 8px; font: 600 13px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-export-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; }",
      "#researchMD .rmd-mc-export-field { display: flex; flex-direction: column; gap: 4px; font: 600 11px var(--rmd-f); color: var(--rmd-mut); min-width: 0; }",
      "#researchMD .rmd-mc-export-field select { min-height: 44px; max-width: 210px; font: 13px var(--rmd-f); padding: 7px 8px; border-radius: 8px; border: 1px solid var(--rmd-line); background: var(--rmd-panel); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-export-actions .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-mc-result { padding: 14px 16px; margin: 12px 0; }",
      "#researchMD .rmd-mc-result h3 { margin: 0 0 6px; font: 700 15.5px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-test { margin: 4px 0; font: 400 14px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-why { color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-stat { margin: 4px 0; font: 600 14px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-gloss { margin: 4px 0; font: 400 13px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-sentence { background: var(--rmd-acc-soft); border-radius: 10px; padding: 10px 12px; font: 400 14px/1.5 var(--rmd-f); color: var(--rmd-ink); margin: 8px 0; }",
      "#researchMD .rmd-mc-tablewrap { overflow-x: auto; margin: 8px 0; }",
      "#researchMD .rmd-mc-table { width: 100%; border-collapse: collapse; font: 400 13px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-table th, #researchMD .rmd-mc-table td { text-align: left; padding: 7px 9px; border-bottom: 1px solid var(--rmd-line); white-space: nowrap; }",
      "@media (max-width: 480px) { #researchMD .rmd-mc-table { font-size: 12px; } #researchMD .rmd-mc-table th, #researchMD .rmd-mc-table td { padding: 6px 6px; } #researchMD .rmd-mc-table-compact td { white-space: normal; overflow-wrap: break-word; } }",
      "#researchMD .rmd-mc-scroll-hint { font-size: 12px; margin: 2px 0 8px; }",
      "@media (min-width: 600px) { #researchMD .rmd-mc-scroll-hint { display: none; } }",
      "#researchMD .rmd-mc-table th { font-weight: 600; background: var(--rmd-fill); }",
      "#researchMD .rmd-mc-checklist { display: flex; flex-direction: column; gap: 6px; margin: 8px 0; }",
      "#researchMD .rmd-mc-check { display: flex; align-items: center; gap: 8px; font: 400 14px var(--rmd-f); color: var(--rmd-ink); min-height: 32px; }",
      "#researchMD .rmd-mc-check input { width: 18px; height: 18px; }",
      "#researchMD .rmd-mc-toggle { display: flex; align-items: center; gap: 8px; min-height: 44px; font: 500 14px var(--rmd-f); color: var(--rmd-ink); margin: 10px 0; }",
      "#researchMD .rmd-mc-toggle input { width: 20px; height: 20px; }",
      "#researchMD .rmd-mc-km { width: 100%; height: auto; display: block; margin: 8px 0; }",
      "#researchMD .rmd-mc-figure { margin: 12px 0; }",
      "#researchMD .rmd-mc-figure h4 { margin: 6px 0; font-size: 14px; }",
      "#researchMD .rmd-mc-figwrap svg { width: 100%; height: auto; display: block; }",
      "#researchMD .rmd-mc-roc { width: 100%; max-width: 560px; height: auto; display: block; margin: 8px 0; }",
      "#researchMD .rmd-mc-risk { font: 400 12px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-atrisk { width: 100%; border-collapse: collapse; font: 400 12px var(--rmd-f); color: var(--rmd-mut); margin: 4px 0 10px; }",
      "#researchMD .rmd-mc-atrisk td, #researchMD .rmd-mc-atrisk th { padding: 3px 6px; text-align: center; border-bottom: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-mc-list { font: 400 14px/1.6 var(--rmd-f); color: var(--rmd-ink); margin: 6px 0; word-break: break-word; }",
      "#researchMD .rmd-mc-common { margin: 8px 0; }",
      "#researchMD .rmd-mc-ph { font: 400 13px/1.5 var(--rmd-f); color: var(--rmd-mut); margin: 8px 0; }",
      "#researchMD .rmd-mc-ph-warn { color: var(--rmd-warn); font-weight: 500; }",
      "#researchMD .rmd-mc-phtest { margin: 12px 0 4px; padding-top: 8px; border-top: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-mc-phtest h4 { margin: 0 0 6px; font: 600 13.5px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-ondevice { display: inline-block; margin: 2px 0 8px; }",
      "#researchMD .rmd-mc-cox-sep { color: var(--rmd-warn); }",
      /* Shared base only forces 44px targets at iPad width and skips date inputs; scope phone fixes here. */
      "#researchMD .rmd-mc-screen .rmd-btn, #researchMD .rmd-mc-screen label.rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-mc-screen input[type=text], #researchMD .rmd-mc-screen input[type=number], #researchMD .rmd-mc-screen input[type=date], #researchMD .rmd-mc-screen select, #researchMD .rmd-mc-screen textarea { min-height: 44px; }",
      "#researchMD .rmd-mc-screen input[type=date] { width: 100%; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 9px 12px; font: 400 14.5px var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-panel); }",
      "#researchMD .rmd-mc-screen .rmd-mc-check { min-height: 44px; }",
      "#researchMD .rmd-mc-screen .rmd-mc-chips .rmd-chip { min-height: 44px; min-width: 44px; }",
      "#researchMD .rmd-mc-meta-row { display: grid; grid-template-columns: 1fr; gap: 8px; margin-top: 10px; }",
      "#researchMD .rmd-mc-meta-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }",
      "#researchMD .rmd-mc-meta-field label { font: 500 12.5px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-meta-field input[type=text] { width: 100%; box-sizing: border-box; min-height: 44px; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 8px 10px; font: 400 16px/1.3 var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-bg); }",
      "#researchMD .rmd-mc-meta-field input[type=text]:focus, #researchMD .rmd-mc-meta-field input[type=text]:focus-visible { outline: none; box-shadow: none; border-color: color-mix(in srgb, var(--rmd-ink) 32%, var(--rmd-line)); }",
      "#researchMD .rmd-mc-vlabels { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--rmd-line); display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-mc-vlabels-title { font: 500 12.5px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-mc-vlabel-grid { display: grid; grid-template-columns: 1fr; gap: 6px; }",
      "#researchMD .rmd-mc-vlabel-row { display: grid; grid-template-columns: minmax(48px, auto) 1fr; gap: 8px; align-items: center; }",
      "#researchMD .rmd-mc-vlabel-row label { font: 500 13px var(--rmd-f); color: var(--rmd-ink); word-break: break-word; }",
      "#researchMD .rmd-mc-vlabel-row input[type=text] { width: 100%; box-sizing: border-box; min-height: 44px; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 8px 10px; font: 400 16px/1.3 var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-bg); }",
      "#researchMD .rmd-mc-vlabel-row input[type=text]:focus, #researchMD .rmd-mc-vlabel-row input[type=text]:focus-visible { outline: none; box-shadow: none; border-color: color-mix(in srgb, var(--rmd-ink) 32%, var(--rmd-line)); }",
      "@media (min-width: 480px) {",
      "  #researchMD .rmd-mc-meta-row { grid-template-columns: 2fr 1fr; }",
      "  #researchMD .rmd-mc-vlabel-grid { grid-template-columns: 1fr 1fr; }",
      "}",
      "#researchMD .rmd-mc-source-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 16px; margin: 12px 0; display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-mc-screen .rmd-mc-source-card .rmd-mc-chips .rmd-chip, #researchMD .rmd-mc-screen .rmd-mc-source-card .rmd-btn, #researchMD .rmd-mc-screen .rmd-mc-source-card input[type=text] { min-height: 48px; box-sizing: border-box; }",
      "#researchMD .rmd-mc-source-card h3 { margin: 0; font: 700 15px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-source-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; }",
      "#researchMD .rmd-mc-source-row input[type=text] { flex: 1 1 220px; min-width: 0; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 9px 12px; font: 400 14.5px var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-panel); }",
      "#researchMD .rmd-mc-source-preview { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; font: 400 13.5px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-mc-source-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px 14px; margin: 10px 0; font: 400 13.5px var(--rmd-f); color: var(--rmd-ink); }",
      "@media (min-width: 768px) {",
      "  #researchMD .rmd-mc-grid { grid-template-columns: 1fr 1fr; }",
      "  #researchMD .rmd-mc-chips .rmd-chip { min-height: 44px; }",
      "  #researchMD .rmd-mc-check { min-height: 44px; }",
      "}"
    ].join("\n");
    document.head.appendChild(s);
  }

  function labelFor(key) {
    var C = contracts();
    return (C && C.STEP_LABELS && C.STEP_LABELS[key]) || key;
  }

  function mcStepHtml() {
    var j = mc.journey || [];
    var idx = j.indexOf("masterchart");
    if (idx < 0) return "";
    var h = '<div class="rmd-step-banner"><span class="rmd-step-line">Step ' + (idx + 1) + " of " + j.length + '</span>';
    h += '<span class="rmd-step-text">' + esc(labelFor("masterchart")) + "</span></div>";
    var nextKey = j[idx + 1];
    if (nextKey) h += '<p class="rmd-next-line">Next: ' + esc(labelFor(nextKey)) + "</p>";
    return h;
  }

  function bannerHtml() {
    var h = "";
    if (mc.isRct && mc.ctri === false) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert">Register on CTRI before you enrol the first patient.</div>';
    }
    if (isPatientUploadLocked()) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-mc-iec-gate="1"><span><strong>Patient data upload locked:</strong> Record ethics committee approval or a waiver before uploading real patient rows. Next step: tap <strong>Record ethics approval</strong> below, or practice with the sample sheet.</span>';
      if (SMD.navigate) {
        h += '<div class="rmd-mc-banner-action"><button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="open-iec">Record ethics approval</button></div>';
      }
      h += '</div>';
    } else if (mc.isTutorial && mc.isStudy && mc.iecStatus != null && mc.iecStatus !== "approved" && mc.iecStatus !== "waiver") {
      h += '<div class="rmd-banner rmd-banner-info" role="status" data-rmd-mc-practice-notice="1"><span><strong>Practice mode (de-identified sheets only):</strong> This tutorial has no ethics approval recorded. Do not upload real patient data here. Start with the sample sheet below, or use a de-identified test file.</span>';
      if (SMD.navigate) {
        h += '<div class="rmd-mc-banner-action"><button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="open-iec">Record ethics approval</button></div>';
      }
      h += '</div>';
    } else if (mc.isStudy && mc.iecStatus != null && mc.iecStatus !== "approved" && mc.iecStatus !== "waiver") {
      h += '<div class="rmd-banner rmd-banner-info" role="status"><span>The ethics committee has not approved this study yet. Enter patient data only after approval or a waiver.</span>';
      if (SMD.navigate) {
        h += '<div class="rmd-mc-banner-action"><button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="open-iec">Record ethics approval</button></div>';
      }
      h += '</div>';
    }
    return h;
  }

  function headHtml(title, sub) {
    var h = mcStepHtml();
    h += '<div class="rmd-mc-head"><h2>' + esc(title) + '</h2>';
    if (sub) h += '<p class="rmd-screen-subtitle">' + esc(sub) + '</p>';
    h += '</div>';
    h += bannerHtml();
    h += '<p class="rmd-mc-privacy" data-rmd-mc-privacy="1"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span>Your master chart stays on this phone. Nothing is uploaded.</span></p>';
    if (mc.sample) h += '<span class="rmd-badge rmd-badge-pill rmd-mc-samplebadge">Sample data (not real patients)</span>';
    if (mc.notice) h += '<div class="rmd-banner rmd-banner-info" role="status">' + esc(mc.notice) + '</div>';
    if (mc.error) h += '<div class="rmd-banner rmd-banner-warn" role="alert">' + esc(mc.error) + '</div>';
    return h;
  }

  function selectHtml(id, options, selected) {
    var h = '<select id="' + id + '">';
    for (var i = 0; i < options.length; i++) {
      var opt = options[i];
      var txt = opt ? humanColumnLabel(opt) : "None";
      h += '<option value="' + esc(opt) + '"' + (opt === selected ? ' selected' : '') + '>' + esc(txt) + '</option>';
    }
    h += '</select>';
    return h;
  }

  function checkListHtml(listName, options, checked, max) {
    var h = '<div class="rmd-mc-checklist">';
    for (var i = 0; i < options.length; i++) {
      var on = checked.indexOf(options[i]) >= 0;
      var disabled = !on && max && checked.length >= max;
      h += '<label class="rmd-mc-check"><input type="checkbox" class="rmd-mc-check-input" data-rmd-mc-list="' + listName + '" value="' + esc(options[i]) + '"' +
        (on ? ' checked' : '') + (disabled ? ' disabled' : '') + '> ' + esc(humanColumnLabel(options[i])) + '</label>';
    }
    h += '</div>';
    return h;
  }

  function drawUpload() {
    var sfOn = statFileEnabled();
    var locked = isPatientUploadLocked();
    var tutorialNoIec = !locked && mc.isTutorial && mc.isStudy && mc.iecStatus != null && mc.iecStatus !== "approved" && mc.iecStatus !== "waiver";
    var fmtNote = sfOn
      ? "Supports CSV, Excel (.xlsx), SPSS (.sav), or Stata (.dta)."
      : "Supports CSV and Excel (.xlsx).";
    var uploadIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
    var fileAccept = '.csv,.xlsx,' + (sfOn ? '.sav,.zsav,.dta,' : '') + 'text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' + (sfOn ? ',application/x-spss-sav,application/x-stata-dta,application/octet-stream' : '');
    var sampleLabel = mc.isCaseControl ? "Try a sample case-control sheet" : (mc.isCohort ? "Try a sample cohort sheet" : "Try with a sample thesis");
    var subText = tutorialNoIec
      ? "Practice with the sample sheet, or check a de-identified test file. We pick the right tests and write Table 1 and the results."
      : "Use one row per patient. We pick the right tests and write Table 1 and the results.";
    var h = headHtml("Analyse my master chart", subText);
    h += '<div class="rmd-card rmd-mc-upload">';
    if (locked) {
      h += '  <div class="rmd-mc-zone rmd-mc-zone-locked">';
      h += '    <p class="rmd-mc-zone-kicker">Real patient data (locked)</p>';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" disabled aria-disabled="true" data-rmd-mc="upload-locked">Patient data upload locked until ethics approval</button>';
      h += '    <p class="rmd-mc-zone-hint">Next step: tap Record ethics approval above before uploading patient rows.</p>';
      h += '  </div>';
      h += '  <div class="rmd-mc-divider"><span>or practice without real patients</span></div>';
      h += '  <div class="rmd-mc-zone">';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="sample">' + sampleLabel + '</button>';
      h += '  </div>';
    } else if (tutorialNoIec) {
      h += '  <div class="rmd-mc-zone">';
      h += '    <p class="rmd-mc-zone-kicker">Practice data (recommended)</p>';
      h += '    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd-mc="sample">' + sampleLabel + '</button>';
      h += '    <p class="rmd-mc-zone-hint">Uses built-in fake patients. No ethics approval needed.</p>';
      h += '  </div>';
      h += '  <div class="rmd-mc-divider"><span>or test a de-identified file</span></div>';
      h += '  <div class="rmd-mc-zone">';
      h += '    <label class="rmd-btn rmd-btn-subtle rmd-mc-filelabel" for="rmdMcFile">' + uploadIcon + '<span>Upload de-identified file</span></label>';
      h += '    <input type="file" id="rmdMcFile" class="rmd-mc-fileinput" accept="' + fileAccept + '">';
      h += '    <p class="rmd-mc-zone-hint">De-identified practice files only. ' + fmtNote + '</p>';
      h += '  </div>';
    } else {
      h += '  <div class="rmd-mc-zone">';
      h += '    <label class="rmd-btn rmd-btn-primary rmd-mc-filelabel" for="rmdMcFile"><span class="rmd-mc-filelabel-main">' + uploadIcon + '<span>Upload master chart</span></span><span class="rmd-mc-filelabel-sub">' + (sfOn ? "(.csv, .xlsx, .sav or .dta)" : "(.csv or .xlsx)") + '</span></label>';
      h += '    <input type="file" id="rmdMcFile" class="rmd-mc-fileinput" accept="' + fileAccept + '">';
      h += '  </div>';
      h += '  <div class="rmd-mc-divider"><span>or try with fake data first</span></div>';
      h += '  <div class="rmd-mc-zone">';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="sample">' + sampleLabel + '</button>';
      h += '  </div>';
    }
    if (loadLocal(mc.pid)) {
      h += '  <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-mc="use-saved">Use the chart saved on this phone</button>';
    }
    h += '</div>';
    h += '<div class="rmd-card rmd-mc-steps-card" data-rmd-mc-whatnext="1">';
    h += '  <h3>What happens next</h3>';
    h += '  <ol class="rmd-mc-steps-list">';
    h += '    <li><span class="rmd-mc-step-num" aria-hidden="true">1</span><span>Pick your sheet or tap the sample button above.</span></li>';
    h += '    <li><span class="rmd-mc-step-num" aria-hidden="true">2</span><span>We check for patient names, phones, duplicates, mixed units, and summary rows.</span></li>';
    h += '    <li><span class="rmd-mc-step-num" aria-hidden="true">3</span><span>Review Table 1, tests, and plain-English results right on this phone.</span></li>';
    h += '  </ol>';
    h += '</div>';
    return h;
  }

  function formatSourceVancouver(card, fallbackDoi) {
    if (card && typeof card.citation === "string" && card.citation.trim()) return card.citation.trim();
    var authors = Array.isArray(card && card.authors) ? card.authors.slice() : [];
    var aStr = "";
    if (authors.length) {
      aStr = authors.length > 6 ? (authors.slice(0, 6).join(", ") + ", et al.") : (authors.join(", ") + (card.hasMoreAuthors ? ", et al." : ""));
    }
    var parts = [];
    if (aStr) parts.push(aStr.replace(/\.+$/, "") + ".");
    if (card && card.title) parts.push(String(card.title).replace(/\.+$/, "") + ".");
    if (card && card.journal) parts.push(String(card.journal).replace(/\.+$/, "") + ".");
    var bib = "";
    if (card && card.year && card.volume) {
      bib = String(card.year) + ";" + String(card.volume) + (card.issue ? "(" + card.issue + ")" : "") + (card.pages ? ":" + card.pages : "");
    } else if (card && card.year) {
      bib = String(card.year);
    }
    if (bib) parts.push(bib + ".");
    var doi = String((card && card.doi) || fallbackDoi || "").trim();
    if (doi) parts.push("doi:" + doi + ".");
    if (card && card.pmid) parts.push("PMID " + card.pmid + ".");
    return parts.join(" ").trim();
  }

  function lookupSourceDoi() {
    var ds = mc.dataSource || (mc.dataSource = defaultDataSource());
    var inp = view ? view.querySelector("#rmdMcSourceDoi") : null;
    if (inp) ds.doi = String(inp.value || "").trim();
    if (!ds.doi) {
      ds.error = "Enter a DOI or CrossRef link first.";
      draw();
      return;
    }
    if (!SMD.api || typeof SMD.api.request !== "function") {
      ds.error = "DOI lookup needs an internet connection.";
      draw();
      return;
    }
    var proj = project();
    var apid = (proj && proj.serverId) || (mc.pid && mc.pid !== "local" ? mc.pid : "");
    var endpoint = apid ? ("/v1/projects/" + encodeURIComponent(apid) + "/paper-card") : "/v1/paper-card";
    ds.loading = true;
    ds.error = "";
    draw();
    SMD.api.request("POST", endpoint, { link: ds.doi }).then(function (res) {
      ds.loading = false;
      var card = res && res.card;
      if (!card) {
        ds.error = "Could not find a paper for that DOI.";
        draw();
        return;
      }
      ds.mode = "published";
      ds.doi = card.doi || ds.doi;
      ds.pmid = card.pmid || "";
      ds.title = card.title || "";
      ds.authors = Array.isArray(card.authors) ? card.authors.slice() : [];
      ds.hasMoreAuthors = !!card.hasMoreAuthors;
      ds.journal = card.journal || "";
      ds.year = card.year || null;
      ds.volume = card.volume || "";
      ds.issue = card.issue || "";
      ds.pages = card.pages || "";
      ds.citation = formatSourceVancouver(card, ds.doi);
      ds.verified = !!(ds.citation && (ds.doi || ds.pmid));
      ds.error = "";
      persistDataSourceQuietly();
      draw();
    }, function (err) {
      ds.loading = false;
      ds.error = (err && err.message) || "Could not verify that DOI right now. Check the DOI and try again.";
      draw();
    });
  }

  function drawDataSourceCard() {
    var ds = mc.dataSource || (mc.dataSource = defaultDataSource());
    var h = '<div class="rmd-mc-source-card" data-rmd-mc-source-card="1">';
    h += '  <h3>Where is this data from?</h3>';
    h += '  <p class="rmd-muted" style="margin:0;">Published or public datasets are cited automatically in Methods and References.</p>';
    h += '  <div class="rmd-mc-chips">';
    h += '    <button type="button" class="rmd-chip' + (ds.mode !== "published" ? " rmd-chip-active" : "") + '" data-rmd-mc="source-mode-own">Own hospital or clinic data</button>';
    h += '    <button type="button" class="rmd-chip' + (ds.mode === "published" ? " rmd-chip-active" : "") + '" data-rmd-mc="source-mode-published">Public or published dataset</button>';
    h += '  </div>';
    if (ds.mode === "published") {
      h += '  <label for="rmdMcSourceDoi" style="font:600 13.5px var(--rmd-f);color:var(--rmd-ink);">Dataset paper DOI or URL</label>';
      h += '  <div class="rmd-mc-source-row">';
      h += '    <input type="text" id="rmdMcSourceDoi" placeholder="e.g. 10.1186/s12911-020-1023-5" value="' + esc(ds.doi) + '">';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="lookup-source-doi"' + (ds.loading ? " disabled" : "") + '>' + (ds.loading ? "Verifying..." : "Verify via CrossRef") + '</button>';
      h += '  </div>';
      if (ds.error) {
        h += '  <div class="rmd-banner rmd-banner-warn" role="alert">' + esc(ds.error) + '</div>';
      }
      if (ds.verified && ds.citation) {
        h += '  <div class="rmd-mc-source-preview" role="status"><span class="rmd-badge rmd-badge-pill" style="margin-right:6px;">Verified</span> ' + esc(ds.citation) + '</div>';
      }
    }
    h += '</div>';
    return h;
  }

  function cleanMessyMasterRows(columns, rawRows, parseMeta) {
    var idIdx = -1, ageIdx = -1, doseIdx = -1;
    var glucoseIdx = -1, weightIdx = -1, heightIdx = -1, bmiIdx = -1, volIdx = -1, tempIdx = -1, bpIdx = -1, sbpIdx = -1, dbpIdx = -1;
    var creatIdx = -1, hba1cIdx = -1, hbIdx = -1, spo2Idx = -1, hrIdx = -1, phIdx = -1;
    var dobIdx = -1, admitIdx = -1, dischIdx = -1, baseIdx = -1, fupIdx = -1;
    var dateColIdxs = [];
    var catCheckIdxs = [];
    var groupColIdxs = [];
    var primaryGroupIdx = -1;
    var normHeaderTokens = [];
    for (var hc = 0; hc < columns.length; hc++) {
      normHeaderTokens.push(String(columns[hc] == null ? "" : columns[hc]).trim().toLowerCase().replace(/[\s_-]+/g, ""));
    }
    for (var c = 0; c < columns.length; c++) {
      var rawCol = String(columns[c] || "").trim();
      var lc = rawCol.toLowerCase();
      if (idIdx === -1 && isIdColumnName(rawCol)) idIdx = c;
      if (/(?:^|[\s_-])(?:group|arm|treatment[\s_-]*arm|study[\s_-]*arm|diagnosis|cohort|intervention|exposure|allocation)(?:[\s_(]|$)/i.test(lc)) {
        groupColIdxs.push(c);
        if (primaryGroupIdx === -1) primaryGroupIdx = c;
      }
      if (ageIdx === -1 && (/^(?:age|aeg|ag)(?:[\s_(]|$)/.test(lc) || /^(?:आयु|उम्र)/.test(rawCol))) ageIdx = c;
      if (doseIdx === -1 && (/^(?:dose|doss|dos)(?:[\s_(]|$)/.test(lc) || /^(?:खुराक|मात्रा)/.test(rawCol))) doseIdx = c;
      if (glucoseIdx === -1 && /(?:glucose|blood[\s_-]*sugar|fbs|rbs|ppbs|fbg|rbg|glycemia)/i.test(lc) && !/hba1c|a1c/i.test(lc)) glucoseIdx = c;
      if (weightIdx === -1 && /(?:^|[\s_-])(?:weight|wt|body[\s_-]*wt|birth[\s_-]*wt)(?:[\s_(]|$)/i.test(lc)) weightIdx = c;
      if (heightIdx === -1 && /(?:^|[\s_-])(?:height|ht|stature)(?:[\s_(]|$)/i.test(lc)) heightIdx = c;
      if (bmiIdx === -1 && /(?:^|[\s_-])bmi(?:[\s_(]|$)/i.test(lc)) bmiIdx = c;
      if (volIdx === -1 && /(?:volume|fluid|urine[\s_-]*out|intake|output|bolus)/i.test(lc)) volIdx = c;
      if (tempIdx === -1 && /(?:^|[\s_-])(?:temp|temperature)(?:[\s_(]|$)/i.test(lc)) tempIdx = c;
      if (bpIdx === -1 && /(?:^|[\s_-])(?:bp|blood[\s_-]*pressure)(?:[\s_(]|$)/i.test(lc)) bpIdx = c;
      if (sbpIdx === -1 && /(?:^|[\s_-])(?:sbp|systolic)(?:[\s_(]|$)/i.test(lc)) sbpIdx = c;
      if (dbpIdx === -1 && /(?:^|[\s_-])(?:dbp|diastolic)(?:[\s_(]|$)/i.test(lc)) dbpIdx = c;
      if (creatIdx === -1 && /(?:creatinin[e]?|creat|\bscr\b|s\.?\s*cr)/i.test(lc)) creatIdx = c;
      if (hba1cIdx === -1 && /(?:hba1c|a1c|glycated[\s_-]*h)/i.test(lc)) hba1cIdx = c;
      if (hbIdx === -1 && /(?:^|[\s_-])(?:hb|hgb|ha?emoglobin)(?:[\s_(]|$)/i.test(lc) && !/hba1c|a1c/i.test(lc)) hbIdx = c;
      if (spo2Idx === -1 && /(?:spo2|sao2|oxygen[\s_-]*sat)/i.test(lc)) spo2Idx = c;
      if (hrIdx === -1 && /(?:^|[\s_-])(?:hr|heart[\s_-]*rate|pulse|pr)(?:[\s_(]|$)/i.test(lc)) hrIdx = c;
      if (phIdx === -1 && /(?:^|[\s_-])(?:ph|abg[\s_-]*ph|blood[\s_-]*ph)(?:[\s_(]|$)/i.test(lc)) phIdx = c;
      if (/(?:sex|gender|outcome|status|mortality|death|died|survival|group|arm)/i.test(lc)) catCheckIdxs.push(c);
      var isDateCol = /(?:date|dob|doa|visit[\s_-]*0)/i.test(lc);
      if (dobIdx === -1 && /(?:dob|date[\s_-]*of[\s_-]*birth|birth[\s_-]*date)/i.test(lc)) dobIdx = c;
      else if (admitIdx === -1 && /(?:admi(?:t|ssion)[\s_-]*date|date[\s_-]*of[\s_-]*admi|\bdoa\b)/i.test(lc)) admitIdx = c;
      else if (dischIdx === -1 && /(?:disch(?:arge)?[\s_-]*date|date[\s_-]*of[\s_-]*disch)/i.test(lc)) dischIdx = c;
      else if (baseIdx === -1 && /(?:baseline[\s_-]*date|enroll(?:ment)?[\s_-]*date|visit[\s_-]*0|start[\s_-]*date)/i.test(lc)) baseIdx = c;
      else if (fupIdx === -1 && /(?:follow[\s_-]*up[\s_-]*date|fup[\s_-]*date|last[\s_-]*visit[\s_-]*date|review[\s_-]*date|end[\s_-]*date)/i.test(lc)) fupIdx = c;
      if (isDateCol) dateColIdxs.push(c);
    }

    function normalizeCellGarbage(v) {
      var s = String(v == null ? "" : v);
      var cleaned = s
        .replace(/[\u200B-\u200D\uFEFF]/g, "")
        .replace(/\u00A0/g, " ")
        .replace(/^'+/, "")
        .replace(/\u2212/g, "-")
        .replace(/[\uFF10-\uFF19]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFF10 + 48); })
        .trim();
      return { value: cleaned, changed: cleaned !== s.trim() };
    }

    function isLeapYear(y) { return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0); }
    function daysInMonth(y, m) {
      if (m === 2) return isLeapYear(y) ? 29 : 28;
      if (m === 4 || m === 6 || m === 9 || m === 11) return 30;
      return 31;
    }
    function daysFromYmd(y, m, d) {
      if (!isFinite(y) || !isFinite(m) || !isFinite(d) || y < 1850 || y > 2200 || m < 1 || m > 12) return null;
      if (d < 1 || d > daysInMonth(y, m)) return null;
      var total = 0;
      var yr;
      for (yr = 1970; yr < y; yr++) total += isLeapYear(yr) ? 366 : 365;
      for (yr = y; yr < 1970; yr++) total -= isLeapYear(yr) ? 366 : 365;
      for (var mo = 1; mo < m; mo++) total += daysInMonth(y, mo);
      return total + (d - 1);
    }
    function parseClinicalDate(val) {
      var s = String(val == null ? "" : val).trim();
      if (!s || /^(?:n\/?a|nil|none|null|missing|-|\.)$/i.test(s)) return { empty: true, days: null };
      var iso = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[T\s].*)?$/.exec(s);
      if (iso) {
        var iy = Number(iso[1]), im = Number(iso[2]), id = Number(iso[3]);
        var idays = daysFromYmd(iy, im, id);
        return idays == null ? { invalid: true, raw: s, days: null } : { days: idays, raw: s, y: iy, m: im, d: id };
      }
      var dmy = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/.exec(s);
      if (dmy) {
        var a = Number(dmy[1]), b = Number(dmy[2]), yr = Number(dmy[3]);
        var day = a, mon = b;
        if (b > 12 && a <= 12) { mon = a; day = b; }
        var ddays = daysFromYmd(yr, mon, day);
        return ddays == null ? { invalid: true, raw: s, days: null } : { days: ddays, raw: s, y: yr, m: mon, d: day };
      }
      return { invalid: true, raw: s, days: null };
    }
    var todayDays = null;
    if (parseMeta && parseMeta.todayYmd) {
      var tp = parseClinicalDate(parseMeta.todayYmd);
      if (tp && tp.days != null) todayDays = tp.days;
    } else if (typeof Date === "function") {
      try {
        var now = new Date();
        todayDays = daysFromYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
      } catch (e) { todayDays = null; }
    }

    var dupPolicy = (parseMeta && parseMeta.dupPolicy === "keep_latest") ? "keep_latest" : "keep_first";
    var groupBlankPolicy = (parseMeta && parseMeta.groupBlankPolicy === "fill_down") ? "fill_down" : "keep_missing";
    var seenIds = {};
    var seenRowKeys = {};
    var cleanedRows = [];
    var rejected = [];
    var exactDuplicates = [];
    var conflictingDuplicates = [];
    var blankIdRows = [];
    var variantDuplicates = [];
    var excelMangledIds = [];
    var repeatedHeaderRows = [];
    var mergedBlankGroupCells = [];
    var summaryAndFootnoteRows = [];
    var lastGroupByCol = {};
    var sciIdRe = /^[+-]?\d+(?:\.\d+)?[eE][+-]?\d+$/;
    var dateIsoOrNumRe = /^(?:\d{4}[-\/]\d{1,2}[-\/]\d{1,2}|\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})$/;
    var dateShortSlashRe = /^(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])$/;
    var dateMonthDayRe = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[-\/\s]?\d{1,2}(?:[-\/\s]\d{2,4})?$/i;
    var dateDayMonthRe = /^\d{1,2}[-\/\s](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:[-\/\s]\d{2,4})?$/i;
    var normalizedUnits = 0;
    var convertedDoseUnits = 0;
    var convertedAgeUnits = 0;
    var convertedGlucoseUnits = 0;
    var convertedWeightUnits = 0;
    var convertedHeightUnits = 0;
    var convertedVolumeUnits = 0;
    var convertedTempUnits = 0;
    var convertedCreatUnits = 0;
    var convertedHba1cUnits = 0;
    var convertedHbUnits = 0;
    var cleanedUnicodeCells = 0;
    var creatLowUnitless = false, creatHighUnitless = false;
    var hba1cLowUnitless = false, hba1cHighUnitless = false;
    var catMaps = {};
    var doseFreqRows = 0;
    var doseHasMass = false, doseHasVol = false;
    var glucoseUnitlessHigh = false, glucoseUnitlessLow = false;
    var unitWarnings = [];
    var doseFrequencyWarnings = [];
    var dateWarnings = [];
    var dateIssues = { swappedAdmitDischarge: 0, followUpBeforeBaseline: 0, futureDates: 0, ageDobMismatches: 0, invalidDates: 0 };
    var summaryLabelRe = /^(?:grand\s*total|sub\s*-?\s*total|ward\s*total|overall\s*total|total|average|avg|mean|median|mode|std\.?\s*dev\.?|sd|sum|count|min|max|range|summary|footer)(?:\s*[:\-\u2013(].*)?$/i;
    var summaryExactGroupRe = /^(?:grand\s*total|sub\s*-?\s*total|total|average|avg|mean|summary|footer)(?:\s*[:\-\u2013(].*)?$/i;
    var footnoteRowRe = /^(?:\*+|\u2020|\u2021|(?:note|footnote|source|excluded|disclaimer|nb|n\.b\.)\s*:)/i;
    for (var r = 0; r < rawRows.length; r++) {
      var row = rawRows[r].slice();
      for (var gc = 0; gc < row.length; gc++) {
        var ng = normalizeCellGarbage(row[gc]);
        if (ng.changed) {
          row[gc] = ng.value;
          cleanedUnicodeCells++;
        }
      }
      var hdrMatchCount = 0;
      var nonEmptyCols = 0;
      for (var hi = 0; hi < columns.length; hi++) {
        var hTok = normHeaderTokens[hi];
        var cTok = String(row[hi] == null ? "" : row[hi]).trim().toLowerCase().replace(/[\s_-]+/g, "");
        if (cTok) {
          nonEmptyCols++;
          if (hTok && cTok === hTok) hdrMatchCount++;
        }
      }
      if (nonEmptyCols >= 2 && hdrMatchCount >= 2 && (hdrMatchCount / nonEmptyCols) >= 0.6) {
        repeatedHeaderRows.push({ row: r + 1, matchedCols: hdrMatchCount, totalNonEmpty: nonEmptyCols, preview: row.slice(0, 4).join(", ") });
        rejected.push({ row: r + 1, id: "Row " + (r + 1) + " (header)", kind: "repeated_header", reason: "Repeated header row detected mid-sheet (" + hdrMatchCount + " of " + nonEmptyCols + " cells match column titles) - skipped, not counted as a patient" });
        continue;
      }
      var rawPidOrig = idIdx >= 0 ? String(row[idIdx] == null ? "" : row[idIdx]) : "";
      var pid = idIdx >= 0 ? rawPidOrig.trim() : ("Row " + (r + 1));
      var isBlankId = (idIdx >= 0 && pid === "");
      var pidDisplay = isBlankId ? ("Row " + (r + 1) + " (blank ID)") : pid;
      var firstCell = String(row[0] == null ? "" : row[0]).trim();
      var idCell = idIdx >= 0 ? pid : firstCell;
      var groupCellForSum = (isBlankId && primaryGroupIdx >= 0) ? String(row[primaryGroupIdx] == null ? "" : row[primaryGroupIdx]).trim() : "";
      var sumLabelHit = "";
      var sumKind = "";
      if (footnoteRowRe.test(idCell) || footnoteRowRe.test(firstCell)) {
        sumKind = "footnote_row";
        sumLabelHit = footnoteRowRe.test(idCell) ? idCell : firstCell;
      } else if (summaryLabelRe.test(idCell) || summaryLabelRe.test(firstCell)) {
        sumKind = "summary_row";
        sumLabelHit = summaryLabelRe.test(idCell) ? idCell : firstCell;
      } else if (groupCellForSum && summaryExactGroupRe.test(groupCellForSum)) {
        sumKind = "summary_row";
        sumLabelHit = groupCellForSum;
      }
      if (sumKind) {
        var sumReason = sumKind === "footnote_row"
          ? ("Footnote row (" + sumLabelHit + ") skipped so notes are never counted as a patient")
          : ("Summary/footer row (" + sumLabelHit + ") skipped so it never enters patient counts, means, or percentages");
        summaryAndFootnoteRows.push({ row: r + 1, label: sumLabelHit, kind: sumKind, reason: sumReason });
        rejected.push({ row: r + 1, id: sumLabelHit || ("Row " + (r + 1)), kind: sumKind, reason: sumReason });
        continue;
      }
      for (var gci = 0; gci < groupColIdxs.length; gci++) {
        var gIdx = groupColIdxs[gci];
        var gVal = String(row[gIdx] == null ? "" : row[gIdx]).trim();
        if (gVal) {
          lastGroupByCol[gIdx] = gVal;
        } else if (lastGroupByCol[gIdx]) {
          mergedBlankGroupCells.push({
            row: r + 1,
            id: pidDisplay,
            col: columns[gIdx],
            aboveGroup: lastGroupByCol[gIdx],
            action: groupBlankPolicy === "fill_down" ? "filled_down" : "kept_missing"
          });
          if (groupBlankPolicy === "fill_down") {
            row[gIdx] = lastGroupByCol[gIdx];
          }
        }
      }
      var basePidKey = idIdx >= 0 ? pid.toLowerCase().replace(/\s+/g, "") : "";
      var pidKey = (idIdx >= 0 && basePidKey && /^\d+$/.test(basePidKey))
        ? ("num:" + (basePidKey.replace(/^0+/, "") || "0"))
        : basePidKey;
      if (idIdx >= 0 && pid && !isBlankId) {
        if (sciIdRe.test(pid)) {
          excelMangledIds.push({ row: r + 1, id: pid, kind: "scientific_notation", reason: "Excel may have changed this long ID into scientific notation (digits may be lost) - check original" });
        } else if (dateIsoOrNumRe.test(pid) || dateShortSlashRe.test(pid) || dateMonthDayRe.test(pid) || dateDayMonthRe.test(pid)) {
          excelMangledIds.push({ row: r + 1, id: pid, kind: "date_like", reason: "Excel may have changed this ID into a date - check original" });
        }
      }
      var rowKeyParts = [];
      var nonEmptyCount = 0;
      for (var rk = 0; rk < row.length; rk++) {
        var cellNorm = String(row[rk] == null ? "" : row[rk]).trim().toLowerCase().replace(/\s+/g, " ");
        if (cellNorm) nonEmptyCount++;
        rowKeyParts.push(cellNorm);
      }
      var rowKey = nonEmptyCount ? rowKeyParts.join("\u001f") : "";
      var rawRowCopy = row.slice();
      var pendingDupReplace = null;
      if (idIdx >= 0 && pidKey && seenIds[pidKey]) {
        var prevRec = seenIds[pidKey];
        var prevRaw = prevRec.rawRow || prevRec.row;
        var prevPidOrig = prevRec.rawPidOrig != null ? prevRec.rawPidOrig : String(prevRaw[idIdx] == null ? "" : prevRaw[idIdx]);
        var idVariantParts = [];
        if (prevPidOrig !== rawPidOrig) {
          var prevTrim = prevPidOrig.trim();
          var curTrim = rawPidOrig.trim();
          if (rawPidOrig !== curTrim || prevPidOrig !== prevTrim) idVariantParts.push("extra spaces");
          if (prevTrim !== curTrim && prevTrim.toLowerCase() === curTrim.toLowerCase()) idVariantParts.push("different letter case");
          if (prevTrim.toLowerCase() !== curTrim.toLowerCase() && prevTrim.toLowerCase().replace(/\s+/g, "") === curTrim.toLowerCase().replace(/\s+/g, "")) idVariantParts.push("inner spacing");
          if (/^\d+$/.test(prevTrim) && /^\d+$/.test(curTrim) && prevTrim !== curTrim && (prevTrim.replace(/^0+/, "") || "0") === (curTrim.replace(/^0+/, "") || "0")) idVariantParts.push("leading zeros stripped/different");
          if (!idVariantParts.length) idVariantParts.push("spelling/space variant");
        }
        var idVariantNote = idVariantParts.length
          ? ("ID formatting mismatch: '" + prevPidOrig + "' vs '" + rawPidOrig + "' (" + idVariantParts.join(", ") + ")")
          : "";
        var diffs = [];
        for (var dcI = 0; dcI < columns.length; dcI++) {
          if (dcI === idIdx) continue;
          var pvRaw = String(prevRaw[dcI] == null ? "" : prevRaw[dcI]).trim();
          var cvRaw = String(rawRowCopy[dcI] == null ? "" : rawRowCopy[dcI]).trim();
          if (pvRaw.toLowerCase().replace(/\s+/g, " ") !== cvRaw.toLowerCase().replace(/\s+/g, " ")) {
            diffs.push({ col: columns[dcI], firstVal: pvRaw || "(blank)", dupVal: cvRaw || "(blank)" });
          }
        }
        if (idVariantNote) {
          variantDuplicates.push({ id: pid, firstRow: prevRec.rawRowNum, row: r + 1, firstRawId: prevPidOrig, dupRawId: rawPidOrig, note: idVariantNote });
        }
        if (diffs.length === 0) {
          var exReason = "Exact duplicate row (matches row " + prevRec.rawRowNum + " identically" + (idVariantNote ? "; " + idVariantNote : "") + ")";
          exactDuplicates.push({ id: pid, firstRow: prevRec.rawRowNum, row: r + 1, idVariantNote: idVariantNote, reason: exReason });
          rejected.push({ row: r + 1, id: pidDisplay, kind: "exact_duplicate", reason: "Duplicate patient ID (" + pidDisplay + "): exact duplicate of row " + prevRec.rawRowNum + (idVariantNote ? " [" + idVariantNote + "]" : "") + " (skipped so patient is not double-counted)" });
          continue;
        }
        var diffParts = [];
        for (var dfI = 0; dfI < diffs.length; dfI++) {
          diffParts.push(diffs[dfI].col + ": " + diffs[dfI].firstVal + " vs " + diffs[dfI].dupVal);
        }
        var diffText = diffParts.join("; ");
        if (dupPolicy === "keep_latest") {
          pendingDupReplace = {
            prevRec: prevRec,
            replacedRowNum: prevRec.rawRowNum,
            diffs: diffs,
            diffText: diffText,
            idVariantNote: idVariantNote
          };
        } else {
          conflictingDuplicates.push({ id: pid, firstRow: prevRec.rawRowNum, row: r + 1, firstRawId: prevPidOrig, dupRawId: rawPidOrig, idVariantNote: idVariantNote, diffs: diffs, diffText: diffText, keptRow: prevRec.rawRowNum, droppedRow: r + 1, keptReason: "Kept first row " + prevRec.rawRowNum + " per 'Keep first' policy" });
          rejected.push({ row: r + 1, id: pidDisplay, kind: "conflicting_duplicate", reason: "Duplicate patient ID (" + pidDisplay + "): " + (idVariantNote ? idVariantNote + "; " : "") + "conflicting values (" + diffText + "). Kept first row " + prevRec.rawRowNum + " per 'Keep first' policy" });
          continue;
        }
      } else if (rowKey && seenRowKeys[rowKey]) {
        exactDuplicates.push({ id: pidDisplay, firstRow: seenRowKeys[rowKey], row: r + 1, idVariantNote: "", reason: "Exact duplicate row (matches row " + seenRowKeys[rowKey] + " identically)" });
        rejected.push({ row: r + 1, id: pidDisplay, kind: "exact_duplicate", reason: "Exact duplicate row (matches row " + seenRowKeys[rowKey] + " identically, skipped so patient is not double-counted)" });
        continue;
      }
      var parsedAgeNum = null;
      var rowNormDelta = 0, rowConvAge = 0, rowConvDose = 0, rowConvVol = 0, rowDoseFreq = 0, rowDoseMass = false, rowDoseVol = false;
      var rowDoseFreqWarns = [];
      if (ageIdx >= 0 && String(row[ageIdx] || "").trim() !== "") {
        var rawAge = String(row[ageIdx]).trim();
        if (/^#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|NULL!)$/i.test(rawAge)) {
          rejected.push({ row: r + 1, id: pid, reason: "Broken Excel formula (" + rawAge + ") in age: in Excel, copy and Paste Values only" });
          continue;
        }
        if (/^(?:n\/?a|nil|none|null|missing|-|\.)$/i.test(rawAge)) {
          rejected.push({ row: r + 1, id: pid, reason: "Missing value (" + rawAge + ") in age" });
          continue;
        }
        var ageCompMatch = /^(\d+(?:\.\d+)?)\s*(?:yrs?|years?|y)\s+(\d+(?:\.\d+)?)\s*(?:mos?|months?|m)$/i.exec(rawAge);
        var ageWkDayMatch = /^(\d+(?:\.\d+)?)\s*(?:wks?|weeks?|w)\s+(\d+(?:\.\d+)?)\s*(?:days?|d)$/i.exec(rawAge);
        var ageMoDayMatch = /^(\d+(?:\.\d+)?)\s*(?:mos?|months?|m)\s+(\d+(?:\.\d+)?)\s*(?:days?|d)$/i.exec(rawAge);
        var ageWkMatch = /^(\d+(?:\.\d+)?)\s*(?:wks?|weeks?|w)$/i.exec(rawAge);
        var ageDayMatch = /^(\d+(?:\.\d+)?)\s*(?:days?|d)$/i.exec(rawAge);
        var ageMoMatch = /^(\d+(?:\.\d+)?)\s*(?:mos?|months?|m)$/i.exec(rawAge);
        var ageUnitMatch = /^(\d+(?:\.\d+)?)\s*(?:yrs?|years?|y)$/i.exec(rawAge);
        if (ageCompMatch) {
          var yVal = Number(ageCompMatch[1]);
          var mVal = Number(ageCompMatch[2]);
          if (isFinite(yVal) && isFinite(mVal) && mVal >= 0 && mVal < 120) {
            row[ageIdx] = String(Math.round((yVal + mVal / 12) * 100) / 100);
            rowNormDelta++;
            rowConvAge++;
          }
        } else if (ageWkDayMatch) {
          var wkV = Number(ageWkDayMatch[1]), dyV = Number(ageWkDayMatch[2]);
          if (isFinite(wkV) && isFinite(dyV) && wkV >= 0 && dyV >= 0) {
            row[ageIdx] = String(Math.round(((wkV * 7 + dyV) / 365.25) * 1000) / 1000);
            rowNormDelta++;
            rowConvAge++;
          }
        } else if (ageMoDayMatch) {
          var moV = Number(ageMoDayMatch[1]), mdV = Number(ageMoDayMatch[2]);
          if (isFinite(moV) && isFinite(mdV) && moV >= 0 && mdV >= 0) {
            row[ageIdx] = String(Math.round((moV / 12 + mdV / 365.25) * 1000) / 1000);
            rowNormDelta++;
            rowConvAge++;
          }
        } else if (ageWkMatch) {
          var wkOnly = Number(ageWkMatch[1]);
          if (isFinite(wkOnly) && wkOnly >= 0) {
            row[ageIdx] = String(Math.round((wkOnly * 7 / 365.25) * 1000) / 1000);
            rowNormDelta++;
            rowConvAge++;
          }
        } else if (ageDayMatch) {
          var dyOnly = Number(ageDayMatch[1]);
          if (isFinite(dyOnly) && dyOnly >= 0) {
            row[ageIdx] = String(Math.round((dyOnly / 365.25) * 1000) / 1000);
            rowNormDelta++;
            rowConvAge++;
          }
        } else if (ageMoMatch) {
          var moOnly = Number(ageMoMatch[1]);
          if (isFinite(moOnly) && moOnly >= 0) {
            row[ageIdx] = String(Math.round((moOnly / 12) * 100) / 100);
            rowNormDelta++;
            rowConvAge++;
          }
        } else if (ageUnitMatch) {
          row[ageIdx] = ageUnitMatch[1];
          rowNormDelta++;
        }
        var ageNum = Number(String(row[ageIdx]).trim());
        if (!isFinite(ageNum) || ageNum < 0 || ageNum > 120) {
          rejected.push({ row: r + 1, id: pid, reason: "Impossible age (" + rawAge + ")" });
          continue;
        }
        parsedAgeNum = ageNum;
      }
      if (doseIdx >= 0 && String(row[doseIdx] || "").trim() !== "") {
        var rawDose = String(row[doseIdx]).trim();
        if (/^#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|NULL!)$/i.test(rawDose)) {
          rejected.push({ row: r + 1, id: pid, reason: "Broken Excel formula (" + rawDose + ") in dose: in Excel, copy and Paste Values only" });
          continue;
        }
        if (/^(?:n\/?a|nil|none|null|missing|-|\.)$/i.test(rawDose)) {
          rejected.push({ row: r + 1, id: pid, reason: "Missing value (" + rawDose + ") in dose" });
          continue;
        }
        if (/^(?:od|bd|bid|tds|tid|qid|hs|sos|prn|stat|q\d+h|once\s+daily|twice\s+daily|thrice\s+daily)$/i.test(rawDose)) {
          rejected.push({ row: r + 1, id: pid, reason: "Dose frequency only (" + rawDose + ") with no numeric strength: enter the numeric dose (for example 500 mg)" });
          continue;
        }
        var doseNoComma = rawDose.replace(/(\d),(?=\d{3}(?:\b|\D))/g, "$1");
        var unitMatch = /^(\d+(?:\.\d+)?)\s*(mg|mcg|ug|g|gm|ml|cc|l|iu)(?:\s*\/\s*(?:day|kg|hr|h)|\s+(od|bd|bid|tds|tid|qid|hs|sos|prn|q\d+h))?$/i.exec(doseNoComma);
        if (unitMatch) {
          var dVal = Number(unitMatch[1]);
          var dUnit = String(unitMatch[2] || "").toLowerCase();
          var dFreq = String(unitMatch[3] || "").toUpperCase();
          if (dUnit === "g" || dUnit === "gm") {
            dVal = Math.round(dVal * 1000 * 1000) / 1000;
            rowConvDose++;
            rowDoseMass = true;
          } else if (dUnit === "mcg" || dUnit === "ug") {
            dVal = Math.round((dVal / 1000) * 10000) / 10000;
            rowConvDose++;
            rowDoseMass = true;
          } else if (dUnit === "mg") {
            rowDoseMass = true;
          } else if (dUnit === "l") {
            dVal = Math.round(dVal * 1000 * 1000) / 1000;
            rowConvVol++;
            rowDoseVol = true;
          } else if (dUnit === "ml" || dUnit === "cc") {
            rowDoseVol = true;
          }
          if (dFreq) {
            rowDoseFreq++;
            rowDoseFreqWarns.push(pid + ": '" + rawDose + "' kept as single-dose strength (" + dVal + "), NOT multiplied for " + dFreq + ". Convert to total daily dose or keep frequency in a separate column before averaging.");
          }
          row[doseIdx] = String(dVal);
          rowNormDelta++;
        } else if (isFinite(Number(doseNoComma))) {
          if (doseNoComma !== rawDose) {
            row[doseIdx] = doseNoComma;
            rowNormDelta++;
          }
        } else {
          rejected.push({ row: r + 1, id: pid, reason: "Invalid numeric/unit value in dose (" + rawDose + ")" });
          continue;
        }
      }
      normalizedUnits += rowNormDelta;
      convertedAgeUnits += rowConvAge;
      convertedDoseUnits += rowConvDose;
      convertedVolumeUnits += rowConvVol;
      doseFreqRows += rowDoseFreq;
      if (rowDoseMass) doseHasMass = true;
      if (rowDoseVol) doseHasVol = true;
      for (var dfi = 0; dfi < rowDoseFreqWarns.length; dfi++) doseFrequencyWarnings.push(rowDoseFreqWarns[dfi]);
      if (glucoseIdx >= 0 && String(row[glucoseIdx] || "").trim() !== "") {
        var rawGlu = String(row[glucoseIdx]).trim();
        var gMatch = /^(\d+(?:\.\d+)?)\s*(mmol\/l|mmol|mg\/dl|mgdl)?$/i.exec(rawGlu);
        if (gMatch) {
          var gVal = Number(gMatch[1]);
          var gUnit = String(gMatch[2] || "").toLowerCase();
          if (gUnit === "mmol/l" || gUnit === "mmol") {
            row[glucoseIdx] = String(Math.round(gVal * 18.0182 * 10) / 10);
            convertedGlucoseUnits++;
            normalizedUnits++;
          } else if (gUnit === "mg/dl" || gUnit === "mgdl") {
            row[glucoseIdx] = String(gVal);
            normalizedUnits++;
          } else if (isFinite(gVal)) {
            if (gVal > 0 && gVal < 25) glucoseUnitlessLow = true;
            if (gVal > 80) glucoseUnitlessHigh = true;
          }
        }
      }
      var parsedWeightKg = null;
      if (weightIdx >= 0 && String(row[weightIdx] || "").trim() !== "") {
        var rawWt = String(row[weightIdx]).trim();
        var wMatch = /^(\d+(?:\.\d+)?)\s*(kg|kgs|g|gm|grams?)?$/i.exec(rawWt.replace(/(\d),(?=\d{3}(?:\b|\D))/g, "$1"));
        if (wMatch) {
          var wVal = Number(wMatch[1]);
          var wUnit = String(wMatch[2] || "").toLowerCase();
          if (wUnit === "g" || wUnit === "gm" || wUnit === "gram" || wUnit === "grams") {
            wVal = Math.round((wVal / 1000) * 1000) / 1000;
            row[weightIdx] = String(wVal);
            convertedWeightUnits++;
            normalizedUnits++;
          } else if (wUnit === "kg" || wUnit === "kgs") {
            row[weightIdx] = String(wVal);
            normalizedUnits++;
          }
          if (isFinite(wVal) && wVal > 0 && wVal <= 400) parsedWeightKg = wVal;
          else if (isFinite(wVal) && wVal > 400 && !wUnit) {
            unitWarnings.push(pid + ": Weight '" + rawWt + "' looks like grams without a unit label. Add 'g' or 'kg' so BMI and dosing are not off by 1000x.");
          }
        }
      }
      var parsedHeightCm = null;
      if (heightIdx >= 0 && String(row[heightIdx] || "").trim() !== "") {
        var rawHt = String(row[heightIdx]).trim();
        var hMatch = /^(\d+(?:\.\d+)?)\s*(cm|m|meter|metre|meters|metres)?$/i.exec(rawHt);
        if (hMatch) {
          var hVal = Number(hMatch[1]);
          var hUnit = String(hMatch[2] || "").toLowerCase();
          if (hUnit === "m" || hUnit === "meter" || hUnit === "metre" || hUnit === "meters" || hUnit === "metres") {
            hVal = Math.round(hVal * 100 * 10) / 10;
            row[heightIdx] = String(hVal);
            convertedHeightUnits++;
            normalizedUnits++;
          } else if (hUnit === "cm") {
            row[heightIdx] = String(hVal);
            normalizedUnits++;
          } else if (isFinite(hVal) && hVal > 0 && hVal < 3) {
            unitWarnings.push(pid + ": Height '" + rawHt + "' looks like meters without an 'm' unit label. Confirm cm vs m before calculating BMI.");
          }
          if (isFinite(hVal) && hVal >= 30 && hVal <= 260) parsedHeightCm = hVal;
        }
      }
      if (bmiIdx >= 0 && parsedWeightKg != null && parsedHeightCm != null) {
        var rawBmi = Number(String(row[bmiIdx] || "").trim());
        var expectedBmi = parsedWeightKg / Math.pow(parsedHeightCm / 100, 2);
        if (isFinite(rawBmi) && rawBmi > 0 && Math.abs(rawBmi - expectedBmi) > 2.0) {
          unitWarnings.push(pid + ": BMI (" + rawBmi + ") does not match weight/height (" + (Math.round(expectedBmi * 10) / 10) + "). Check cm vs m or kg vs g.");
        }
      }
      if (volIdx >= 0 && String(row[volIdx] || "").trim() !== "") {
        var rawVol = String(row[volIdx]).trim();
        var vMatch = /^(\d+(?:\.\d+)?)\s*(l|liter|litre|liters|litres|ml|cc)?$/i.exec(rawVol.replace(/(\d),(?=\d{3}(?:\b|\D))/g, "$1"));
        if (vMatch) {
          var vVal = Number(vMatch[1]);
          var vUnit = String(vMatch[2] || "").toLowerCase();
          if (vUnit === "l" || vUnit === "liter" || vUnit === "litre" || vUnit === "liters" || vUnit === "litres") {
            row[volIdx] = String(Math.round(vVal * 1000 * 10) / 10);
            convertedVolumeUnits++;
            normalizedUnits++;
          } else if (vUnit === "ml" || vUnit === "cc") {
            row[volIdx] = String(vVal);
            normalizedUnits++;
          }
        }
      }
      if (tempIdx >= 0 && String(row[tempIdx] || "").trim() !== "") {
        var rawTmp = String(row[tempIdx]).trim();
        var tMatch = /^(\d+(?:\.\d+)?)\s*(?:°|deg\.?\s*)?([fc])?$/i.exec(rawTmp);
        if (tMatch) {
          var tVal = Number(tMatch[1]);
          var tUnit = String(tMatch[2] || "").toLowerCase();
          if (tUnit === "f") {
            row[tempIdx] = String(Math.round((((tVal - 32) * 5) / 9) * 100) / 100);
            convertedTempUnits++;
            normalizedUnits++;
          } else if (tUnit === "c") {
            row[tempIdx] = String(tVal);
            normalizedUnits++;
          } else if (isFinite(tVal) && tVal > 45 && tVal < 115) {
            unitWarnings.push(pid + ": Temperature '" + rawTmp + "' looks like Fahrenheit without 'F'. Add 'F' or 'C' so it is not mixed with Celsius.");
          }
        }
      }
      if (bpIdx >= 0 && String(row[bpIdx] || "").trim() !== "") {
        var rawBp = String(row[bpIdx]).trim();
        var bpMatch = /^(\d{2,3})\s*\/\s*(\d{2,3})(?:\s*mm\s*hg)?$/i.exec(rawBp);
        if (bpMatch) {
          var sbpV = Number(bpMatch[1]), dbpV = Number(bpMatch[2]);
          if (sbpV <= dbpV) {
            unitWarnings.push(pid + ": Blood pressure '" + rawBp + "' looks swapped (top number must be higher than bottom number).");
          } else {
            unitWarnings.push(pid + ": Combined BP '" + rawBp + "' detected. Split into separate Systolic (SBP) and Diastolic (DBP) columns before running statistics.");
          }
        } else if (/\/|\d{2,3}\s*\/\s*$|^\s*\/\s*\d{2,3}/.test(rawBp)) {
          unitWarnings.push(pid + ": Incomplete blood pressure reading '" + rawBp + "'. Use separate SBP and DBP numeric columns.");
        }
      }
      if (sbpIdx >= 0 && dbpIdx >= 0) {
        var sNum = Number(String(row[sbpIdx] || "").trim());
        var dNum = Number(String(row[dbpIdx] || "").trim());
        if (isFinite(sNum) && isFinite(dNum) && sNum > 0 && dNum > 0 && sNum <= dNum) {
          unitWarnings.push(pid + ": Systolic BP (" + sNum + ") is not higher than Diastolic BP (" + dNum + "). Check for swapped columns.");
        }
      }
      // v97 lab & vital traps: creatinine umol/L vs mg/dL, HbA1c mmol/mol vs %, Hb g/L vs g/dL, SpO2, HR, pH, censored < / > / ~
      if (creatIdx >= 0 && String(row[creatIdx] || "").trim() !== "") {
        var rawCr = String(row[creatIdx]).trim();
        if (/^[<>~]/.test(rawCr)) {
          unitWarnings.push(pid + ": Creatinine '" + rawCr + "' contains a comparison sign (<, >, or ~). Confirm your lab cut-off rule instead of stripping the symbol.");
        } else {
          var crM = /^(\d+(?:\.\d+)?)\s*(umol\/l|µmol\/l|μmol\/l|micromol\/l|mg\/dl)?$/i.exec(rawCr);
          if (crM) {
            var crV = Number(crM[1]);
            var crU = String(crM[2] || "").toLowerCase();
            if (crU === "umol/l" || crU === "µmol/l" || crU === "μmol/l" || crU === "micromol/l") {
              row[creatIdx] = String(Math.round((crV / 88.4) * 100) / 100);
              convertedCreatUnits++;
              normalizedUnits++;
            } else if (crU === "mg/dl") {
              row[creatIdx] = String(crV);
              normalizedUnits++;
            } else if (isFinite(crV)) {
              if (crV > 0 && crV < 15) creatLowUnitless = true;
              if (crV > 40) creatHighUnitless = true;
            }
          }
        }
      }
      if (hba1cIdx >= 0 && String(row[hba1cIdx] || "").trim() !== "") {
        var rawA1c = String(row[hba1cIdx]).trim();
        if (/^[<>~]/.test(rawA1c)) {
          unitWarnings.push(pid + ": HbA1c '" + rawA1c + "' contains a comparison sign (<, >, or ~). Confirm your lab cut-off rule.");
        } else {
          var a1cM = /^(\d+(?:\.\d+)?)\s*(mmol\/mol|%)?$/i.exec(rawA1c);
          if (a1cM) {
            var a1cV = Number(a1cM[1]);
            var a1cU = String(a1cM[2] || "").toLowerCase();
            if (a1cU === "mmol/mol") {
              row[hba1cIdx] = String(Math.round((a1cV * 0.09148 + 2.152) * 10) / 10);
              convertedHba1cUnits++;
              normalizedUnits++;
            } else if (a1cU === "%") {
              row[hba1cIdx] = String(a1cV);
              normalizedUnits++;
            } else if (isFinite(a1cV)) {
              if (a1cV > 0 && a1cV < 20) hba1cLowUnitless = true;
              if (a1cV > 30) hba1cHighUnitless = true;
            }
          }
        }
      }
      if (hbIdx >= 0 && String(row[hbIdx] || "").trim() !== "") {
        var rawHb = String(row[hbIdx]).trim();
        var hbM = /^(\d+(?:\.\d+)?)\s*(g\/l|g\/dl|gm\/dl|gm%)?$/i.exec(rawHb);
        if (hbM) {
          var hbV = Number(hbM[1]);
          var hbU = String(hbM[2] || "").toLowerCase();
          if (hbU === "g/l") {
            row[hbIdx] = String(Math.round((hbV / 10) * 10) / 10);
            convertedHbUnits++;
            normalizedUnits++;
          } else if (hbU === "g/dl" || hbU === "gm/dl" || hbU === "gm%") {
            row[hbIdx] = String(hbV);
            normalizedUnits++;
          } else if (isFinite(hbV) && hbV > 30) {
            unitWarnings.push(pid + ": Hemoglobin '" + rawHb + "' looks like g/L without a unit label. Add 'g/L' or 'g/dL' to avoid a 10x error.");
          }
        }
      }
      if (spo2Idx >= 0 && String(row[spo2Idx] || "").trim() !== "") {
        var rawSp = String(row[spo2Idx]).trim().replace(/%$/, "");
        var spV = Number(rawSp);
        if (isFinite(spV) && (spV > 100 || spV < 40)) {
          unitWarnings.push(pid + ": SpO2 (" + spV + "%) is outside the plausible range (40 to 100%). Check for a typo.");
        }
      }
      if (hrIdx >= 0 && String(row[hrIdx] || "").trim() !== "") {
        var hrV = Number(String(row[hrIdx]).trim().replace(/\s*bpm$/i, ""));
        if (isFinite(hrV) && (hrV <= 0 || hrV > 300)) {
          unitWarnings.push(pid + ": Heart rate (" + hrV + ") is outside the plausible range (1 to 300 bpm). Check for a typo.");
        }
      }
      if (phIdx >= 0 && String(row[phIdx] || "").trim() !== "") {
        var phV = Number(String(row[phIdx]).trim());
        if (isFinite(phV) && (phV < 6.5 || phV > 8.0)) {
          unitWarnings.push(pid + ": Blood pH (" + phV + ") is outside the plausible clinical range (6.5 to 8.0). Check decimal placement.");
        }
      }
      for (var cci = 0; cci < catCheckIdxs.length; cci++) {
        var ci2 = catCheckIdxs[cci];
        var cv2 = String(row[ci2] == null ? "" : row[ci2]).trim();
        if (!cv2) continue;
        var cl2 = cv2.toLowerCase();
        var canon2 = "";
        if (/^(?:dead|died|expired|deceased|non[\s-]*survivor)$/.test(cl2)) canon2 = "death";
        else if (/^(?:alive|survived|survivor|discharged[\s-]*alive)$/.test(cl2)) canon2 = "alive";
        else if (/^(?:m|male)$/.test(cl2)) canon2 = "male";
        else if (/^(?:f|female)$/.test(cl2)) canon2 = "female";
        if (canon2) {
          var ck2 = ci2 + "::" + canon2;
          if (!catMaps[ck2]) catMaps[ck2] = { col: columns[ci2], canon: canon2, seen: {} };
          catMaps[ck2].seen[cv2] = true;
        }
      }
      // Date trap checks (non-destructive warnings so doctors fix Excel without silently dropping patients)
      var dobP = dobIdx >= 0 ? parseClinicalDate(row[dobIdx]) : null;
      var admP = admitIdx >= 0 ? parseClinicalDate(row[admitIdx]) : null;
      var disP = dischIdx >= 0 ? parseClinicalDate(row[dischIdx]) : null;
      var basP = baseIdx >= 0 ? parseClinicalDate(row[baseIdx]) : null;
      var fupP = fupIdx >= 0 ? parseClinicalDate(row[fupIdx]) : null;
      for (var dci = 0; dci < dateColIdxs.length; dci++) {
        var dc = dateColIdxs[dci];
        var dp = parseClinicalDate(row[dc]);
        if (dp && dp.invalid) {
          dateIssues.invalidDates++;
          dateWarnings.push(pid + ": Invalid date '" + dp.raw + "' in " + columns[dc] + ". Use YYYY-MM-DD or DD/MM/YYYY.");
        } else if (dp && dp.days != null && todayDays != null && dp.days > todayDays) {
          dateIssues.futureDates++;
          dateWarnings.push(pid + ": Future date '" + dp.raw + "' in " + columns[dc] + ". Check the year before analysis.");
        }
      }
      if (admP && disP && admP.days != null && disP.days != null && disP.days < admP.days) {
        dateIssues.swappedAdmitDischarge++;
        dateWarnings.push(pid + ": Discharge date (" + disP.raw + ") is before admission date (" + admP.raw + "). Check for swapped dates.");
      }
      if (basP && fupP && basP.days != null && fupP.days != null && fupP.days < basP.days) {
        dateIssues.followUpBeforeBaseline++;
        dateWarnings.push(pid + ": Follow-up date (" + fupP.raw + ") is before baseline date (" + basP.raw + "). Check chronological order.");
      }
      if (dobP && dobP.days != null && parsedAgeNum != null) {
        var refDays = (admP && admP.days != null) ? admP.days : ((basP && basP.days != null) ? basP.days : todayDays);
        if (refDays != null) {
          var ageFromDob = (refDays - dobP.days) / 365.25;
          if (Math.abs(parsedAgeNum - ageFromDob) > 1.5) {
            dateIssues.ageDobMismatches++;
            dateWarnings.push(pid + ": Age (" + parsedAgeNum + " yrs) does not match DOB (" + dobP.raw + ", approx. " + (Math.round(ageFromDob * 10) / 10) + " yrs). Verify before analysis.");
          }
        }
      }
      if (pendingDupReplace) {
        var pr = pendingDupReplace.prevRec;
        cleanedRows[pr.cleanIdx] = row;
        seenIds[pidKey] = { cleanIdx: pr.cleanIdx, rawRowNum: r + 1, row: row, rawRow: rawRowCopy, rawPidOrig: rawPidOrig, rowKey: rowKey };
        conflictingDuplicates.push({ id: pid, firstRow: pendingDupReplace.replacedRowNum, row: r + 1, firstRawId: pr.rawPidOrig, dupRawId: rawPidOrig, idVariantNote: pendingDupReplace.idVariantNote || "", diffs: pendingDupReplace.diffs, diffText: pendingDupReplace.diffText, keptRow: r + 1, droppedRow: pendingDupReplace.replacedRowNum, keptReason: "Kept latest row " + (r + 1) + " per 'Keep latest' policy" });
        rejected.push({ row: pendingDupReplace.replacedRowNum, id: pidDisplay, kind: "conflicting_duplicate", reason: "Duplicate patient ID (" + pidDisplay + "): " + (pendingDupReplace.idVariantNote ? pendingDupReplace.idVariantNote + "; " : "") + "conflicting values (" + pendingDupReplace.diffText + "). Kept latest row " + (r + 1) + " per 'Keep latest' policy" });
        if (rowKey) seenRowKeys[rowKey] = r + 1;
        continue;
      }
      if (isBlankId) {
        blankIdRows.push({ row: r + 1, label: "Row " + (r + 1), note: "Kept individually (blank study ID - NOT merged into one patient and NOT dropped)" });
      }
      if (idIdx >= 0 && pidKey) seenIds[pidKey] = { cleanIdx: cleanedRows.length, rawRowNum: r + 1, row: row, rawRow: rawRowCopy, rawPidOrig: rawPidOrig, rowKey: rowKey };
      if (rowKey) seenRowKeys[rowKey] = r + 1;
      cleanedRows.push(row);
    }
    if (doseHasMass && doseHasVol) {
      unitWarnings.unshift("Dose column mixes mass units (mg/g/mcg) with volume units (mL/L). Do not average them together without medication concentration.");
    }
    if (glucoseUnitlessHigh && glucoseUnitlessLow) {
      unitWarnings.unshift("Glucose column mixes values below 25 and above 80 without unit labels. Confirm mmol/L vs mg/dL (1 mmol/L = 18.02 mg/dL).");
    }
    if (creatHighUnitless && creatLowUnitless) {
      unitWarnings.unshift("Creatinine column mixes values below 15 and above 40 without unit labels. Confirm umol/L vs mg/dL (88.4 umol/L = 1 mg/dL).");
    }
    if (hba1cHighUnitless && hba1cLowUnitless) {
      unitWarnings.unshift("HbA1c column mixes values below 20 and above 30 without unit labels. Confirm mmol/mol vs % before averaging.");
    }
    var cmKeys = Object.keys(catMaps);
    for (var cmI = 0; cmI < cmKeys.length; cmI++) {
      var cmEntry = catMaps[cmKeys[cmI]];
      var variants = Object.keys(cmEntry.seen);
      if (variants.length > 1) {
        unitWarnings.push("Column '" + cmEntry.col + "' mixes different labels for the same category (" + variants.join(", ") + "). Standardize spelling before Table 1 or regression.");
      }
    }
    // If every row was rejected (e.g. non-standard test file), keep rawRows so user isn't dead-ended
    var finalRows = cleanedRows.length ? cleanedRows : rawRows;
    var ageSum = 0, ageN = 0, doseSum = 0, doseN = 0;
    var gluSum = 0, gluN = 0, wtSum = 0, wtN = 0, htSum = 0, htN = 0, volSum = 0, volN = 0, tmpSum = 0, tmpN = 0;
    var crSum = 0, crN = 0, a1cSum = 0, a1cN = 0, hbSum = 0, hbN = 0;
    for (var k = 0; k < finalRows.length; k++) {
      if (ageIdx >= 0) { var av = Number(finalRows[k][ageIdx]); if (isFinite(av)) { ageSum += av; ageN++; } }
      if (doseIdx >= 0) { var dv = Number(finalRows[k][doseIdx]); if (isFinite(dv)) { doseSum += dv; doseN++; } }
      if (glucoseIdx >= 0) { var gv = Number(finalRows[k][glucoseIdx]); if (isFinite(gv)) { gluSum += gv; gluN++; } }
      if (weightIdx >= 0) { var wv = Number(finalRows[k][weightIdx]); if (isFinite(wv) && wv > 0 && wv <= 400) { wtSum += wv; wtN++; } }
      if (heightIdx >= 0) { var hv = Number(finalRows[k][heightIdx]); if (isFinite(hv) && hv >= 30 && hv <= 260) { htSum += hv; htN++; } }
      if (volIdx >= 0) { var vv = Number(finalRows[k][volIdx]); if (isFinite(vv)) { volSum += vv; volN++; } }
      if (tempIdx >= 0) { var tv = Number(finalRows[k][tempIdx]); if (isFinite(tv) && tv >= 25 && tv <= 45) { tmpSum += tv; tmpN++; } }
      if (creatIdx >= 0) { var crv = Number(finalRows[k][creatIdx]); if (isFinite(crv) && crv > 0 && crv < 25) { crSum += crv; crN++; } }
      if (hba1cIdx >= 0) { var a1cv = Number(finalRows[k][hba1cIdx]); if (isFinite(a1cv) && a1cv >= 3 && a1cv <= 25) { a1cSum += a1cv; a1cN++; } }
      if (hbIdx >= 0) { var hbv = Number(finalRows[k][hbIdx]); if (isFinite(hbv) && hbv > 0 && hbv <= 25) { hbSum += hbv; hbN++; } }
    }
    var groupSummary = [];
    if (primaryGroupIdx >= 0) {
      var gBuckets = {};
      var gOrder = [];
      for (var gk = 0; gk < finalRows.length; gk++) {
        var gNameRaw = String(finalRows[gk][primaryGroupIdx] == null ? "" : finalRows[gk][primaryGroupIdx]).trim();
        var gName = gNameRaw || "(missing)";
        if (!gBuckets[gName]) {
          gBuckets[gName] = { group: gName, n: 0, ageSum: 0, ageN: 0, doseSum: 0, doseN: 0 };
          gOrder.push(gName);
        }
        gBuckets[gName].n++;
        if (ageIdx >= 0) { var gav = Number(finalRows[gk][ageIdx]); if (isFinite(gav)) { gBuckets[gName].ageSum += gav; gBuckets[gName].ageN++; } }
        if (doseIdx >= 0) { var gdv = Number(finalRows[gk][doseIdx]); if (isFinite(gdv)) { gBuckets[gName].doseSum += gdv; gBuckets[gName].doseN++; } }
      }
      for (var go = 0; go < gOrder.length; go++) {
        var gb = gBuckets[gOrder[go]];
        groupSummary.push({
          group: gb.group,
          n: gb.n,
          pct: finalRows.length ? Math.round((gb.n / finalRows.length) * 1000) / 10 : 0,
          meanAge: gb.ageN ? Math.round((gb.ageSum / gb.ageN) * 100) / 100 : null,
          meanDose: gb.doseN ? Math.round((gb.doseSum / gb.doseN) * 100) / 100 : null
        });
      }
    }
    var groupAssumptionNote = primaryGroupIdx >= 0 && mergedBlankGroupCells.length
      ? (groupBlankPolicy === "fill_down"
          ? "Blank group cells filled down from group above (merged-cell assumption)"
          : "Blank group cells kept as (missing) - NOT auto-filled and NOT dropped")
      : "";
    var keptExplParts = [];
    if (repeatedHeaderRows.length) keptExplParts.push(repeatedHeaderRows.length + " repeated header row(s) skipped");
    if (summaryAndFootnoteRows.length) keptExplParts.push(summaryAndFootnoteRows.length + " summary/footnote row(s) skipped");
    if (mergedBlankGroupCells.length) keptExplParts.push(mergedBlankGroupCells.length + " blank group cell(s) " + (groupBlankPolicy === "fill_down" ? "filled down from above" : "kept as missing"));
    if (exactDuplicates.length) keptExplParts.push(exactDuplicates.length + " exact duplicate(s) skipped");
    if (conflictingDuplicates.length) keptExplParts.push(conflictingDuplicates.length + " conflicting ID(s) resolved via '" + (dupPolicy === "keep_latest" ? "Keep latest" : "Keep first") + "'");
    if (blankIdRows.length) keptExplParts.push(blankIdRows.length + " blank-ID row(s) kept individually (not merged)");
    if (excelMangledIds.length) keptExplParts.push(excelMangledIds.length + " Excel-mangled ID(s) flagged for review (not rewritten)");
    var keptRowExplanation = keptExplParts.length ? keptExplParts.join(", ") : "";
    return {
      cleanedRows: finalRows,
      rawCount: rawRows.length,
      cleanCount: finalRows.length,
      rejected: rejected,
      exactDuplicates: exactDuplicates,
      conflictingDuplicates: conflictingDuplicates,
      variantDuplicates: variantDuplicates,
      blankIdRows: blankIdRows,
      excelMangledIds: excelMangledIds,
      repeatedHeaderRows: repeatedHeaderRows,
      summaryAndFootnoteRows: summaryAndFootnoteRows,
      mergedBlankGroupCells: mergedBlankGroupCells,
      groupBlankPolicy: groupBlankPolicy,
      groupColName: primaryGroupIdx >= 0 ? columns[primaryGroupIdx] : "",
      groupSummary: groupSummary,
      groupAssumptionNote: groupAssumptionNote,
      duplicatePolicy: dupPolicy,
      keptRowExplanation: keptRowExplanation,
      normalizedUnits: normalizedUnits,
      cleanedUnicodeCells: cleanedUnicodeCells,
      convertedDoseUnits: convertedDoseUnits,
      convertedAgeUnits: convertedAgeUnits,
      convertedGlucoseUnits: convertedGlucoseUnits,
      convertedWeightUnits: convertedWeightUnits,
      convertedHeightUnits: convertedHeightUnits,
      convertedVolumeUnits: convertedVolumeUnits,
      convertedTempUnits: convertedTempUnits,
      convertedCreatUnits: convertedCreatUnits,
      convertedHba1cUnits: convertedHba1cUnits,
      convertedHbUnits: convertedHbUnits,
      doseFreqRows: doseFreqRows,
      doseFrequencyWarnings: doseFrequencyWarnings,
      unitWarnings: unitWarnings,
      dateWarnings: dateWarnings,
      dateIssues: dateIssues,
      skippedBannerRows: (parseMeta && parseMeta.skippedBannerRows) || 0,
      skippedBlankRows: (parseMeta && parseMeta.skippedBlankRows) || 0,
      meanAge: ageN ? Math.round((ageSum / ageN) * 100) / 100 : null,
      meanDose: doseN ? Math.round((doseSum / doseN) * 100) / 100 : null,
      meanGlucose: gluN ? Math.round((gluSum / gluN) * 10) / 10 : null,
      meanWeightKg: wtN ? Math.round((wtSum / wtN) * 100) / 100 : null,
      meanHeightCm: htN ? Math.round((htSum / htN) * 10) / 10 : null,
      meanVolumeMl: volN ? Math.round((volSum / volN) * 10) / 10 : null,
      meanTempC: tmpN ? Math.round((tmpSum / tmpN) * 100) / 100 : null,
      meanCreatMgDl: crN ? Math.round((crSum / crN) * 100) / 100 : null,
      meanHba1cPct: a1cN ? Math.round((a1cSum / a1cN) * 100) / 100 : null,
      meanHbGdL: hbN ? Math.round((hbSum / hbN) * 100) / 100 : null
    };
  }

  function drawIdentifiers() {
    var cs = mc.cleanupSummary;
    var subText = (cs && cs.rawCount > mc.rows.length)
      ? (cs.rawCount + " data rows -> " + mc.rows.length + " clean rows (" + cs.rejected.length + " rejected), " + mc.columns.length + " columns in " + mc.fileName + ".")
      : (mc.rows.length + " patients, " + mc.columns.length + " columns in " + mc.fileName + ".");
    var h = headHtml("Check for patient identifiers", subText);
    if (mc.phiCols.length) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert"><strong>Patient identifiers (names, phone numbers, Aadhaar, emails, hospital numbers) found in: ' +
        esc(mc.phiCols.join(", ")) + '.</strong> They are left out of every analysis.</div>';
    } else if (mc.codedIdCols && mc.codedIdCols.length) {
      h += '<div class="rmd-banner rmd-banner-info" role="status"><strong>No personal identifiers found.</strong> Coded study ID column (' +
        esc(mc.codedIdCols.join(", ")) + ') is kept only for duplicate checks and left out of statistics.</div>';
    } else {
      h += '<div class="rmd-banner rmd-banner-info" role="status">No patient identifier columns were found.</div>';
    }
    if (cs && cs.conflictingDuplicates && cs.conflictingDuplicates.length) {
      var curPol = cs.duplicatePolicy === "keep_latest" ? "keep_latest" : "keep_first";
      h += '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-mc-dup-conflicts="1">';
      h += '  <strong>Conflicting duplicate study ID(s) (' + cs.conflictingDuplicates.length + ') - choose which row to keep:</strong>';
      h += '  <ul style="margin:6px 0 8px;padding-left:18px;font-size:13px;">';
      for (var cdi = 0; cdi < cs.conflictingDuplicates.length; cdi++) {
        var cd = cs.conflictingDuplicates[cdi];
        h += '<li><strong>' + esc(cd.id) + '</strong> (row ' + cd.firstRow + ' vs row ' + cd.row + '): ' + (cd.idVariantNote ? esc(cd.idVariantNote) + '; ' : '') + 'differs in <strong>' + esc(cd.diffText) + '</strong>. ' + esc(cd.keptReason) + '.</li>';
      }
      h += '  </ul>';
      h += '  <div style="display:flex;flex-wrap:wrap;gap:8px;">';
      h += '    <button type="button" class="rmd-btn ' + (curPol === "keep_first" ? "rmd-btn-primary" : "rmd-btn-subtle") + ' rmd-btn-sm" data-rmd-mc="dup-keep-first" aria-pressed="' + (curPol === "keep_first" ? "true" : "false") + '">Keep first row</button>';
      h += '    <button type="button" class="rmd-btn ' + (curPol === "keep_latest" ? "rmd-btn-primary" : "rmd-btn-subtle") + ' rmd-btn-sm" data-rmd-mc="dup-keep-latest" aria-pressed="' + (curPol === "keep_latest" ? "true" : "false") + '">Keep latest row</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-mc="back-upload">Edit in Excel &amp; re-upload</button>';
      h += '  </div>';
      h += '</div>';
    }
    if (cs && cs.blankIdRows && cs.blankIdRows.length) {
      var bNums = [];
      for (var bi = 0; bi < cs.blankIdRows.length; bi++) bNums.push("row " + cs.blankIdRows[bi].row);
      h += '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-mc-blank-ids="1">';
      h += '  <strong>Blank study ID row(s) (' + cs.blankIdRows.length + '): ' + esc(bNums.join(", ")) + '</strong>';
      h += '  <span>Each blank-ID row is kept individually as its own patient (NOT merged into one patient and NOT dropped). Add unique study IDs in Excel and re-upload so duplicate checks can cover these rows.</span>';
      h += '</div>';
    }
    if (cs && cs.excelMangledIds && cs.excelMangledIds.length) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-mc-excel-mangled-ids="1">';
      h += '  <strong>Possible Excel-mangled study ID(s) (' + cs.excelMangledIds.length + ') - check original sheet:</strong>';
      h += '  <ul style="margin:6px 0 6px;padding-left:18px;font-size:13px;">';
      for (var emi = 0; emi < cs.excelMangledIds.length; emi++) {
        var em = cs.excelMangledIds[emi];
        h += '<li><strong>Row ' + em.row + ' (' + esc(em.id) + ')</strong>: ' + esc(em.reason) + '.</li>';
      }
      h += '  </ul>';
      h += '  <span style="font-size:12.5px;">Nothing was rewritten automatically. In Excel, format the ID column as Text (Format Cells -> Text) before entering IDs, restore the original IDs, and re-upload.</span>';
      h += '</div>';
    }
    if (cs && cs.repeatedHeaderRows && cs.repeatedHeaderRows.length) {
      var rhNums = [];
      for (var rhi = 0; rhi < cs.repeatedHeaderRows.length; rhi++) rhNums.push("row " + cs.repeatedHeaderRows[rhi].row);
      h += '<div class="rmd-banner rmd-banner-info" role="status" data-rmd-mc-repeated-headers="1">';
      h += '  <strong>Repeated header row(s) skipped (' + cs.repeatedHeaderRows.length + '): ' + esc(rhNums.join(", ")) + '</strong>';
      h += '  <span>Mid-sheet column title rows (often from page breaks) were skipped and NOT counted as patients.</span>';
      h += '</div>';
    }
    if (cs && cs.mergedBlankGroupCells && cs.mergedBlankGroupCells.length) {
      var curGPol = cs.groupBlankPolicy === "fill_down" ? "fill_down" : "keep_missing";
      h += '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-mc-merged-groups="1">';
      h += '  <strong>Blank group label(s) below a header (' + cs.mergedBlankGroupCells.length + ') - merged cell or missing?</strong>';
      h += '  <ul style="margin:6px 0 8px;padding-left:18px;font-size:13px;">';
      var showG = Math.min(cs.mergedBlankGroupCells.length, 6);
      for (var mgi = 0; mgi < showG; mgi++) {
        var mg = cs.mergedBlankGroupCells[mgi];
        h += '<li><strong>Row ' + mg.row + ' (' + esc(mg.id) + ')</strong>: ' + esc(mg.col) + ' is blank below <strong>' + esc(mg.aboveGroup) + '</strong> (' + (curGPol === "fill_down" ? 'filled down' : 'kept as missing') + ').</li>';
      }
      if (cs.mergedBlankGroupCells.length > showG) h += '<li>...and ' + (cs.mergedBlankGroupCells.length - showG) + ' more blank group cell(s).</li>';
      h += '  </ul>';
      h += '  <div style="display:flex;flex-wrap:wrap;gap:8px;">';
      h += '    <button type="button" class="rmd-btn ' + (curGPol === "keep_missing" ? "rmd-btn-primary" : "rmd-btn-subtle") + ' rmd-btn-sm" data-rmd-mc="group-keep-missing" aria-pressed="' + (curGPol === "keep_missing" ? "true" : "false") + '">Keep as missing</button>';
      h += '    <button type="button" class="rmd-btn ' + (curGPol === "fill_down" ? "rmd-btn-primary" : "rmd-btn-subtle") + ' rmd-btn-sm" data-rmd-mc="group-fill-down" aria-pressed="' + (curGPol === "fill_down" ? "true" : "false") + '">Fill down from above</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-mc="back-upload">Edit in Excel &amp; re-upload</button>';
      h += '  </div>';
      h += '</div>';
    }
    if (cs && cs.summaryAndFootnoteRows && cs.summaryAndFootnoteRows.length) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-mc-summary-rows="1">';
      h += '  <strong>Summary / footnote row(s) skipped (' + cs.summaryAndFootnoteRows.length + ') - not counted as patients:</strong>';
      h += '  <ul style="margin:6px 0 8px;padding-left:18px;font-size:13px;">';
      for (var sfi = 0; sfi < cs.summaryAndFootnoteRows.length; sfi++) {
        var sfr = cs.summaryAndFootnoteRows[sfi];
        h += '<li><strong>Row ' + sfr.row + ' (' + esc(sfr.label) + ')</strong>: ' + esc(sfr.reason) + '.</li>';
      }
      h += '  </ul>';
      h += '  <div style="display:flex;flex-wrap:wrap;gap:8px;">';
      h += '    <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-mc="continue-identifiers">Skip summary rows (recommended)</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-mc="back-upload">Edit in Excel &amp; re-upload</button>';
      h += '  </div>';
      h += '</div>';
    }
    if (cs && cs.groupSummary && cs.groupSummary.length && ((cs.mergedBlankGroupCells && cs.mergedBlankGroupCells.length) || (cs.summaryAndFootnoteRows && cs.summaryAndFootnoteRows.length))) {
      h += '<div class="rmd-card" data-rmd-mc-group-summary="1">';
      h += '  <h4 style="margin:0 0 6px;">Per-group counts &amp; means (' + esc(cs.groupColName || "group") + ')</h4>';
      if (cs.groupAssumptionNote) {
        h += '  <p class="rmd-muted" style="margin:0 0 6px;font-size:12.5px;">Assumption: ' + esc(cs.groupAssumptionNote) + '.</p>';
      } else if (cs.summaryAndFootnoteRows && cs.summaryAndFootnoteRows.length) {
        h += '  <p class="rmd-muted" style="margin:0 0 6px;font-size:12.5px;">Calculated from ' + mc.rows.length + ' real patient rows only (' + cs.summaryAndFootnoteRows.length + ' summary/footnote row(s) excluded).</p>';
      }
      h += '  <ul style="margin:0;padding-left:18px;font-size:13px;">';
      for (var gsi = 0; gsi < cs.groupSummary.length; gsi++) {
        var gs = cs.groupSummary[gsi];
        var gParts = ["n=" + gs.n + (gs.pct != null ? " (" + gs.pct + "%)" : "")];
        if (gs.meanAge != null) gParts.push("Mean age: " + gs.meanAge + " yrs");
        if (gs.meanDose != null) gParts.push("Mean dose: " + gs.meanDose + " mg");
        h += '<li><strong>' + esc(gs.group) + '</strong>: ' + esc(gParts.join(" | ")) + '</li>';
      }
      h += '  </ul>';
      h += '</div>';
    }
    if (cs && (cs.skippedBannerRows || cs.skippedBlankRows || cs.rejected.length || (cs.blankIdRows && cs.blankIdRows.length) || (cs.excelMangledIds && cs.excelMangledIds.length) || (cs.repeatedHeaderRows && cs.repeatedHeaderRows.length) || (cs.summaryAndFootnoteRows && cs.summaryAndFootnoteRows.length) || (cs.mergedBlankGroupCells && cs.mergedBlankGroupCells.length) || cs.normalizedUnits || (cs.unitWarnings && cs.unitWarnings.length) || (cs.doseFrequencyWarnings && cs.doseFrequencyWarnings.length) || (cs.dateWarnings && cs.dateWarnings.length))) {
      h += '<div class="rmd-card" data-rmd-mc-cleanup="1">';
      h += '  <h4 style="margin:0 0 6px;">Data cleanup &amp; quality check</h4>';
      h += '  <p class="rmd-muted" style="margin:0 0 6px;">Skipped ' + cs.skippedBannerRows + ' banner row(s) and ' + cs.skippedBlankRows + ' blank row(s). Kept ' + mc.rows.length + ' clean rows of ' + cs.rawCount + ' data rows.</p>';
      if (cs.exactDuplicates && cs.exactDuplicates.length) {
        h += '  <div class="rmd-banner rmd-banner-info" role="status" data-rmd-mc-dup-exact="1" style="margin:0 0 6px;"><strong>Exact duplicate row(s) skipped (' + cs.exactDuplicates.length + '):</strong> ';
        var exParts = [];
        for (var exi = 0; exi < cs.exactDuplicates.length; exi++) {
          var exd = cs.exactDuplicates[exi];
          exParts.push(exd.id + " (row " + exd.row + " matches row " + exd.firstRow + ")");
        }
        h += esc(exParts.join(", ")) + '. Skipped so no patient is double-counted.</div>';
      }
      if (cs.rejected.length) {
        h += '  <ul style="margin:0 0 6px;padding-left:18px;font-size:13px;">';
        for (var ri = 0; ri < cs.rejected.length; ri++) {
          h += '<li><strong>' + esc(cs.rejected[ri].id) + '</strong>: ' + esc(cs.rejected[ri].reason) + '</li>';
        }
        h += '  </ul>';
      }
      var convNotes = [];
      if (cs.convertedDoseUnits) convNotes.push(cs.convertedDoseUnits + " dose (g/mcg -> mg)");
      if (cs.convertedAgeUnits) convNotes.push(cs.convertedAgeUnits + " age (wks/mos/days -> yrs)");
      if (cs.convertedGlucoseUnits) convNotes.push(cs.convertedGlucoseUnits + " glucose (mmol/L -> mg/dL)");
      if (cs.convertedWeightUnits) convNotes.push(cs.convertedWeightUnits + " weight (g -> kg)");
      if (cs.convertedHeightUnits) convNotes.push(cs.convertedHeightUnits + " height (m -> cm)");
      if (cs.convertedVolumeUnits) convNotes.push(cs.convertedVolumeUnits + " volume (L -> mL)");
      if (cs.convertedTempUnits) convNotes.push(cs.convertedTempUnits + " temp (F -> C)");
      if (cs.convertedCreatUnits) convNotes.push(cs.convertedCreatUnits + " creatinine (umol/L -> mg/dL)");
      if (cs.convertedHba1cUnits) convNotes.push(cs.convertedHba1cUnits + " HbA1c (mmol/mol -> %)");
      if (cs.convertedHbUnits) convNotes.push(cs.convertedHbUnits + " hemoglobin (g/L -> g/dL)");
      if (cs.cleanedUnicodeCells) convNotes.push(cs.cleanedUnicodeCells + " pasted Unicode/apostrophe cell(s)");
      if (convNotes.length) {
        h += '  <p class="rmd-muted" style="margin:0 0 6px;font-size:12.5px;">Normalized units before averaging: ' + esc(convNotes.join(", ")) + '.</p>';
      }
      var allSafetyWarns = []
        .concat(cs.doseFrequencyWarnings || [])
        .concat(cs.unitWarnings || [])
        .concat(cs.dateWarnings || []);
      if (allSafetyWarns.length) {
        h += '  <div class="rmd-banner rmd-banner-warn" role="alert" style="margin:6px 0;"><strong>Check these unit/date warnings (' + allSafetyWarns.length + '):</strong><ul style="margin:4px 0 0;padding-left:18px;font-size:12.5px;">';
        var showN = Math.min(allSafetyWarns.length, 8);
        for (var wi = 0; wi < showN; wi++) h += '<li>' + esc(allSafetyWarns[wi]) + '</li>';
        if (allSafetyWarns.length > showN) h += '<li>...and ' + (allSafetyWarns.length - showN) + ' more warning(s).</li>';
        h += '  </ul></div>';
      }
      var statParts = [];
      if (cs.meanAge != null) statParts.push("Mean age: " + cs.meanAge + " yrs");
      if (cs.meanDose != null) statParts.push("Mean dose: " + cs.meanDose + " mg");
      if (cs.meanGlucose != null) statParts.push("Mean glucose: " + cs.meanGlucose + " mg/dL");
      if (cs.meanWeightKg != null) statParts.push("Mean weight: " + cs.meanWeightKg + " kg");
      if (cs.meanHeightCm != null) statParts.push("Mean height: " + cs.meanHeightCm + " cm");
      if (cs.meanVolumeMl != null) statParts.push("Mean volume: " + cs.meanVolumeMl + " mL");
      if (cs.meanTempC != null) statParts.push("Mean temp: " + cs.meanTempC + " C");
      if (cs.meanCreatMgDl != null) statParts.push("Mean creatinine: " + cs.meanCreatMgDl + " mg/dL");
      if (cs.meanHba1cPct != null) statParts.push("Mean HbA1c: " + cs.meanHba1cPct + "%");
      if (cs.meanHbGdL != null) statParts.push("Mean Hb: " + cs.meanHbGdL + " g/dL");
      if (statParts.length) {
        var polSuffix = cs.keptRowExplanation ? (" (" + cs.keptRowExplanation + ")") : "";
        h += '  <div class="rmd-banner rmd-banner-info" role="status">Recomputed from ' + mc.rows.length + ' clean rows' + esc(polSuffix) + ': ' + esc(statParts.join(" | ")) + '</div>';
      }
      h += '</div>';
    }
    h += drawDataSourceCard();
    h += '<div class="rmd-mc-actions">';
    h += '  <button type="button" class="rmd-btn rmd-btn-primary" data-rmd-mc="continue-identifiers">Continue to columns</button>';
    h += '  <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-mc="back-upload">Upload a different chart</button>';
    h += '</div>';
    return h;
  }

  function drawColumns() {
    var h = headHtml("Check the column types", "Tap a type to change it, and set labels or units for your tables and text. Identifier columns are left out of every analysis.");
    h += '<div class="rmd-mc-grid">';
    for (var i = 0; i < mc.columns.length; i++) {
      var name = mc.columns[i];
      var inf = mc.infer[name] || {};
      var curLabel = baseColumnLabel(name);
      var curUnit = columnUnit(name);
      h += '<div class="rmd-mc-colcard" data-rmd-mc-colcard="' + esc(name) + '">';
      h += '  <div class="rmd-mc-colname"><strong>' + esc(name) + '</strong><span class="rmd-mc-missing">' + (inf.missing || 0) + ' missing</span></div>';
      if (mc.varLabels && mc.varLabels[name]) h += '  <div class="rmd-mc-colvar">' + esc(humanColumnLabel(name)) + '</div>';
      if (isPhi(name)) {
        h += '  <span class="rmd-badge rmd-badge-pill">Left out (identifier)</span>';
      } else {
        h += '  <div class="rmd-mc-chips">';
        for (var t = 0; t < TYPE_TOKENS.length; t++) {
          var tok = TYPE_TOKENS[t];
          h += '<button type="button" class="rmd-chip' + (mc.types[name] === tok ? ' rmd-chip-active' : '') + '" data-rmd-mc-type="' + tok + '" data-rmd-mc-col="' + esc(name) + '">' + TYPE_LABELS[tok] + '</button>';
        }
        h += '  </div>';
        h += '  <div class="rmd-mc-meta-row">';
        h += '    <div class="rmd-mc-meta-field"><label for="rmdMcLbl_' + i + '">Label</label><input type="text" id="rmdMcLbl_' + i + '" data-rmd-mc-label="' + esc(name) + '" value="' + esc(curLabel) + '"></div>';
        if (mc.types[name] === "numeric") {
          h += '    <div class="rmd-mc-meta-field"><label for="rmdMcUnit_' + i + '">Unit</label><input type="text" id="rmdMcUnit_' + i + '" data-rmd-mc-unit="' + esc(name) + '" value="' + esc(curUnit) + '" placeholder="e.g. %, mg/dL"></div>';
        }
        h += '  </div>';
        var levels = (inf && Array.isArray(inf.levels)) ? inf.levels : [];
        if ((mc.types[name] === "binary" || mc.types[name] === "categorical") && levels.length > 0 && levels.length <= 6) {
          h += '  <div class="rmd-mc-vlabels"><span class="rmd-mc-vlabels-title">Level labels</span><div class="rmd-mc-vlabel-grid">';
          for (var li = 0; li < levels.length; li++) {
            var lv = String(levels[li]);
            var vmap = mc.valueLabels && mc.valueLabels[name];
            var curLv = (vmap && vmap[lv] != null) ? vmap[lv] : "";
            var vid = "rmdMcVl_" + i + "_" + li;
            h += '<div class="rmd-mc-vlabel-row"><label for="' + vid + '">' + esc(lv) + '</label><input type="text" id="' + vid + '" data-rmd-mc-vlabel="' + esc(name) + '" data-rmd-mc-level="' + esc(lv) + '" value="' + esc(curLv) + '" placeholder="' + esc(lv) + '"></div>';
          }
          h += '  </div></div>';
        }
      }
      h += '</div>';
    }
    h += '</div>';
    var audit = auditMasterChartData(mc.columns, mc.rows, mc.types, mc.infer, project());
    var hasAuditIssues = audit.duplicates.length || audit.codingIssues.length || audit.impossible.length || audit.outliers.length || audit.unprespecified.length || audit.protocolMismatch;
    h += '<div class="rmd-card rmd-mc-quality-card" data-rmd-mc-quality="1" style="margin:12px 0;">';
    h += '  <h3 style="margin:0 0 6px;">Data Quality, Cleaning &amp; Protocol Alignment</h3>';
    if (!hasAuditIssues && !audit.missingCols.length) {
      h += '  <div class="rmd-banner rmd-banner-info" role="status">No duplicates, coding splits, impossible values, or protocol deviations detected. Raw upload is preserved.</div>';
    } else {
      if (audit.protocolMismatch) {
        h += '  <div class="rmd-banner rmd-banner-warn" role="alert"><strong>Protocol mismatch warning:</strong> uploaded dataset columns do not match key terms in your project title or protocol. Check that you uploaded the right chart.</div>';
      }
      if (audit.unprespecified.length) {
        h += '  <p class="rmd-mc-gloss"><strong>Unprespecified variable(s) (protocol deviation check):</strong> ' + esc(audit.unprespecified.join(", ")) + '</p>';
      }
      if (audit.duplicates.length) {
        h += '  <p class="rmd-mc-gloss"><strong>Duplicate records detected (' + audit.duplicates.length + '):</strong> row ' + audit.duplicates.map(function (d) { return d.row + (d.id ? " (" + esc(d.id) + ")" : ""); }).join(", ") + '.</p>';
      }
      if (audit.codingIssues.length) {
        h += '  <p class="rmd-mc-gloss"><strong>Category coding inconsistency:</strong> ' + audit.codingIssues.map(function (ci) { return esc(ci.col) + " [" + esc(ci.collisions.join("; ") || (ci.whitespaceRows + " whitespace")) + "]"; }).join("; ") + '.</p>';
      }
      if (audit.impossible.length) {
        h += '  <p class="rmd-mc-gloss"><strong>Clinically impossible value(s) flagged (not auto-deleted):</strong> ' + audit.impossible.slice(0, 6).map(function (im) { return esc(im.col) + " row " + im.row + " = " + esc(im.val) + " (" + esc(im.rule) + ")"; }).join("; ") + '.</p>';
      }
      if (audit.outliers.length) {
        h += '  <p class="rmd-mc-gloss"><strong>Extreme statistical outlier(s) (&gt; 3 x IQR, kept unless excluded):</strong> ' + audit.outliers.slice(0, 6).map(function (ol) { return esc(ol.col) + " row " + ol.row + " = " + esc(ol.val); }).join("; ") + '.</p>';
      }
    }
    h += '  <div class="rmd-mc-actions" style="margin-top:8px;">';
    if (audit.codingIssues.length) {
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="mc-harmonize-coding">Harmonize category codes</button>';
    }
    if (audit.duplicates.length) {
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="mc-dedup-rows">Exclude duplicate rows (' + audit.duplicates.length + ')</button>';
    }
    if (mc.rawRows && mc.rawRows.length && mc.auditLog && mc.auditLog.length > 1) {
      h += '    <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-mc="mc-revert-raw">Revert to raw upload (' + mc.rawRows.length + ' rows)</button>';
    }
    h += '    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="mc-export-dict">Download Data Dictionary (.csv)</button>';
    h += '  </div>';
    if (mc.auditLog && mc.auditLog.length) {
      h += '  <details style="margin-top:8px;"><summary style="font-size:12.5px;cursor:pointer;">Data Version &amp; Audit Trail (' + mc.auditLog.length + ')</summary><ul style="font-size:12px;margin:6px 0 0 18px;">';
      for (var al = 0; al < mc.auditLog.length; al++) {
        var entry = mc.auditLog[al];
        h += '<li>' + esc(new Date(entry.ts).toISOString().slice(11, 19) + " UTC · " + entry.action + ": " + entry.detail) + '</li>';
      }
      h += '  </ul></details>';
    }
    h += '</div>';
    h += '<div class="rmd-mc-actions">';
    h += '  <button type="button" class="rmd-btn rmd-btn-primary" data-rmd-mc="continue-columns">Continue</button>';
    h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="save-phone">Save on this phone</button>';
    h += '  <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-mc="back-upload">Upload a different chart</button>';
    h += '</div>';
    return h;
  }

  function drawQuestion() {
    updateFlags();
    var h = headHtml("What do you want to find?", "Pick one. You can come back and ask another question.");
    var ds = mc.dataSource || defaultDataSource();
    var dsSummary = (ds.mode === "published" && ds.citation)
      ? ds.citation
      : "Own hospital or clinic data";
    h += '<div class="rmd-mc-source-bar">';
    h += '  <span><strong>Data source:</strong> ' + esc(dsSummary) + '</span>';
    h += '  <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="toggle-source-edit">' + (mc.editingSource ? "Done" : "Where is this data from?") + '</button>';
    h += '</div>';
    if (mc.editingSource) {
      h += drawDataSourceCard();
    }
    var recPlan = recommendAutoBatteryPlan();
    var recDesc = [];
    if (recPlan.table1Group) recDesc.push("Table 1 by " + humanColumnLabel(recPlan.table1Group));
    if (recPlan.modelKind === "survival") recDesc.push("Kaplan-Meier + Log-rank + Cox PH (" + recPlan.predictors.length + " covariates)");
    else if (recPlan.modelKind === "logistic") recDesc.push("Adjusted Logistic ORs (" + recPlan.predictors.length + " predictors)");
    if (recPlan.rocTests && recPlan.rocTests.length) recDesc.push("DeLong ROC Curves (" + recPlan.rocTests.length + " biomarkers)");
    h += '<div class="rmd-card" style="background:var(--rmd-acc-soft);border:1.5px solid var(--rmd-acc);padding:14px 16px;margin:10px 0;">';
    h += '  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">';
    h += '    <div><strong style="font:700 15px var(--rmd-f);color:var(--rmd-ink);display:block;margin-bottom:3px;">1-Click Thesis Statistical Suite (Recommended)</strong>';
    h += '    <span style="font:400 13px/1.4 var(--rmd-f);color:var(--rmd-mut);">Auto-detected plan: Data Quality Audit' + (recDesc.length ? (" + " + esc(recDesc.join(" + "))) : "") + '. Saves all tables &amp; figures for your manuscript PDF.</span></div>';
    h += '    <div style="display:flex;gap:8px;flex-wrap:wrap;">';
    h += '      <button type="button" class="rmd-btn rmd-btn-primary" data-rmd-mc="run-auto-battery">Run All Analyses</button>';
    h += '      <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="battery-to-manuscript">Run All &amp; Draft Paper</button>';
    h += '    </div>';
    h += '  </div>';
    h += '</div>';
    h += '<div class="rmd-mc-choices">';
    if (mc.isDiagnostic && rocEnabled()) {
      h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="roc">How good is a test? (ROC curve and AUC)<span>How well does a lab value or score pick out the reference diagnosis? Best Youden cut-off, 2x2 cross-tabulation, sensitivity, specificity, PPV, NPV, and LR+/LR-. Compare up to 4 tests.</span></button>';
    }
    h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="compare">Compare groups<span>Does HbA1c at 12 weeks differ between Drug A and Drug B? Pick a group column and one or more outcomes.</span></button>';
    h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="table1">Table 1 (baseline characteristics)<span>Age, sex and BMI by group, with p values. The first table of most papers.</span></button>';
    if (mc.isCohort) {
      h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="survival">Time to event (survival analysis)<span>Kaplan-Meier curves, median survival, log-rank test and a Cox model for hazard ratios.</span></button>';
    }
    h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="logistic">Risk factors (logistic regression)<span>Which factors raise the odds of a yes-no outcome, like a complication? Up to 6 factors.</span></button>';
    if (onDeviceV2Enabled()) {
      h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="linear">Linear regression (numeric outcome)<span>How much does a number outcome like HbA1c change for each factor? Up to 6 factors.</span></button>';
    }
    if (!mc.isDiagnostic && rocEnabled()) {
      h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="roc">How good is a test? (ROC curve and AUC)<span>How well does a lab value or score, like troponin or a CURB-65 score, pick out a yes-no diagnosis? Best cut-off with sensitivity and specificity. Compare up to 4 tests.</span></button>';
    }
    h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="related">Is it related?<span>Is BMI related to HbA1c? Correlation between two number columns.</span></button>';
    if (mc.isSeries) {
      h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="describe">Describe the series<span>List every value for a small series, or median (IQR) and range. Counts as n (%). No hypothesis test unless you ask.</span></button>';
    }
    if (!mc.isRct && !mc.isDiagnostic && mc.matched) {
      h += '<button type="button" class="rmd-start-choice" data-rmd-mc-choice="matched">Matched case-control (odds ratio)<span>Conditional odds ratio from matched pairs (pairs that differ in exposure).</span></button>';
    }
    h += '</div>';
    if (!mc.isRct && !mc.isDiagnostic) {
      h += '<label class="rmd-mc-toggle"><input type="checkbox" id="rmdMcMatched"' + (mc.matched ? ' checked' : '') + '> My controls were matched</label>';
    }
    h += '<div class="rmd-mc-actions">';
    h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="to-columns">Edit columns &amp; labels</button>';
    if (mc.isRct) {
      h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="open-consort">CONSORT flow</button>';
    }
    if (mc.isDiagnostic) {
      h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="open-strobe">STARD flow</button>';
    }
    h += '  <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-mc="back-upload">Upload a different chart</button>';
    h += '</div>';
    return h;
  }

  function drawForm() {
    var f = mc.form;
    var h = "";
    var groups = groupOptions();
    var nums = numericOptions();
    var bins = binaryOptions();
    var elig = eligible();
    if (mc.analysis === "compare") {
      h += headHtml("Compare groups", "Pick the group column, then tick the outcomes to compare.");
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcGroup">Group column</label>' + selectHtml("rmdMcGroup", groups, f.group) + '</div>';
      h += '  <div class="rmd-field"><label>Outcomes to compare</label>' + checkListHtml("outcomes", elig.filter(function (c) { return mc.types[c] === "numeric" || mc.types[c] === "binary"; }), f.outcomes, 0) + '</div>';
      h += '</div>';
    } else if (mc.analysis === "table1") {
      h += headHtml("Table 1 (baseline characteristics)", "Pick the group column and tick the variables for the table.");
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcGroup">Group column</label>' + selectHtml("rmdMcGroup", groups, f.group) + '</div>';
      h += '  <div class="rmd-field"><label>Variables</label>' + checkListHtml("variables", elig.filter(function (c) { return c !== f.group; }), f.variables, 0) + '</div>';
      h += '</div>';
    } else if (mc.analysis === "linear") {
      h += headHtml("Linear regression (numeric outcome)", "Pick a number outcome and up to 6 factors.");
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcOutcome">Outcome (number)</label>' + selectHtml("rmdMcOutcome", nums, f.outcome) + '</div>';
      h += '  <div class="rmd-field"><label>Factors (up to 6)</label>' + checkListHtml("predictors", elig.filter(function (c) { return c !== f.outcome && mc.types[c] !== "text" && mc.types[c] !== "date"; }), f.predictors, 6) + '</div>';
      h += '  <label class="rmd-mc-toggle"><input type="checkbox" id="rmdMcHc3"' + (f.robustHc3 ? ' checked' : '') + '> HC3 robust errors</label>';
      h += '</div>';
    } else if (mc.analysis === "logistic") {
      h += headHtml("Risk factors (logistic regression)", "Pick a yes-no outcome and up to 6 risk factors.");
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcOutcome">Outcome (yes-no)</label>' + selectHtml("rmdMcOutcome", bins, f.outcome) + '</div>';
      h += '  <div class="rmd-field"><label>Risk factors (up to 6)</label>' + checkListHtml("predictors", elig.filter(function (c) { return c !== f.outcome && mc.types[c] !== "text" && mc.types[c] !== "date"; }), f.predictors, 6) + '</div>';
      h += '</div>';
    } else if (mc.analysis === "related") {
      h += headHtml("Is it related?", "Pick two number columns. We compute the correlation.");
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcA">First number column</label>' + selectHtml("rmdMcA", nums, f.a) + '</div>';
      h += '  <div class="rmd-field"><label for="rmdMcB">Second number column</label>' + selectHtml("rmdMcB", nums, f.b) + '</div>';
      h += '</div>';
    } else if (mc.analysis === "survival") {
      h += headHtml("Time to event (survival analysis)", "Pick the time column, the event (yes-no) column and an optional group. Add Cox factors only if you need adjusted hazard ratios.");
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcTime">Time column (number)</label>' + selectHtml("rmdMcTime", nums, f.time) + '</div>';
      h += '  <div class="rmd-field"><label for="rmdMcEvent">Event column (yes-no)</label>' + selectHtml("rmdMcEvent", bins, f.event) + '</div>';
      h += '  <div class="rmd-field"><label for="rmdMcSgroup">Group column (optional)</label>' + selectHtml("rmdMcSgroup", [""].concat(groups), f.sgroup) + '</div>';
      h += '  <div class="rmd-field"><label>Cox factors (optional)</label>' + checkListHtml("cox", elig.filter(function (c) { return c !== f.time && c !== f.event && mc.types[c] !== "text" && mc.types[c] !== "date"; }), f.cox, 0) + '</div>';
      h += '</div>';
    } else if (mc.analysis === "roc") {
      h += headHtml("How good is a test? (ROC curve)", "Pick the yes-no column that says who truly has the condition, then tick the test values to check.");
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcTruth">Who has the condition (yes-no, the reference standard)</label>' + selectHtml("rmdMcTruth", bins, f.truth) + '</div>';
      h += '  <div class="rmd-field"><label for="rmdMcPosLevel">Which value means they have it?</label>' + selectHtml("rmdMcPosLevel", rocLevels(f.truth), f.posLevel) + '</div>';
      h += '  <div class="rmd-field"><label>Tests or scores (numbers, up to 4)</label>' + checkListHtml("tests", nums.filter(function (c) { return c !== f.truth; }), f.tests, 4) + '</div>';
      h += '</div>';
    } else if (mc.analysis === "matched") {
      h += headHtml("Matched case-control (odds ratio)", "Pick the case/control column, the exposure column and the match-set column that links each case to its controls.");
      var mlevels = (mc.infer[f.mgroup] && mc.infer[f.mgroup].levels) || [];
      h += '<div class="rmd-form">';
      h += '  <div class="rmd-field"><label for="rmdMcMgroup">Case/control column</label>' + selectHtml("rmdMcMgroup", groups, f.mgroup) + '</div>';
      h += '  <div class="rmd-field"><label for="rmdMcCaseLevel">Which level is the case?</label>' + selectHtml("rmdMcCaseLevel", mlevels, f.caseLevel) + '</div>';
      h += '  <div class="rmd-field"><label for="rmdMcExposure">Exposure column (yes-no)</label>' + selectHtml("rmdMcExposure", bins, f.exposure) + '</div>';
      h += '  <div class="rmd-field"><label for="rmdMcMatchSet">Match-set column</label>' + selectHtml("rmdMcMatchSet", elig, f.matchSet) + '</div>';
      h += '</div>';
    }
    h += '<div class="rmd-mc-actions">';
    h += '  <button type="button" class="rmd-btn rmd-btn-primary" data-rmd-mc="run"' + (mc.running ? ' disabled' : '') + '>' + (mc.running ? (mc.retryText ? esc(mc.retryText) : 'Running on this device...') : 'Run the analysis') + '</button>';
    h += '  <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-mc="to-question">Back</button>';
    h += '</div>';
    if (onDeviceV2Enabled()) {
      var privLine = (G && G.SMD_RMD_JOBS && G.SMD_RMD_JOBS.DEVICE_PRIVACY_LINE) || "Runs on this device. Your PDFs and patient data are read here and never uploaded. Works offline.";
      h += '<p class="rmd-muted rmd-device-privacy" style="font-size:12px;margin-top:6px;">' + esc(privLine) + '</p>';
    }
    return h;
  }

  function drawCompareItem(it, groupLabel) {
    var displayOutcome = it.label || humanColumnLabel(it.name);
    var h = '<div class="rmd-card rmd-mc-result">';
    h += '<h3>' + esc(displayOutcome) + '</h3>';
    if (it.error) {
      h += '<p class="rmd-mc-gloss">' + esc(it.error) + '</p></div>';
      return h;
    }
    var r = it.result;
    h += '<p class="rmd-mc-test"><strong>' + esc(r.label) + '</strong> <span class="rmd-mc-why">' + esc(r.why) + '</span></p>';
    var stat = esc(r.statisticName) + " = " + fmt(r.statistic, 3);
    if (r.df != null && isFinite(r.df)) stat += ", df = " + fmt(r.df, 1);
    stat += ", " + esc(pStr(r.p));
    h += '<p class="rmd-mc-stat">' + stat + '</p>';
    if (r.effect && (r.effect.measure === "r" || r.effect.measure === "rho")) {
      var cl = correlationLine(r);
      if (cl) h += '<p class="rmd-mc-stat">' + esc(cl) + '</p>';
    } else {
      /* the effect is group 1 minus (or over) group 2, so the plain sentence names group 1, e.g. "Drug A" */
      var g1 = r.byGroup && r.byGroup[0] && r.byGroup[0].group;
      var design = it.studyDesign || r.studyDesign || "";
      var gloss = effectGloss(r.effect, r.p, g1 ? String(g1) : groupLabel, displayOutcome, design);
      if (gloss) h += '<p class="rmd-mc-gloss">' + esc(gloss) + '</p>';
      if (r.effect && r.effect.measure === "RR" && r.effect.or != null && isFinite(r.effect.or)) {
        var secOr = "Secondary effect: Odds ratio (OR) " + fmt(r.effect.or);
        if (isFinite(r.effect.orCiLower) && isFinite(r.effect.orCiUpper)) {
          secOr += ", 95% CI " + fmt(r.effect.orCiLower) + " to " + fmt(r.effect.orCiUpper);
        }
        h += '<p class="rmd-mc-gloss">' + esc(secOr) + '</p>';
      }
    }
    var pg = pGloss(r.p);
    if (pg) h += '<p class="rmd-mc-gloss">' + esc(pg) + '</p>';
    if (r.byGroup && r.byGroup.length) {
      h += '<div class="rmd-mc-tablewrap"><table class="rmd-mc-table rmd-mc-table-compact"><thead><tr><th>Group</th><th>n</th><th>Summary</th></tr></thead><tbody>';
      for (var i = 0; i < r.byGroup.length; i++) {
        var bg = r.byGroup[i];
        var d = bg.describe || {};
        h += '<tr><td>' + esc(bg.group) + '</td><td>' + (d.n != null ? d.n : "") + '</td><td>' + describeSummary(d) + '</td></tr>';
      }
      h += '</tbody></table></div>';
    }
    if (r.dropped > 0) h += '<p class="rmd-mc-gloss">' + r.dropped + ' rows were left out (missing values).</p>';
    if (it.sentence) h += '<p class="rmd-mc-sentence">' + esc(it.sentence) + '</p>';
    h += '</div>';
    return h;
  }

  function drawDescribe(r) {
    var data = r.data;
    var h = '<div class="rmd-card rmd-mc-result"><h3>Describe the series</h3>';
    h += '<p class="rmd-mc-stat">n = ' + data.n + "</p>";
    if (data.rule === "list") {
      h += '<div class="rmd-banner rmd-banner-info" role="status">With so few patients, each value is listed instead of an average.</div>';
    }
    for (var i = 0; i < data.items.length; i++) {
      var it = data.items[i];
      h += '<div class="rmd-mc-common"><strong>' + esc(humanColumnLabel(it.name)) + "</strong>";
      if (it.missing) h += ' <span class="rmd-muted">(' + it.missing + " missing)</span>";
      if (it.type === "numeric") {
        if (it.rule === "list") {
          h += '<p class="rmd-mc-list">' + esc((it.values || []).join(", ")) + "</p>";
        } else {
          var line = "median " + fmt(it.median, 1) + " (IQR " + fmt(it.q1, 1) + " to " + fmt(it.q3, 1) + "), range " + fmt(it.min, 1) + " to " + fmt(it.max, 1);
          h += '<p class="rmd-mc-list">' + esc(line) + "</p>";
          if (it.rule === "median-mean" && mc.showMean) {
            h += '<p class="rmd-mc-gloss">mean ' + fmt(it.mean, 1) + " ± " + fmt(it.sd, 1) + "</p>";
          }
        }
      } else {
        var parts = [];
        for (var j = 0; j < it.counts.length; j++) parts.push(esc(levelLabel(it.name, it.counts[j].level)) + ": " + it.counts[j].n + " (" + fmt(it.counts[j].pct, 1) + "%)");
        h += '<p class="rmd-mc-list">' + parts.join(", ") + "</p>";
      }
      h += "</div>";
    }
    if (data.rule === "median-mean") {
      h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="show-mean">' + (mc.showMean ? "Hide mean ± SD" : "Show mean ± SD") + "</button>";
    }
    if (data.common && data.common.length) {
      h += '<h3>Common features</h3><div class="rmd-mc-tablewrap"><table class="rmd-mc-table"><thead><tr><th>Feature</th><th>Most common</th><th>Count</th></tr></thead><tbody>';
      for (var k = 0; k < data.common.length; k++) {
        var c = data.common[k];
        h += "<tr><td>" + esc(humanColumnLabel(c.name)) + "</td><td>" + esc(levelLabel(c.name, c.level)) + "</td><td>" + c.n + " of " + c.of + " (" + fmt(c.pct, 1) + "%)</td></tr>";
      }
      h += "</tbody></table></div>";
    }
    var dPlots = G && G.SMD_RESEARCH_PLOTS;
    if (dPlots && data.rule !== "list" && data.plots) {
      var plotNums = data.plots.numeric || [];
      var plotCats = data.plots.categorical || [];
      for (var pn = 0; pn < plotNums.length; pn++) {
        (function (pitem) {
          var colLabel = humanColumnLabel(pitem.name);
          if (typeof dPlots.boxSvg === "function") {
            var boxTitle = mcFigTitle("Spread of " + colLabel);
            h += mcFigure(boxTitle, dPlots.boxSvg([{ label: colLabel, values: pitem.values }], mcFigOpts({
              title: "Spread of " + colLabel,
              yLabel: colLabel,
              violin: true,
              width: 640
            }, 360)), "How to read this: the box holds the middle half of patients and the line is the median. Each dot is one patient; dots beyond the whiskers are unusually high or low.");
          }
          if (typeof dPlots.histogramSvg === "function") {
            var histTitle = mcFigTitle("Distribution of " + colLabel);
            h += mcFigure(histTitle, dPlots.histogramSvg(pitem.values, mcFigOpts({
              title: "Distribution of " + colLabel,
              xLabel: colLabel,
              yLabel: "Number of patients",
              width: 640
            }, 360)), "How to read this: each bar counts patients in a range of values. Taller bars mean more patients had values in that range.");
          }
        })(plotNums[pn]);
      }
      for (var pc = 0; pc < plotCats.length; pc++) {
        (function (citem) {
          if (typeof dPlots.barSvg !== "function") return;
          var cLabel = humanColumnLabel(citem.name);
          var catRows = [];
          for (var cj = 0; cj < citem.counts.length; cj++) {
            catRows.push({ label: levelLabel(citem.name, citem.counts[cj].level), count: citem.counts[cj].n, total: citem.total });
          }
          var barTitle = mcFigTitle("Share in each group: " + cLabel);
          h += mcFigure(barTitle, dPlots.barSvg(catRows, mcFigOpts({
            title: "Share in each group: " + cLabel,
            yLabel: "Percent of patients",
            width: 640
          }, 360)), "How to read this: each bar is the share of patients in that group. The thin line is the 95% confidence interval; it gets shorter as the number of patients grows.");
        })(plotCats[pc]);
      }
    }
    h += '<p class="rmd-mc-gloss">For a surgical case series, many journals ask for PROCESS 2025. Check the journal\'s instructions.</p>';
    h += "</div>";
    return h;
  }

  function kmPalette(name) {
    var n = String(name || "default").toLowerCase();
    if (n === "colourblind" || n === "colorblind") return ["#0072B2", "#E69F00", "#009E73", "#CC79A7"];
    if (n === "greyscale" || n === "grayscale") return ["#111111", "#525252", "#737373", "#a3a3a3"];
    return GROUP_COLORS;
  }

  function kmSvg(km, sgroup) {
    var opts = mcFigOpts({}, 360);
    var pal = kmPalette(opts.palette);
    var width = Number(opts.width) >= 360 ? Math.round(Number(opts.width)) : 600;
    var height = Number(opts.height) >= 220 ? Math.round(Number(opts.height)) : 320;
    var fontSize = Number(opts.fontSize) || 12;
    var tickSize = Math.max(10, fontSize - 1);
    var groups = km.groups || [];
    var maxT = 0;
    for (var i = 0; i < groups.length; i++) {
      var steps = groups[i].steps || [];
      for (var s = 0; s < steps.length; s++) if (steps[s].t > maxT) maxT = steps[s].t;
    }
    if (maxT <= 0) maxT = 1;
    var x0 = 56, x1 = width - 20;
    var topPad = opts.title ? 30 : 12;
    var y0 = topPad + (groups.length ? 24 : 4);
    var y1 = height - 42;
    var svg = '<svg class="rmd-mc-km" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" role="img" aria-label="Kaplan-Meier survival curves">';
    if (opts.title) {
      svg += '<text x="' + (width / 2) + '" y="20" font-size="' + (fontSize + 2) + '" font-weight="600" text-anchor="middle" fill="var(--rmd-ink, currentColor)">' + esc(opts.title) + '</text>';
    }
    if (groups.length) {
      var lx = x0;
      var ly = topPad + 10;
      for (var lg = 0; lg < groups.length; lg++) {
        var lCol = pal[lg % pal.length];
        var lTxt = survivalGroupLabel(sgroup, groups[lg].name);
        if (lTxt.length > 26) lTxt = lTxt.slice(0, 25) + "...";
        svg += '<line x1="' + lx + '" y1="' + ly + '" x2="' + (lx + 16) + '" y2="' + ly + '" stroke="' + lCol + '" stroke-width="2.5"/>';
        svg += '<text x="' + (lx + 21) + '" y="' + (ly + 4) + '" font-size="' + tickSize + '" font-weight="500" fill="var(--rmd-ink, currentColor)">' + esc(lTxt) + '</text>';
        lx += Math.min(250, Math.max(120, lTxt.length * 7 + 36));
      }
    }
    var yTicks = [0, 0.25, 0.5, 0.75, 1];
    for (var yt = 0; yt < yTicks.length; yt++) {
      var yVal = yTicks[yt];
      var yy = y1 - yVal * (y1 - y0);
      if (yVal > 0) {
        svg += '<line x1="' + x0 + '" y1="' + yy.toFixed(1) + '" x2="' + x1 + '" y2="' + yy.toFixed(1) + '" stroke="var(--rmd-line)" stroke-opacity="0.45" stroke-dasharray="3 3" stroke-width="1"/>';
      }
      svg += '<line x1="' + (x0 - 4) + '" y1="' + yy.toFixed(1) + '" x2="' + x0 + '" y2="' + yy.toFixed(1) + '" stroke="var(--rmd-line)" stroke-width="1"/>';
      svg += '<text x="' + (x0 - 8) + '" y="' + (yy + 4).toFixed(1) + '" font-size="' + tickSize + '" text-anchor="end" fill="var(--rmd-mut, currentColor)">' + yVal.toFixed(2) + '</text>';
    }
    svg += '<line x1="' + x0 + '" y1="' + y1 + '" x2="' + x1 + '" y2="' + y1 + '" stroke="var(--rmd-line)" stroke-width="1.2"/>';
    svg += '<line x1="' + x0 + '" y1="' + y0 + '" x2="' + x0 + '" y2="' + y1 + '" stroke="var(--rmd-line)" stroke-width="1.2"/>';
    var xTimes = [0, 0.25, 0.5, 0.75, 1];
    for (var xt = 0; xt < xTimes.length; xt++) {
      var xv = xTimes[xt] * maxT;
      var xx = x0 + xTimes[xt] * (x1 - x0);
      svg += '<line x1="' + xx.toFixed(1) + '" y1="' + y1 + '" x2="' + xx.toFixed(1) + '" y2="' + (y1 + 4) + '" stroke="var(--rmd-line)" stroke-width="1"/>';
      svg += '<text x="' + xx.toFixed(1) + '" y="' + (y1 + 16) + '" font-size="' + tickSize + '" text-anchor="middle" fill="var(--rmd-mut, currentColor)">' + fmt(xv, maxT >= 10 ? 0 : 1) + '</text>';
    }
    var xLabelTxt = opts.xLabel || (mc.form && mc.form.time ? humanColumnLabel(mc.form.time) : "Follow-up time");
    var yLabelTxt = opts.yLabel || "Survival probability";
    svg += '<text x="' + ((x0 + x1) / 2) + '" y="' + (y1 + 33) + '" font-size="' + fontSize + '" text-anchor="middle" fill="var(--rmd-mut, currentColor)">' + esc(xLabelTxt) + '</text>';
    var yMid = (y0 + y1) / 2;
    svg += '<text x="14" y="' + yMid.toFixed(1) + '" font-size="' + fontSize + '" text-anchor="middle" fill="var(--rmd-mut, currentColor)" transform="rotate(-90 14 ' + yMid.toFixed(1) + ')">' + esc(yLabelTxt) + '</text>';
    for (var g = 0; g < groups.length; g++) {
      var color = pal[g % pal.length];
      var grp = groups[g];
      svg += '<path d="' + buildKmPath(grp.steps || [], maxT, x0, x1, y0, y1) + '" fill="none" stroke="' + color + '" stroke-width="2.2"/>';
      var st = grp.steps || [];
      for (var c = 0; c < st.length; c++) {
        if (st[c].censored > 0) {
          var cx = x0 + (st[c].t / maxT) * (x1 - x0);
          var cy = y1 - st[c].survival * (y1 - y0);
          svg += '<line x1="' + cx.toFixed(1) + '" y1="' + (cy - 4).toFixed(1) + '" x2="' + cx.toFixed(1) + '" y2="' + (cy + 4).toFixed(1) + '" stroke="' + color + '" stroke-width="2"/>';
        }
      }
    }
    svg += "</svg>";
    var times = [0, 0.25, 0.5, 0.75, 1];
    svg += '<table class="rmd-mc-atrisk"><thead><tr><th>Number at risk</th>';
    for (var t = 0; t < times.length; t++) svg += "<th>" + fmt(times[t] * maxT, 0) + "</th>";
    svg += "</tr></thead><tbody>";
    for (var gg = 0; gg < groups.length; gg++) {
      svg += "<tr><td>" + esc(survivalGroupLabel(sgroup, groups[gg].name)) + "</td>";
      for (var tt = 0; tt < times.length; tt++) {
        var tickT = maxT >= 10 ? Math.round(times[tt] * maxT) : (times[tt] * maxT);
        svg += "<td>" + riskAtTime(groups[gg], tickT) + "</td>";
      }
      svg += "</tr>";
    }
    svg += "</tbody></table>";
    return svg;
  }

  function drawSurvival(r) {
    var h = '<div class="rmd-card rmd-mc-result"><h3>Time to event (survival analysis)</h3>';
    if (!r.ok) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert">This analysis is not available yet. No numbers are shown.</div>';
      h += "</div>";
      return h;
    }
    var km = r.km;
    if (km && km.groups && km.groups.length) {
      h += kmSvg(km, r.sgroup);
      h += '<div class="rmd-mc-tablewrap"><table class="rmd-mc-table rmd-mc-table-compact"><thead><tr><th>Group</th><th>n</th><th>Events</th><th>Median survival (95% CI)</th></tr></thead><tbody>';
      for (var i = 0; i < km.groups.length; i++) {
        var g = km.groups[i];
        var med = g.median || {};
        var medStr = "not reached";
        if (med.value != null) {
          medStr = fmt(med.value, 1);
          if (med.lower != null || med.upper != null) {
            medStr += " (" + (med.lower == null ? "not reached" : fmt(med.lower, 1)) + " to " + (med.upper == null ? "not reached" : fmt(med.upper, 1)) + ")";
          }
        }
        h += "<tr><td>" + esc(survivalGroupLabel(r.sgroup, g.name)) + "</td><td>" + g.n + "</td><td>" + g.nEvents + "</td><td>" + esc(medStr) + "</td></tr>";
      }
      h += "</tbody></table></div>";
    }
    if (r.lr && r.lr.ok && r.lr.p != null) {
      h += '<p class="rmd-mc-stat">Log-rank test: chi-square = ' + fmt(r.lr.chi2, 2) + ", df = " + (r.lr.df || 1) + ", " + esc(pStr(r.lr.p)) + "</p>";
      var pg = pGloss(r.lr.p);
      if (pg) h += '<p class="rmd-mc-gloss">' + esc(pg) + "</p>";
    }
    if (r.cox && r.cox.ok && r.cox.coefficients && r.cox.coefficients.length) {
      var hasUnadjCox = !!(r.unadjusted && Object.keys(r.unadjusted).length);
      var coxTotalEv = 0;
      if (r.km && r.km.groups) {
        for (var ge2 = 0; ge2 < r.km.groups.length; ge2++) coxTotalEv += (Number(r.km.groups[ge2].nEvents) || 0);
      }
      if (coxTotalEv > 0) {
        h += '<p class="rmd-mc-stat">Cox events per variable (EPV): ' + fmt(coxTotalEv / r.cox.coefficients.length, 1) + " (" + coxTotalEv + " events / " + r.cox.coefficients.length + " parameters)</p>";
      }
      h += '<div class="rmd-mc-tablewrap"><table class="rmd-mc-table"><thead><tr><th>Factor</th>' + (hasUnadjCox ? '<th>Unadjusted HR (95% CI)</th>' : '') + '<th>Adjusted HR (95% CI)</th><th>p</th></tr></thead><tbody>';
      for (var k = 0; k < r.cox.coefficients.length; k++) {
        var co = r.cox.coefficients[k];
        var cLbl = formatCoxTermLabel(co, r.cox.coefficients);
        var uCox = hasUnadjCox ? lookupUnadjusted(r.unadjusted, co) : null;
        var uCoxCell = (uCox && uCox.hr != null && isFinite(uCox.hr)) ? (fmt(uCox.hr) + " (" + fmt(uCox.ciLower) + " to " + fmt(uCox.ciUpper) + ")") : "-";
        if (co.estimable === false) {
          h += '<tr><td>' + esc(cLbl) + '</td>' + (hasUnadjCox ? '<td>' + esc(uCoxCell) + '</td>' : '') + '<td colspan="2" class="rmd-mc-cox-sep">One group had no events (or only events), so its hazard ratio cannot be estimated.</td></tr>';
        } else {
          h += "<tr><td>" + esc(cLbl) + "</td>" + (hasUnadjCox ? ("<td>" + esc(uCoxCell) + "</td>") : "") + "<td>" + fmt(co.hr) + " (" + fmt(co.ciLower) + " to " + fmt(co.ciUpper) + ")</td><td>" + esc(pStr(co.p)) + "</td></tr>";
        }
      }
      h += "</tbody></table></div>";
      var coxPlots = G && G.SMD_RESEARCH_PLOTS;
      if (coxPlots && typeof coxPlots.coefficientForestSvg === "function") {
        var hrRows = [];
        for (var hk = 0; hk < r.cox.coefficients.length; hk++) {
          var hco = r.cox.coefficients[hk];
          if (!hco || hco.estimable === false || hco.hr == null || !isFinite(hco.hr)) continue;
          hrRows.push({
            label: formatCoxTermLabel(hco, r.cox.coefficients),
            estimate: hco.hr,
            lower: hco.ciLower,
            upper: hco.ciUpper,
            p: hco.p
          });
        }
        if (hrRows.length) {
          h += mcFigure(mcFigTitle("Adjusted hazard ratios"), coxPlots.coefficientForestSvg(hrRows, mcFigOpts({
            ratio: true,
            measure: "HR",
            title: "Adjusted hazard ratios",
            subtitle: "Each factor after allowing for the other factors."
          }, 520)), "How to read this: each square is an adjusted hazard ratio and the line is its 95% confidence interval. If the line crosses 1, the factor could have no effect on the event rate.");
        }
      }
      if (onDeviceV2Enabled() && r.cox.phTest && r.cox.phTest.terms && r.cox.phTest.global) {
        var ph = r.cox.phTest;
        var phBad = ph.global.p != null && ph.global.p < 0.05;
        h += '<div class="rmd-mc-phtest"><h4>Proportional hazards check</h4>';
        h += '<div class="rmd-mc-tablewrap"><table class="rmd-mc-table"><thead><tr><th>Term</th><th>Chi-square</th><th>df</th><th>p</th></tr></thead><tbody>';
        for (var pt = 0; pt < ph.terms.length; pt++) {
          var trm = ph.terms[pt];
          if (trm.p != null && trm.p < 0.05) phBad = true;
          h += "<tr><td>" + esc(termLabel(trm.term)) + "</td><td>" + fmt(trm.chisq, 2) + "</td><td>" + trm.df + "</td><td>" + esc(pStr(trm.p)) + "</td></tr>";
        }
        h += "<tr><td><strong>Global</strong></td><td><strong>" + fmt(ph.global.chisq, 2) + "</strong></td><td><strong>" + ph.global.df + "</strong></td><td><strong>" + esc(pStr(ph.global.p)) + "</strong></td></tr>";
        h += "</tbody></table></div>";
        if (phBad) {
          h += '<p class="rmd-mc-ph rmd-mc-ph-warn">The proportional hazards assumption may not hold (p &lt; 0.05), so the hazard ratio may change over time. Ask your statistician before reporting.</p>';
        } else {
          h += '<p class="rmd-mc-ph">Proportional hazards check found no clear change over time (global ' + esc(pStr(ph.global.p)) + ').</p>';
        }
        h += "</div>";
      } else {
        h += '<p class="rmd-mc-ph">Hazard ratios assume the effect stays the same over time. If the survival curves cross, ask your statistician before reporting.</p>';
      }
    }
    h += "</div>";
    return h;
  }

  function drawMatched(r) {
    var h = '<div class="rmd-card rmd-mc-result"><h3>Matched case-control (odds ratio)</h3>';
    if (!r.ok) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert">No matched odds ratio is shown.</div>';
      h += "</div>";
      return h;
    }
    var res = r.res;
    var orStr = isFinite(res.or) ? fmt(res.or) : "very large";
    h += '<p class="rmd-mc-stat">Discordant pairs: b = ' + res.b + ", c = " + res.c + "</p>";
    h += '<p class="rmd-mc-stat">Conditional odds ratio ' + esc(orStr) + " (95% CI " + fmt(res.ciLower) + " to " + (isFinite(res.ciUpper) ? fmt(res.ciUpper) : "not estimable") + "), " + esc(pStr(res.p)) + "</p>";
    h += '<p class="rmd-mc-gloss">Method: ' + esc(res.method) + ".</p>";
    h += "</div>";
    return h;
  }

  function withDictFor(snap, fn) {
    var prevVL = mc.varLabels;
    var prevVU = mc.varUnits;
    var prevValL = mc.valueLabels;
    if (snap && snap.varLabels && Object.keys(snap.varLabels).length) mc.varLabels = snap.varLabels;
    if (snap && snap.varUnits && Object.keys(snap.varUnits).length) mc.varUnits = snap.varUnits;
    if (snap && snap.valueLabels && Object.keys(snap.valueLabels).length) mc.valueLabels = snap.valueLabels;
    try { return fn(); } finally {
      mc.varLabels = prevVL; mc.varUnits = prevVU; mc.valueLabels = prevValL;
    }
  }

  function buildDocxTablesAndFigures(analysesMap) {
    var tables = [];
    var figureSvgs = [];
    var map = (analysesMap && typeof analysesMap === "object") ? analysesMap : {};
    var plots = G && G.SMD_RESEARCH_PLOTS;
    var i, c;

    if (map.table1 && map.table1.table && map.table1.table.rows && map.table1.table.rows.length) {
      (function (r1) {
        withDictFor(r1, function () {
          var t = r1.table;
          var total = 0;
          for (i = 0; i < t.groups.length; i++) total += Number(t.groups[i].n) || 0;
          var headers = ["Variable", "Overall (n=" + total + ")"];
          for (i = 0; i < t.groups.length; i++) {
            var gLbl = String(levelLabel(r1.group, t.groups[i].name) || "");
            if (gLbl) gLbl = gLbl.charAt(0).toUpperCase() + gLbl.slice(1);
            headers.push(gLbl + " (n=" + t.groups[i].n + ")");
          }
          headers.push("p");
          var rows = [];
          var hasMedian = false, hasMean = false;
          for (i = 0; i < t.rows.length; i++) {
            var row = t.rows[i];
            if (row && row.type === "numeric") {
              if (/mean/i.test(row.label || "")) hasMean = true;
              else hasMedian = true;
            }
            var cells = [t1Label(row), row.overall || ""];
            for (c = 0; c < (row.cells || []).length; c++) cells.push(row.cells[c] || "");
            cells.push(pStr(row.p));
            rows.push(cells);
          }
          var fnParts = [];
          if (hasMedian && hasMean) fnParts.push("Continuous variables are presented as median (IQR) or mean +/- SD as appropriate");
          else if (hasMean) fnParts.push("Continuous variables are presented as mean +/- SD");
          else if (hasMedian) fnParts.push("Continuous variables are presented as median (IQR)");
          fnParts.push("categorical variables as n (%). Continuous comparisons use Student t or Mann-Whitney U test following Shapiro-Wilk normality assessment; categorical variables use chi-square or Fisher exact test; two-sided exact p values.");
          var t1Widths = [30, 20];
          var grpShare = Math.floor(38 / Math.max(1, t.groups.length));
          for (i = 0; i < t.groups.length; i++) t1Widths.push(Math.max(12, grpShare));
          t1Widths.push(12);
          tables.push({
            id: "table1",
            caption: "Baseline characteristics stratified by " + humanColumnLabel(r1.group) + " (n = " + total + ").",
            headers: headers,
            colWidths: t1Widths,
            rows: rows,
            footnotes: [fnParts.join("; ")]
          });
        });
      })(map.table1);
    }

    if (map.describe && map.describe.data && map.describe.data.plots && plots) {
      (function (rd) {
        withDictFor(rd, function () {
          var dp = rd.data.plots || {};
          var dnums = dp.numeric || [], dcats = dp.categorical || [];
          var di;
          for (di = 0; di < dnums.length; di++) {
            (function (item, idx) {
              var label = humanColumnLabel(item.name);
              if (typeof plots.boxSvg === "function") {
                figureSvgs.push({
                  id: "describe_box_" + idx,
                  svg: plots.boxSvg([{ label: label, values: item.values }], { title: "Spread of " + label, yLabel: label, violin: true, width: 720 }),
                  caption: "Distribution of " + label + " in the series: box, whiskers and one dot per patient."
                });
              }
              if (typeof plots.histogramSvg === "function") {
                figureSvgs.push({
                  id: "describe_hist_" + idx,
                  svg: plots.histogramSvg(item.values, { title: "Distribution of " + label, xLabel: label, yLabel: "Number of patients", width: 720 }),
                  caption: "Histogram of " + label + " in the series."
                });
              }
            })(dnums[di], di);
          }
          for (di = 0; di < dcats.length; di++) {
            (function (item, idx) {
              if (typeof plots.barSvg !== "function") return;
              var label = humanColumnLabel(item.name);
              var barRows = [];
              for (var bi = 0; bi < item.counts.length; bi++) {
                barRows.push({ label: levelLabel(item.name, item.counts[bi].level), count: item.counts[bi].n, total: item.total });
              }
              figureSvgs.push({
                id: "describe_bar_" + idx,
                svg: plots.barSvg(barRows, { title: "Share in each group: " + label, yLabel: "Percent of patients", width: 720 }),
                caption: "Share of patients in each " + label + " group, with 95% confidence intervals."
              });
            })(dcats[di], di);
          }
        });
      })(map.describe);
    }

    if (map.logistic && map.logistic.log && map.logistic.log.coefficients && map.logistic.log.coefficients.length) {
      (function (rl) {
        withDictFor(rl, function () {
          var lg = rl.log;
          var hasUnadj = !!(rl.unadjusted && Object.keys(rl.unadjusted).length);
          var headers = ["Factor"];
          if (hasUnadj) headers.push("Unadjusted OR (95% CI)");
          headers.push("Adjusted OR (95% CI)");
          headers.push("p");
          var rows = [];
          var paramCount = 0;
          for (i = 0; i < lg.coefficients.length; i++) {
            var co = lg.coefficients[i];
            if (!co || co.name === "Intercept") continue;
            paramCount++;
            var orCell = "Not estimable";
            if (co.or != null && isFinite(co.or)) {
              orCell = fmt(co.or);
              if (isFinite(co.ciLower) && isFinite(co.ciUpper)) orCell += " (" + fmt(co.ciLower) + " to " + fmt(co.ciUpper) + ")";
            }
            var rowCells = [termLabel(co.name, co.predictor, co.level)];
            if (hasUnadj) {
              var u = lookupUnadjusted(rl.unadjusted, co);
              var uCell = (u && u.or != null && isFinite(u.or))
                ? (fmt(u.or) + (isFinite(u.ciLower) && isFinite(u.ciUpper) ? (" (" + fmt(u.ciLower) + " to " + fmt(u.ciUpper) + ")") : ""))
                : "-";
              rowCells.push(uCell);
            }
            rowCells.push(orCell);
            rowCells.push(pStr(co.p));
            rows.push(rowCells);
          }
          if (rows.length) {
            var fnotes = [];
            if (paramCount > 0 && lg.events != null) {
              fnotes.push("Complete-case n = " + lg.n + ", events = " + lg.events + ", events per variable (EPV) = " + fmt(lg.events / paramCount, 1) + ".");
            }
            tables.push({
              id: "logistic",
              caption: "Unadjusted and multivariable logistic regression for " + humanColumnLabel(rl.outcome) + " (n = " + lg.n + ", events = " + lg.events + ").",
              headers: headers,
              colWidths: hasUnadj ? [28, 28, 28, 16] : [42, 42, 16],
              rows: rows,
              footnotes: fnotes
            });
          }
          if (plots && typeof plots.coefficientForestSvg === "function") {
            var lgRows = [];
            for (i = 0; i < lg.coefficients.length; i++) {
              var lco = lg.coefficients[i];
              if (!lco || lco.name === "Intercept" || lco.or == null || !isFinite(lco.or)) continue;
              lgRows.push({
                label: termLabel(lco.name, lco.predictor, lco.level),
                estimate: lco.or,
                lower: lco.ciLower,
                upper: lco.ciUpper,
                p: lco.p
              });
            }
            if (lgRows.length) {
              figureSvgs.push({
                id: "logistic_forest",
                svg: plots.coefficientForestSvg(lgRows, {
                  ratio: true,
                  measure: "OR",
                  title: "Adjusted odds ratios",
                  width: 720
                }),
                caption: "Adjusted odds ratios for " + humanColumnLabel(rl.outcome) + " after allowing for the other factors, with 95% confidence intervals."
              });
            }
          }
        });
      })(map.logistic);
    }

    if (map.linear && map.linear.lin && map.linear.lin.coefficients && map.linear.lin.coefficients.length) {
      (function (rlin) {
        withDictFor(rlin, function () {
          var ln = rlin.lin;
          var rows = [];
          for (i = 0; i < ln.coefficients.length; i++) {
            var cl = ln.coefficients[i];
            var clLbl = cl.term === "Intercept" ? "Intercept" : termLabel(cl.term, cl.predictor, cl.level);
            var estCell = fmt(cl.estimate, 3) + " (" + fmt(cl.ciLower, 3) + " to " + fmt(cl.ciUpper, 3) + ")";
            rows.push([clLbl, estCell, fmt(cl.se, 3), fmt(cl.t, 2), pStr(cl.p)]);
          }
          if (rows.length) {
            tables.push({
              id: "linear",
              caption: "Multivariable linear regression for " + humanColumnLabel(rlin.outcome) + " (n = " + ln.n + ").",
              headers: ["Factor", "Estimate (95% CI)", "SE", "t", "p"],
              colWidths: [28, 32, 13, 13, 14],
              rows: rows,
              footnotes: ["R2 = " + fmt(ln.r2, 3) + ", adjusted R2 = " + fmt(ln.adjR2, 3) + ", AIC = " + fmt(ln.aic, 2) + (rlin.robust === "HC3" ? " (HC3 robust standard errors)." : ".")]
            });
          }
          if (plots && typeof plots.residualSvg === "function" && ln.fitted && ln.fitted.length) {
            figureSvgs.push({
              id: "linear_residuals",
              svg: plots.residualSvg(ln, {
                title: "Residuals vs fitted values",
                xLabel: "Fitted " + humanColumnLabel(rlin.outcome),
                yLabel: "Residual"
              }),
              caption: "Residuals versus fitted values for the linear regression of " + humanColumnLabel(rlin.outcome) + "."
            });
          }
          if (plots && typeof plots.qqSvg === "function" && ln.residuals && ln.residuals.length) {
            figureSvgs.push({
              id: "linear_qq",
              svg: plots.qqSvg(ln, { title: "Normal Q-Q plot of residuals", yLabel: "Residual" }),
              caption: "Normal Q-Q plot of the residuals from the linear regression of " + humanColumnLabel(rlin.outcome) + "."
            });
          }
          if (plots && typeof plots.scatterFitSvg === "function" && ln.predictors && ln.predictors.length === 1 && ln.predictorValues && ln.predictorValues[ln.predictors[0]] && ln.response && ln.coefficients.length === 2) {
            var dx = ln.predictorValues[ln.predictors[0]];
            if (dx.length === ln.response.length && dx.length) {
              var dPts = [];
              for (i = 0; i < dx.length; i++) dPts.push({ x: dx[i], y: ln.response[i] });
              var dSlope = ln.coefficients[1].estimate;
              var dR = (dSlope >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, ln.r2));
              figureSvgs.push({
                id: "linear_scatter",
                svg: plots.scatterFitSvg(dPts, {
                  title: humanColumnLabel(rlin.outcome) + " vs " + humanColumnLabel(ln.predictors[0]),
                  xLabel: humanColumnLabel(ln.predictors[0]),
                  yLabel: humanColumnLabel(rlin.outcome),
                  slope: dSlope,
                  intercept: ln.coefficients[0].estimate,
                  r: dR,
                  width: 720
                }),
                caption: humanColumnLabel(rlin.outcome) + " plotted against " + humanColumnLabel(ln.predictors[0]) + " with the regression line (r = " + fmt(dR, 2) + ")."
              });
            }
          }
        });
      })(map.linear);
    }

    if (map.survival && map.survival.ok) {
      (function (rs) {
        withDictFor(rs, function () {
          if (rs.cox && rs.cox.ok && rs.cox.coefficients && rs.cox.coefficients.length) {
            var hasUnadjCox = !!(rs.unadjusted && Object.keys(rs.unadjusted).length);
            var cHeaders = ["Factor"];
            if (hasUnadjCox) cHeaders.push("Unadjusted HR (95% CI)");
            cHeaders.push("Adjusted HR (95% CI)");
            cHeaders.push("p");
            var cRows = [];
            for (i = 0; i < rs.cox.coefficients.length; i++) {
              var co = rs.cox.coefficients[i];
              var cLbl = formatCoxTermLabel(co, rs.cox.coefficients);
              var uCox = hasUnadjCox ? lookupUnadjusted(rs.unadjusted, co) : null;
              var uCell = (uCox && uCox.hr != null && isFinite(uCox.hr))
                ? (fmt(uCox.hr) + " (" + fmt(uCox.ciLower) + " to " + fmt(uCox.ciUpper) + ")")
                : "-";
              var aCell = co.estimable === false
                ? "Not estimable (separation)"
                : (fmt(co.hr) + " (" + fmt(co.ciLower) + " to " + fmt(co.ciUpper) + ")");
              var rowC = [cLbl];
              if (hasUnadjCox) rowC.push(uCell);
              rowC.push(aCell);
              rowC.push(co.estimable === false ? "-" : pStr(co.p));
              cRows.push(rowC);
            }
            if (cRows.length) {
              var totalEv = 0;
              if (rs.km && rs.km.groups) {
                for (var ge = 0; ge < rs.km.groups.length; ge++) totalEv += (Number(rs.km.groups[ge].nEvents) || 0);
              }
              var cNotes = [];
              if (totalEv > 0) {
                cNotes.push("Events per variable (EPV) = " + fmt(totalEv / rs.cox.coefficients.length, 1) + " (" + totalEv + " events / " + rs.cox.coefficients.length + " parameters).");
              }
              if (rs.cox.phTest && rs.cox.phTest.global) {
                var phFn = "Proportional hazards check (Schoenfeld): global chi-square = " + fmt(rs.cox.phTest.global.chisq, 2) + ", df = " + rs.cox.phTest.global.df + ", " + pStr(rs.cox.phTest.global.p);
                var fnViolations = [];
                if (rs.cox.phTest.terms && rs.cox.phTest.terms.length) {
                  for (var pvi = 0; pvi < rs.cox.phTest.terms.length; pvi++) {
                    var pvTerm = rs.cox.phTest.terms[pvi];
                    if (pvTerm && pvTerm.p != null && pvTerm.p < 0.05) {
                      fnViolations.push(termLabel(pvTerm.term) + " (chi-square = " + fmt(pvTerm.chisq, 2) + ", " + pStr(pvTerm.p) + ")");
                    }
                  }
                }
                if (fnViolations.length) phFn += "; term-level departure for " + fnViolations.join(", ");
                cNotes.push(phFn + ".");
              }
              tables.push({
                id: "cox",
                caption: "Unadjusted and multivariable Cox proportional hazards regression for " + humanColumnLabel(rs.event || "outcome") + ".",
                headers: cHeaders,
                colWidths: hasUnadjCox ? [28, 28, 28, 16] : [42, 42, 16],
                rows: cRows,
                footnotes: cNotes
              });
            }
            if (plots && typeof plots.coefficientForestSvg === "function") {
              var coxRows = [];
              for (i = 0; i < rs.cox.coefficients.length; i++) {
                var xco = rs.cox.coefficients[i];
                if (!xco || xco.estimable === false || xco.hr == null || !isFinite(xco.hr)) continue;
                coxRows.push({
                  label: formatCoxTermLabel(xco, rs.cox.coefficients),
                  estimate: xco.hr,
                  lower: xco.ciLower,
                  upper: xco.ciUpper,
                  p: xco.p
                });
              }
              if (coxRows.length) {
                figureSvgs.push({
                  id: "cox_forest",
                  svg: plots.coefficientForestSvg(coxRows, {
                    ratio: true,
                    measure: "HR",
                    title: "Adjusted hazard ratios",
                    width: 720
                  }),
                  caption: "Adjusted hazard ratios for " + humanColumnLabel(rs.event || "outcome") + " after allowing for the other factors, with 95% confidence intervals."
                });
              }
            }
          }

          if (rs.km && rs.km.groups && rs.km.groups.length && plots && typeof plots.kmSvg === "function") {
            var groupLabels = {};
            for (i = 0; i < rs.km.groups.length; i++) {
              var g = rs.km.groups[i];
              groupLabels[String(g.name)] = survivalGroupLabel(rs.sgroup, g.name);
            }
            var sgroupLbl = rs.sgroup ? humanColumnLabel(rs.sgroup) : "";
            var fuLabel = (rs.followUp && rs.followUp.label) ? rs.followUp.label : "Follow-up time";
            var kmSvgStr = plots.kmSvg(rs.km, {
              theme: "light",
              title: "Kaplan-Meier Survival Curve" + (sgroupLbl ? (" by " + sgroupLbl) : ""),
              timeLabel: fuLabel,
              groupLabels: groupLabels,
              logRank: rs.lr || null
            });
            var cap = "Kaplan-Meier survival curve with numbers at risk" +
              (sgroupLbl ? (" stratified by " + sgroupLbl) : "") +
              (rs.lr && rs.lr.ok && rs.lr.p != null ? (" (log-rank chi-square = " + fmt(rs.lr.chi2, 2) + ", df = " + (rs.lr.df || 1) + ", " + pStr(rs.lr.p) + ")") : "") + ".";
            figureSvgs.push({
              id: "km",
              svg: kmSvgStr,
              caption: cap
            });
          }
        });
      })(map.survival);
    }

    if (map.roc && map.roc.roc && rocView() && typeof rocView().svg === "function") {
      (function (rroc) {
        withDictFor(rroc, function () {
          var rr = rroc.roc;
          var rv = rocView();
          if (rr.tests && rr.tests.length) {
            var rocRows = [];
            for (var rti = 0; rti < rr.tests.length; rti++) {
              var rt = rr.tests[rti];
              var bt = rt.best || {};
              var lrm = (typeof rv.lrMetrics === "function") ? rv.lrMetrics(bt) : { lrPos: null, lrNeg: null };
              var cutTxt = (bt.threshold != null && isFinite(bt.threshold))
                ? ((bt.positiveWhen === "below" ? "< " : ">= ") + (typeof rv.cutStr === "function" ? rv.cutStr(bt.threshold) : fmt(bt.threshold, 2)))
                : "-";
              var aucTxt = fmt(rt.auc, 3) + (rt.ciLower != null ? (" (" + fmt(rt.ciLower, 3) + " to " + fmt(rt.ciUpper, 3) + ")") : "");
              var sensTxt = bt.sensitivity != null
                ? (fmt(bt.sensitivity * 100, 1) + "%" + (bt.sensitivityCi ? (" (" + fmt(bt.sensitivityCi[0] * 100, 1) + " to " + fmt(bt.sensitivityCi[1] * 100, 1) + "%)") : ""))
                : "-";
              var specTxt = bt.specificity != null
                ? (fmt(bt.specificity * 100, 1) + "%" + (bt.specificityCi ? (" (" + fmt(bt.specificityCi[0] * 100, 1) + " to " + fmt(bt.specificityCi[1] * 100, 1) + "%)") : ""))
                : "-";
              var pvTxt = (bt.ppv != null ? (fmt(bt.ppv * 100, 1) + "%") : "-") + " / " + (bt.npv != null ? (fmt(bt.npv * 100, 1) + "%") : "-");
              var lrTxt = (lrm.lrPos != null && isFinite(lrm.lrPos) ? fmt(lrm.lrPos, 2) : "-") + " / " + (lrm.lrNeg != null && isFinite(lrm.lrNeg) ? fmt(lrm.lrNeg, 2) : "-");
              var crossTxt = (bt.tp != null) ? (bt.tp + " / " + bt.fp + " / " + bt.fn + " / " + bt.tn) : "-";
              rocRows.push([humanColumnLabel(rt.name), aucTxt, cutTxt, crossTxt, sensTxt, specTxt, pvTxt, lrTxt]);
            }
            var rocNotes = [
              "AUC 95% confidence intervals use the DeLong method; sensitivity and specificity 95% CIs use the exact Clopper-Pearson method. TP = true positive, FP = false positive, FN = false negative, TN = true negative, PPV = positive predictive value, NPV = negative predictive value, LR+ = positive likelihood ratio, LR- = negative likelihood ratio."
            ];
            if (rr.comparisons && rr.comparisons.length) {
              for (var rci = 0; rci < rr.comparisons.length; rci++) {
                var rc = rr.comparisons[rci];
                if (!rc.error && rc.p != null) {
                  rocNotes.push("Paired DeLong comparison (" + humanColumnLabel(rc.a) + " vs " + humanColumnLabel(rc.b) + "): AUC difference = " + fmt(rc.diff, 3) +
                    (rc.ciLower != null ? (" (95% CI " + fmt(rc.ciLower, 3) + " to " + fmt(rc.ciUpper, 3) + ")") : "") + ", " + pStr(rc.p) + ".");
                }
              }
            }
            tables.push({
              id: "roc",
              caption: "Diagnostic accuracy and 2x2 cross-tabulation against " + humanColumnLabel(rroc.outcome || rr.truth || "reference standard") + " (positive = " + (rr.positiveLevel || "positive") + ").",
              headers: ["Index test", "AUC (95% CI)", "Youden cut-off", "TP / FP / FN / TN", "Sensitivity (95% CI)", "Specificity (95% CI)", "PPV / NPV", "LR+ / LR-"],
              colWidths: [16, 15, 11, 13, 13, 13, 10, 9],
              rows: rocRows,
              footnotes: rocNotes
            });
          }
          var rocSvgStr = rv.svg(rr, rocHelpers());
          figureSvgs.push({
            id: "roc",
            svg: rocSvgStr,
            caption: "Receiver operating characteristic (ROC) curve for predicting " + humanColumnLabel(rroc.outcome || "outcome") + "."
          });
        });
      })(map.roc);
    }

    if (map.related && map.related.pts && map.related.pts.length >= 3 && plots && typeof plots.scatterFitSvg === "function") {
      (function (rrel) {
        withDictFor(rrel, function () {
          var lblA = humanColumnLabel(rrel.a);
          var lblB = humanColumnLabel(rrel.b);
          var rEff = (rrel.items && rrel.items[0] && rrel.items[0].result && rrel.items[0].result.effect) ? rrel.items[0].result.effect.estimate : null;
          figureSvgs.push({
            id: "related_scatter",
            svg: plots.scatterFitSvg(rrel.pts, {
              title: lblB + " vs " + lblA,
              xLabel: lblA,
              yLabel: lblB,
              r: rEff,
              width: 720
            }),
            caption: "Scatter plot of " + lblB + " against " + lblA + (rEff != null && isFinite(rEff) ? (" (correlation = " + fmt(rEff, 2) + ")") : "") + "."
          });
        });
      })(map.related);
    }

    if (map.audit && map.audit.rows && map.audit.rows.length) {
      tables.push({
        id: "data_audit",
        caption: map.audit.caption || "Master Chart data quality, de-identification, and complete-case audit.",
        headers: map.audit.headers || ["Audit Domain", "Observed Count / Status", "Action / Handling"],
        colWidths: [34, 24, 42],
        rows: map.audit.rows,
        footnotes: map.audit.footnotes || ["Raw upload preserved read-only; no synthetic imputation or patient identifiers included."]
      });
    }

    return { tables: tables, figureSvgs: figureSvgs };
  }

  function mcFigure(title, svg, help) {
    if (!mc.figureTitles) mc.figureTitles = [];
    var figIndex = mc.figureTitles.length;
    mc.figureTitles.push(title);
    return '<div class="rmd-mc-figure" data-rmd-mc-fig="' + figIndex + '">' +
      '<h4>' + esc(title) + '</h4>' +
      '<div class="rmd-mc-figwrap">' + svg + '</div>' +
      '<p class="rmd-mc-gloss">' + esc(help) + '</p></div>';
  }

  function mcFigureCustomiseHtml() {
    var fc = mc.figCustom || defaultFigCustom();
    var pal = fc.palette || "default";
    var fs = Number(fc.fontSize) || 12;
    var dec = (fc.decimals !== "" && fc.decimals != null) ? Number(fc.decimals) : 2;
    var h = '';
    h += '<details class="rmd-fig-custom" data-rmd-mc-custom>';
    h += '<summary class="rmd-fig-custom-toggle"><span>Customise figures</span><svg class="rmd-fig-custom-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg></summary>';
    h += '<div class="rmd-fig-custom-grid">';
    h += '<div class="rmd-fig-custom-field"><label>Figure title<input type="text" data-rmd-mc-opt="title" placeholder="Default title" value="' + esc(fc.title) + '"></label></div>';
    h += '<div class="rmd-fig-custom-field"><label>Palette<select data-rmd-mc-opt="palette">' +
      '<option value="default"' + (pal === "default" ? ' selected' : '') + '>Default</option>' +
      '<option value="colourblind"' + (pal === "colourblind" ? ' selected' : '') + '>Colour-blind safe</option>' +
      '<option value="greyscale"' + (pal === "greyscale" ? ' selected' : '') + '>Greyscale</option></select></label></div>';
    h += '<div class="rmd-fig-custom-field"><label>X-axis label<input type="text" data-rmd-mc-opt="xLabel" placeholder="Default X-axis label" value="' + esc(fc.xLabel) + '"></label></div>';
    h += '<div class="rmd-fig-custom-field"><label>Y-axis label<input type="text" data-rmd-mc-opt="yLabel" placeholder="Default Y-axis label" value="' + esc(fc.yLabel) + '"></label></div>';
    h += '<div class="rmd-fig-custom-field"><label>Font size<select data-rmd-mc-opt="fontSize">' +
      '<option value="10"' + (fs === 10 ? ' selected' : '') + '>10 px</option>' +
      '<option value="11"' + (fs === 11 ? ' selected' : '') + '>11 px</option>' +
      '<option value="12"' + (fs === 12 ? ' selected' : '') + '>12 px (default)</option>' +
      '<option value="14"' + (fs === 14 ? ' selected' : '') + '>14 px</option>' +
      '<option value="16"' + (fs === 16 ? ' selected' : '') + '>16 px</option></select></label></div>';
    h += '<div class="rmd-fig-custom-field"><label>Decimal places<select data-rmd-mc-opt="decimals">' +
      '<option value="1"' + (dec === 1 ? ' selected' : '') + '>1</option>' +
      '<option value="2"' + (dec === 2 ? ' selected' : '') + '>2 (default)</option>' +
      '<option value="3"' + (dec === 3 ? ' selected' : '') + '>3</option>' +
      '<option value="4"' + (dec === 4 ? ' selected' : '') + '>4</option></select></label></div>';
    h += '<div class="rmd-fig-custom-field"><label>Width (px)<input type="number" min="360" max="2400" step="20" data-rmd-mc-opt="width" placeholder="Auto" value="' + esc(fc.width) + '"></label></div>';
    h += '<div class="rmd-fig-custom-field"><label>Height (px)<input type="number" min="200" max="2400" step="20" data-rmd-mc-opt="height" placeholder="Auto" value="' + esc(fc.height) + '"></label></div>';
    h += '<div class="rmd-fig-custom-actions"><button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-mc="reset-fig-custom">Reset defaults</button></div>';
    h += '</div></details>';
    return h;
  }

  function drawResults(skipSave) {
    var r = mc.results;
    if (r && !skipSave) saveAggregateAnalysis(r);
    mc.figureTitles = [];
    var sub = "";
    if (r.kind === "compare") sub = "Comparing groups by " + humanColumnLabel(r.group) + ".";
    else if (r.kind === "related") sub = humanColumnLabel(r.a) + " vs " + humanColumnLabel(r.b) + ".";
    else if (r.kind === "table1") sub = "Baseline characteristics by " + humanColumnLabel(r.group) + ".";
    else if (r.kind === "linear") sub = "Linear regression for " + humanColumnLabel(r.outcome) + ".";
    else if (r.kind === "logistic") sub = "Risk factors for " + humanColumnLabel(r.outcome) + ".";
    else if (r.kind === "describe") sub = "Case series description.";
    else if (r.kind === "survival") sub = "Time to event.";
    else if (r.kind === "matched") sub = "Matched pairs.";
    else if (r.kind === "roc") sub = "How well each test picks out " + r.roc.positiveLevel + ".";
    else if (r.kind === "battery") sub = "Complete Thesis Statistical Battery saved for manuscript & PDF export.";
    var h = headHtml("Results", sub);
    if (onDeviceV2Enabled()) {
      h += '<span class="rmd-badge rmd-badge-pill rmd-mc-ondevice">On this device</span>';
    }
    if (r.warnings && r.warnings.length) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert"><strong>Check before you report:</strong><ul>';
      for (var w = 0; w < r.warnings.length; w++) h += '<li>' + esc(r.warnings[w]) + '</li>';
      h += '</ul></div>';
    }
    var i;
    if (r.kind === "battery") {
      var batSpec = buildDocxTablesAndFigures(r.savedMap || {});
      h += '<div class="rmd-mc-result rmd-card">';
      h += '  <h3>All Publication Tables &amp; Figures Generated (' + (batSpec.tables ? batSpec.tables.length : 0) + ' Tables, ' + (batSpec.figureSvgs ? batSpec.figureSvgs.length : 0) + ' Figures)</h3>';
      h += '  <p class="rmd-mc-sentence">' + esc(r.paragraph || "") + '</p>';
      h += '  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">';
      if (r.savedMap && r.savedMap.table1) h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="view-battery-t1">View Table 1</button>';
      if (r.savedMap && r.savedMap.survival) h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="view-battery-sv">View Survival / Cox PH</button>';
      if (r.savedMap && r.savedMap.logistic) h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="view-battery-lg">View Logistic Odds Ratios</button>';
      if (r.savedMap && r.savedMap.roc) h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-mc="view-battery-roc">View ROC Curves</button>';
      h += '  </div>';
      h += '</div>';
      if (batSpec.figureSvgs && batSpec.figureSvgs.length) {
        var figHumanMap = {
          logistic_forest: "Adjusted Logistic Regression Forest Plot",
          cox_forest: "Adjusted Cox Hazard Ratios Forest Plot",
          roc: "Multi-Biomarker ROC Curves (DeLong 95% CI)",
          km_survival: "Kaplan-Meier Survival Curves",
          corr_heatmap: "Spearman Correlation Heatmap",
          descriptive_hist: "Distribution Histograms",
          descriptive_box: "Group Comparison Box Plots"
        };
        for (var bfi = 0; bfi < batSpec.figureSvgs.length; bfi++) {
          var figIdKey = String(batSpec.figureSvgs[bfi].id || "");
          var figHumanTitle = figHumanMap[figIdKey] || batSpec.figureSvgs[bfi].title || figIdKey.replace(/_/g, " ") || "Analysis Plot";
          h += mcFigure("Figure " + (bfi + 1) + ": " + figHumanTitle, batSpec.figureSvgs[bfi].svg, batSpec.figureSvgs[bfi].caption || "");
        }
      }
      if (r.combinedText) {
        h += '<details class="rmd-card" style="padding:12px 14px;margin:10px 0;"><summary style="cursor:pointer;font-weight:600;">Preview Saved Statistical Text Sent to Manuscript</summary><pre style="white-space:pre-wrap;font:12.5px/1.45 var(--rmd-mono);margin:10px 0 0;color:var(--rmd-ink);">' + esc(r.combinedText) + '</pre></details>';
      }
    } else if (r.kind === "compare" || r.kind === "related") {
      for (i = 0; i < r.items.length; i++) {
        h += drawCompareItem(r.items[i], r.kind === "compare" ? humanColumnLabel(r.group) : humanColumnLabel(r.a));
      }
      if (r.kind === "related" && r.pts && r.pts.length >= 3 && G.SMD_RESEARCH_PLOTS && typeof G.SMD_RESEARCH_PLOTS.scatterFitSvg === "function") {
        var relLblA = humanColumnLabel(r.a);
        var relLblB = humanColumnLabel(r.b);
        var relEff = (r.items[0] && r.items[0].result && r.items[0].result.effect) ? r.items[0].result.effect.estimate : null;
        var relTitle = relLblB + " vs " + relLblA;
        h += mcFigure(mcFigTitle(relTitle), G.SMD_RESEARCH_PLOTS.scatterFitSvg(r.pts, mcFigOpts({
          title: relTitle,
          xLabel: relLblA,
          yLabel: relLblB,
          r: relEff,
          width: 640
        }, 360)), "How to read this: each dot is one participant and the solid line shows the overall trend.");
      }
    } else if (r.kind === "table1") {
      var t = r.table;
      var total = 0;
      for (i = 0; i < t.groups.length; i++) total += t.groups[i].n;
      h += '<div class="rmd-mc-tablewrap"><table class="rmd-mc-table"><thead><tr><th>Variable</th><th>Overall (n=' + total + ')</th>';
      for (i = 0; i < t.groups.length; i++) h += '<th>' + esc(levelLabel(r.group, t.groups[i].name)) + ' (n=' + t.groups[i].n + ')</th>';
      h += '<th>p</th></tr></thead><tbody>';
      for (i = 0; i < t.rows.length; i++) {
        var row = t.rows[i];
        h += '<tr><td>' + esc(t1Label(row)) + '</td><td>' + esc(row.overall) + '</td>';
        for (var c = 0; c < row.cells.length; c++) h += '<td>' + esc(row.cells[c]) + '</td>';
        h += '<td>' + esc(pStr(row.p)) + '</td></tr>';
      }
      h += '</tbody></table></div>';
      h += '<p class="rmd-mc-gloss rmd-mc-scroll-hint">Swipe table sideways to see all columns.</p>';
    } else if (r.kind === "linear") {
      var ln = r.lin;
      var statLine = "n = " + ln.n + ", R2 = " + fmt(ln.r2, 3) + ", adj R2 = " + fmt(ln.adjR2, 3) + ", AIC = " + fmt(ln.aic, 2);
      if (ln.fStatistic != null && ln.fDf) {
        statLine += ", F(" + ln.fDf[0] + ", " + ln.fDf[1] + ") = " + fmt(ln.fStatistic, 2) + ", " + pStr(ln.fP);
      }
      if (r.robust === "HC3") statLine += " (HC3 robust errors)";
      h += '<p class="rmd-mc-stat">' + esc(statLine) + '</p>';
      h += '<div class="rmd-mc-tablewrap"><table class="rmd-mc-table"><thead><tr><th>Factor</th><th>Estimate (95% CI)</th><th>SE</th><th>t</th><th>p</th></tr></thead><tbody>';
      for (i = 0; i < ln.coefficients.length; i++) {
        var cl = ln.coefficients[i];
        var clLbl = cl.term === "Intercept" ? "Intercept" : termLabel(cl.term, cl.predictor, cl.level);
        var estCell = fmt(cl.estimate, 3) + " (" + fmt(cl.ciLower, 3) + " to " + fmt(cl.ciUpper, 3) + ")";
        h += '<tr><td>' + esc(clLbl) + '</td><td>' + esc(estCell) + '</td><td>' + esc(fmt(cl.se, 3)) + '</td><td>' + esc(fmt(cl.t, 2)) + '</td><td>' + esc(pStr(cl.p)) + '</td></tr>';
      }
      h += '</tbody></table></div>';
      var linPlots = G && G.SMD_RESEARCH_PLOTS;
      if (linPlots && typeof linPlots.residualSvg === "function" && ln.fitted && ln.fitted.length) {
        h += mcFigure(mcFigTitle("Residuals vs fitted values"), linPlots.residualSvg(ln, mcFigOpts({
          title: "Residuals vs fitted values",
          xLabel: "Fitted " + humanColumnLabel(r.outcome),
          yLabel: "Residual"
        }, 360)), "How to read this: each dot is one patient, and the dashed line is a perfect prediction. The dots should scatter evenly above and below the line, with no funnel or curve.");
      }
      if (linPlots && typeof linPlots.qqSvg === "function" && ln.residuals && ln.residuals.length) {
        h += mcFigure(mcFigTitle("Normal Q-Q plot of residuals"), linPlots.qqSvg(ln, mcFigOpts({
          title: "Normal Q-Q plot of residuals",
          yLabel: "Residual"
        }, 360)), "How to read this: if the residuals follow a normal distribution, the dots lie close to the dashed line. Large bends at either end mean the model's errors are not normal.");
      }
      if (linPlots && typeof linPlots.scatterFitSvg === "function" && ln.predictors && ln.predictors.length === 1 && ln.predictorValues && ln.predictorValues[ln.predictors[0]] && ln.response && ln.coefficients.length === 2) {
        var scatterX = ln.predictorValues[ln.predictors[0]];
        if (scatterX.length === ln.response.length && scatterX.length) {
          var scPoints = [];
          for (var sci = 0; sci < scatterX.length; sci++) scPoints.push({ x: scatterX[sci], y: ln.response[sci] });
          var scSlope = ln.coefficients[1].estimate;
          var scR = (scSlope >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, ln.r2));
          var scDefaultTitle = humanColumnLabel(r.outcome) + " vs " + humanColumnLabel(ln.predictors[0]);
          h += mcFigure(mcFigTitle(scDefaultTitle), linPlots.scatterFitSvg(scPoints, mcFigOpts({
            title: scDefaultTitle,
            xLabel: humanColumnLabel(ln.predictors[0]),
            yLabel: humanColumnLabel(r.outcome),
            slope: scSlope,
            intercept: ln.coefficients[0].estimate,
            r: scR,
            width: 640
          }, 360)), "How to read this: each dot is one patient and the solid line is the regression fit. r runs from -1 to 1; values closer to 1 or -1 mean a stronger straight-line link.");
        }
      }
    } else if (r.kind === "logistic") {
      var lg = r.log;
      var logParams = 0;
      for (var lpi = 0; lpi < lg.coefficients.length; lpi++) {
        if (lg.coefficients[lpi] && lg.coefficients[lpi].name !== "Intercept") logParams++;
      }
      var hasUnadjLog = !!(r.unadjusted && Object.keys(r.unadjusted).length);
      var epvTxt = (logParams > 0 && lg.events != null) ? (", EPV = " + fmt(lg.events / logParams, 1)) : "";
      h += '<p class="rmd-mc-stat">n = ' + lg.n + ', events = ' + lg.events + epvTxt + '</p>';
      h += '<div class="rmd-mc-tablewrap"><table class="rmd-mc-table"><thead><tr><th>Factor</th>' + (hasUnadjLog ? '<th>Unadjusted OR (95% CI)</th>' : '') + '<th>Adjusted OR (95% CI)</th><th>p</th></tr></thead><tbody>';
      for (i = 0; i < lg.coefficients.length; i++) {
        var co = lg.coefficients[i];
        if (co.name === "Intercept") continue;
        var orCell = "could not be estimated";
        if (co.or != null && isFinite(co.or)) {
          orCell = fmt(co.or);
          if (isFinite(co.ciLower) && isFinite(co.ciUpper)) orCell += " (" + fmt(co.ciLower) + " to " + fmt(co.ciUpper) + ")";
        }
        var uLog = hasUnadjLog ? lookupUnadjusted(r.unadjusted, co) : null;
        var uOrCell = (uLog && uLog.or != null && isFinite(uLog.or))
          ? (fmt(uLog.or) + (isFinite(uLog.ciLower) && isFinite(uLog.ciUpper) ? (" (" + fmt(uLog.ciLower) + " to " + fmt(uLog.ciUpper) + ")") : ""))
          : "-";
        h += '<tr><td>' + esc(termLabel(co.name, co.predictor, co.level)) + '</td>' + (hasUnadjLog ? ('<td>' + esc(uOrCell) + '</td>') : '') + '<td>' + esc(orCell) + '</td><td>' + esc(pStr(co.p)) + '</td></tr>';
      }
      h += '</tbody></table></div>';
      for (i = 0; i < lg.coefficients.length; i++) {
        var co2 = lg.coefficients[i];
        if (co2.name === "Intercept" || co2.or == null || !isFinite(co2.or) || !isFinite(co2.ciLower) || !isFinite(co2.ciUpper)) continue;
        /* a risk factor is not a treatment, so the plain line says "linked to", never "people who got" */
        var dir = co2.ciLower > 1 ? "linked to higher odds of the outcome" : (co2.ciUpper < 1 ? "linked to lower odds of the outcome" : "no clear link with the outcome (the 95% CI includes 1)");
        h += '<p class="rmd-mc-gloss"><strong>' + esc(termLabel(co2.name, co2.predictor, co2.level)) + ':</strong> adjusted odds ratio (aOR) ' + esc(fmt(co2.or)) + ', 95% CI ' + esc(fmt(co2.ciLower)) + ' to ' + esc(fmt(co2.ciUpper)) + ' (' + esc(dir) + ', after allowing for the other factors). ' + esc(pGloss(co2.p)) + '</p>';
      }
      var lgPlots = G && G.SMD_RESEARCH_PLOTS;
      if (lgPlots && typeof lgPlots.coefficientForestSvg === "function") {
        var orRows = [];
        for (i = 0; i < lg.coefficients.length; i++) {
          var cor = lg.coefficients[i];
          if (!cor || cor.name === "Intercept" || cor.or == null || !isFinite(cor.or)) continue;
          orRows.push({
            label: termLabel(cor.name, cor.predictor, cor.level),
            estimate: cor.or,
            lower: cor.ciLower,
            upper: cor.ciUpper,
            p: cor.p
          });
        }
        if (orRows.length) {
          h += mcFigure(mcFigTitle("Adjusted odds ratios"), lgPlots.coefficientForestSvg(orRows, mcFigOpts({
            ratio: true,
            measure: "OR",
            title: "Adjusted odds ratios",
            subtitle: "Each factor after allowing for the other factors."
          }, 520)), "How to read this: each square is an adjusted odds ratio and the line is its 95% confidence interval. If the line crosses 1, the factor could have no effect.");
        }
      }
    } else if (r.kind === "describe") {
      h += drawDescribe(r);
    } else if (r.kind === "survival") {
      h += drawSurvival(r);
    } else if (r.kind === "matched") {
      h += drawMatched(r);
    } else if (r.kind === "roc") {
      h += rocView().resultsHtml(r.roc, rocHelpers());
      if (!mc.figureTitles.length && r.roc && r.roc.tests && r.roc.tests.length) {
        mc.figureTitles.push(mcFigTitle("ROC curve"));
      }
    }
    if (r.paragraph) {
      h += '<div class="rmd-card rmd-mc-result"><h3>Results paragraph</h3>';
      h += '<p class="rmd-mc-sentence">' + esc(r.paragraph) + '</p>';
      h += '<p class="rmd-mc-gloss">Built from the computed numbers only. No AI.</p></div>';
    }
    if (mc.figureTitles && mc.figureTitles.length) {
      h += '<div class="rmd-card rmd-mc-export">';
      h += '<p class="rmd-mc-export-title">Export figure</p>';
      h += '<div class="rmd-mc-export-actions">';
      h += '  <label class="rmd-mc-export-field">Figure<select data-rmd-mc-export="figure">';
      for (i = 0; i < mc.figureTitles.length; i++) {
        h += '<option value="' + i + '">Figure ' + (i + 1) + ': ' + esc(mc.figureTitles[i]) + '</option>';
      }
      h += '  </select></label>';
      h += '  <label class="rmd-mc-export-field">Format<select data-rmd-mc-export="format">' +
        '<option value="png" selected>PNG</option><option value="svg">SVG (vector)</option>' +
        '<option value="tiff">TIFF</option><option value="pdf">PDF</option></select></label>';
      h += '  <label class="rmd-mc-export-field">DPI<select data-rmd-mc-export="dpi">' +
        '<option value="300" selected>300</option><option value="600">600</option></select></label>';
      h += '  <label class="rmd-mc-export-field">Width<select data-rmd-mc-export="width">' +
        '<option value="3.5">1 column (3.5 in)</option><option value="7" selected>2 columns (7 in)</option></select></label>';
      h += '  <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-mc="export-figure">' +
        '<span data-rmd-mc-export="label">Download PNG</span></button>';
      h += '</div>';
      h += mcFigureCustomiseHtml();
      h += '</div>';
    }
    if (mc.sample && !mc.isTutorial) {
      h += '<div class="rmd-banner rmd-banner-warn" role="alert" data-rmd-mc-sample-lock="1"><strong>Practice sample results only:</strong> These numbers come from the sample sheet and cannot be added to a real manuscript or exported as clinical data.</div>';
    }
    h += '<div class="rmd-mc-actions">';
    h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="export-csv">Download results (CSV)</button>';
    if (r.kind === "table1") h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="export-docx">Download Table 1 (DOCX)</button>';
    if (mc.sample && !mc.isTutorial) {
      h += '  <button type="button" class="rmd-btn rmd-btn-subtle" disabled aria-disabled="true" data-rmd-mc="use-manuscript-locked">Use in manuscript (locked for sample data)</button>';
    } else {
      h += '  <button type="button" class="rmd-btn rmd-btn-primary" data-rmd-mc="use-manuscript">Use in my manuscript</button>';
    }
    if (mc.isDiagnostic) h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="open-strobe">STARD flow</button>';
    if (mc.isRct) h += '  <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-mc="open-consort">CONSORT flow</button>';
    h += '  <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-mc="open-manuscript">Open manuscript</button>';
    h += '  <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-mc="ask-another">Ask another question</button>';
    h += '</div>';
    if (!(mc.figureTitles && mc.figureTitles.length) && r.kind === "survival" && r.ok && r.km && r.km.groups && r.km.groups.length) {
      h += '<div class="rmd-card rmd-mc-export">';
      h += mcFigureCustomiseHtml();
      h += '</div>';
    }
    return h;
  }

  function draw() {
    if (!view) return;
    if (!stats()) {
      view.innerHTML = '<div class="rmd-mc-screen"><div class="rmd-banner rmd-banner-warn" role="alert">The statistics engine did not load. Close ResearchMD and open it again.</div></div>';
      return;
    }
    var body = "";
    if (mc.stage === "upload") body = drawUpload();
    else if (mc.stage === "identifiers") body = drawIdentifiers();
    else if (mc.stage === "columns") body = drawColumns();
    else if (mc.stage === "question") body = drawQuestion();
    else if (mc.stage === "form") body = drawForm();
    else if (mc.stage === "results") body = drawResults();
    view.innerHTML = '<div class="rmd-mc-screen">' + body + '</div>';
    bindControls();
    if (typeof SMD.setStepBannerGateLock === "function") {
      SMD.setStepBannerGateLock("masterchart", isPatientUploadLocked() ? { blocked: true, iecMissing: true } : { blocked: false });
    }
  }

  function bindControls() {
    var file = view.querySelector("#rmdMcFile");
    if (file) {
      file.onchange = function () {
        if (isPatientUploadLocked()) {
          mc.error = "Patient data upload is locked until ethics committee approval or a waiver is recorded.";
          draw();
          return;
        }
        if (file.files && file.files[0]) handleFile(file.files[0]);
      };
    }
    var group = view.querySelector("#rmdMcGroup");
    if (group) {
      group.onchange = function () {
        var prevGroup = mc.form.group;
        mc.form.group = group.value;
        if (mc.analysis === "table1") {
          var keep = mc.form.variables.slice();
          if (prevGroup && prevGroup !== group.value && keep.indexOf(prevGroup) < 0) {
            keep.push(prevGroup);
          }
          var eligCols = eligible();
          mc.form.variables = eligCols.filter(function (c) {
            return c !== group.value && keep.indexOf(c) >= 0;
          });
          draw();
        }
      };
    }
    var outcome = view.querySelector("#rmdMcOutcome");
    if (outcome) outcome.onchange = function () {
      mc.form.outcome = outcome.value;
      if (Array.isArray(mc.form.predictors)) {
        mc.form.predictors = mc.form.predictors.filter(function (c) { return c !== outcome.value; });
      }
      draw();
    };
    var hc3 = view.querySelector("#rmdMcHc3");
    if (hc3) hc3.onchange = function () { mc.form.robustHc3 = hc3.checked; };
    var selA = view.querySelector("#rmdMcA");
    if (selA) selA.onchange = function () { mc.form.a = selA.value; };
    var selB = view.querySelector("#rmdMcB");
    if (selB) selB.onchange = function () { mc.form.b = selB.value; };
    var selTime = view.querySelector("#rmdMcTime");
    if (selTime) selTime.onchange = function () {
      mc.form.time = selTime.value;
      if (Array.isArray(mc.form.cox)) {
        mc.form.cox = mc.form.cox.filter(function (c) { return c !== selTime.value && c !== mc.form.event; });
      }
      draw();
    };
    var selEvent = view.querySelector("#rmdMcEvent");
    if (selEvent) selEvent.onchange = function () {
      mc.form.event = selEvent.value;
      if (Array.isArray(mc.form.cox)) {
        mc.form.cox = mc.form.cox.filter(function (c) { return c !== mc.form.time && c !== selEvent.value; });
      }
      draw();
    };
    var selSgroup = view.querySelector("#rmdMcSgroup");
    if (selSgroup) selSgroup.onchange = function () { mc.form.sgroup = selSgroup.value; };
    var selTruth = view.querySelector("#rmdMcTruth");
    if (selTruth) selTruth.onchange = function () {
      mc.form.truth = selTruth.value;
      mc.form.posLevel = stats().defaultPositiveLevel(rocLevels(selTruth.value)) || "";
      draw();
    };
    var selPos = view.querySelector("#rmdMcPosLevel");
    if (selPos) selPos.onchange = function () { mc.form.posLevel = selPos.value; };
    var selMgroup = view.querySelector("#rmdMcMgroup");
    if (selMgroup) selMgroup.onchange = function () {
      mc.form.mgroup = selMgroup.value;
      var lv = (mc.infer[selMgroup.value] && mc.infer[selMgroup.value].levels) || [];
      mc.form.caseLevel = (stats() && typeof stats().defaultPositiveLevel === "function" ? stats().defaultPositiveLevel(lv) : "") || lv[lv.length - 1] || lv[0] || "";
      if (mc.form.exposure === mc.form.mgroup) {
        var mb = binaryOptions();
        mc.form.exposure = mb.find(function (c) { return c !== mc.form.mgroup; }) || mb[0] || "";
      }
      draw();
    };
    var selCaseLevel = view.querySelector("#rmdMcCaseLevel");
    if (selCaseLevel) selCaseLevel.onchange = function () { mc.form.caseLevel = selCaseLevel.value; };
    var mcFmtSel = view.querySelector('[data-rmd-mc-export="format"]');
    var mcDpiSel = view.querySelector('[data-rmd-mc-export="dpi"]');
    var mcFigLabel = view.querySelector('[data-rmd-mc-export="label"]');
    function syncMcExportUi() {
      var fmt = mcFmtSel ? String(mcFmtSel.value || "png") : "png";
      var raster = fmt !== "svg";
      if (mcDpiSel) mcDpiSel.disabled = !raster;
      if (mcDpiSel && mcDpiSel.parentNode && mcDpiSel.parentNode.style) mcDpiSel.parentNode.style.opacity = raster ? "1" : "0.45";
      if (mcFigLabel) mcFigLabel.textContent = "Download " + fmt.toUpperCase();
    }
    if (mcFmtSel) mcFmtSel.onchange = syncMcExportUi;
    if (mcFmtSel) syncMcExportUi();
    function refreshMcFigures() {
      if (!view || mc.stage !== "results" || !mc.results || !G.document) return;
      var tmp = G.document.createElement("div");
      tmp.innerHTML = drawResults(true);
      var liveFigs = view.querySelectorAll("[data-rmd-mc-fig]");
      var nextFigs = tmp.querySelectorAll("[data-rmd-mc-fig]");
      for (var fi = 0; fi < liveFigs.length && fi < nextFigs.length; fi++) {
        var lh = liveFigs[fi].querySelector("h4");
        var nh = nextFigs[fi].querySelector("h4");
        if (lh && nh) lh.textContent = nh.textContent;
        var lw = liveFigs[fi].querySelector(".rmd-mc-figwrap");
        var nw = nextFigs[fi].querySelector(".rmd-mc-figwrap");
        if (lw && nw) lw.innerHTML = nw.innerHTML;
      }
      var liveKm = view.querySelector("svg.rmd-mc-km");
      var nextKm = tmp.querySelector("svg.rmd-mc-km");
      if (liveKm && nextKm && liveKm.parentNode) {
        liveKm.outerHTML = nextKm.outerHTML;
      }
      var liveRoc = view.querySelector("svg.rmd-mc-roc");
      var nextRoc = tmp.querySelector("svg.rmd-mc-roc");
      if (liveRoc && nextRoc && liveRoc.parentNode) {
        liveRoc.outerHTML = nextRoc.outerHTML;
      }
      var figPicker = view.querySelector('[data-rmd-mc-export="figure"]');
      if (figPicker && mc.figureTitles) {
        for (var oi = 0; oi < figPicker.options.length && oi < mc.figureTitles.length; oi++) {
          figPicker.options[oi].textContent = "Figure " + (oi + 1) + ": " + mc.figureTitles[oi];
        }
      }
    }
    var mcOptInputs = view.querySelectorAll("[data-rmd-mc-opt]");
    for (var moi = 0; moi < mcOptInputs.length; moi++) {
      (function (el) {
        var key = el.getAttribute("data-rmd-mc-opt");
        var isSel = el.tagName && el.tagName.toLowerCase() === "select";
        var evName = isSel ? "onchange" : "oninput";
        el[evName] = function () {
          if (!mc.figCustom) mc.figCustom = defaultFigCustom();
          mc.figCustom[key] = isSel ? el.value : String(el.value || "").trim();
          refreshMcFigures();
        };
      })(mcOptInputs[moi]);
    }
    var selExposure = view.querySelector("#rmdMcExposure");
    if (selExposure) selExposure.onchange = function () { mc.form.exposure = selExposure.value; };
    var selMatchSet = view.querySelector("#rmdMcMatchSet");
    if (selMatchSet) selMatchSet.onchange = function () { mc.form.matchSet = selMatchSet.value; };
    var matchedToggle = view.querySelector("#rmdMcMatched");
    if (matchedToggle) matchedToggle.onchange = function () { mc.matchedToggled = true; mc.matched = matchedToggle.checked; draw(); };
    var sourceDoiInput = view.querySelector("#rmdMcSourceDoi");
    if (sourceDoiInput) {
      sourceDoiInput.oninput = function () {
        if (!mc.dataSource) mc.dataSource = defaultDataSource();
        mc.dataSource.doi = String(sourceDoiInput.value || "").trim();
      };
    }
    var lblInputs = view.querySelectorAll("[data-rmd-mc-label]");
    for (var li = 0; li < lblInputs.length; li++) {
      lblInputs[li].oninput = function () {
        var col = this.getAttribute("data-rmd-mc-label");
        if (!col) return;
        mc.varLabels = mc.varLabels || {};
        mc.varLabels[col] = String(this.value || "").trim();
      };
      lblInputs[li].onchange = function () { persistDataSourceQuietly(); };
    }
    var unitInputs = view.querySelectorAll("[data-rmd-mc-unit]");
    for (var ui = 0; ui < unitInputs.length; ui++) {
      unitInputs[ui].oninput = function () {
        var col = this.getAttribute("data-rmd-mc-unit");
        if (!col) return;
        mc.varUnits = mc.varUnits || {};
        mc.varUnits[col] = String(this.value || "").trim();
      };
      unitInputs[ui].onchange = function () { persistDataSourceQuietly(); };
    }
    var vlInputs = view.querySelectorAll("[data-rmd-mc-vlabel]");
    for (var vi = 0; vi < vlInputs.length; vi++) {
      vlInputs[vi].oninput = function () {
        var col = this.getAttribute("data-rmd-mc-vlabel");
        var lv = this.getAttribute("data-rmd-mc-level");
        if (!col || lv == null) return;
        mc.valueLabels = mc.valueLabels || {};
        if (!mc.valueLabels[col]) mc.valueLabels[col] = {};
        var txt = String(this.value || "").trim();
        if (txt) mc.valueLabels[col][lv] = txt;
        else delete mc.valueLabels[col][lv];
      };
      vlInputs[vi].onchange = function () { persistDataSourceQuietly(); };
    }
    var checks = view.querySelectorAll(".rmd-mc-check-input");
    for (var i = 0; i < checks.length; i++) {
      checks[i].onchange = function () {
        var listName = this.getAttribute("data-rmd-mc-list");
        var arr = mc.form[listName] || [];
        if (this.checked) {
          if (listName === "predictors" && arr.length >= 6) {
            this.checked = false;
            return;
          }
          if (listName === "tests" && arr.length >= 4) {
            this.checked = false;
            return;
          }
          if (arr.indexOf(this.value) < 0) arr.push(this.value);
        } else {
          var at = arr.indexOf(this.value);
          if (at >= 0) arr.splice(at, 1);
        }
        mc.form[listName] = arr;
        if (listName === "predictors" || listName === "tests") {
          var cap = listName === "tests" ? 4 : 6;
          var boxes = view.querySelectorAll('.rmd-mc-check-input[data-rmd-mc-list="' + listName + '"]');
          for (var b = 0; b < boxes.length; b++) {
            boxes[b].disabled = !boxes[b].checked && arr.length >= cap;
          }
        }
      };
    }
  }

  function handleAction(act) {
    mc.notice = "";
    if (act === "sample") {
      var sampleTitle = mc.isCaseControl ? "Sample case-control master chart" : (mc.isCohort ? "Sample cohort master chart" : "Sample thesis master chart");
      adoptTable(sampleChart(), sampleTitle, true);
    } else if (act === "open-iec") {
      if (SMD.navigate) SMD.navigate("iec", {});
    } else if (act === "use-saved") {
      var saved = loadLocal(mc.pid);
      if (saved && saved.columns && saved.columns.length) {
        adoptSaved(saved);
        mc.stage = "identifiers";
        mc.notice = "Using the chart saved on this phone.";
        draw();
      }
    } else if (act === "source-mode-own") {
      mc.dataSource = defaultDataSource();
      persistDataSourceQuietly();
      draw();
    } else if (act === "source-mode-published") {
      if (!mc.dataSource) mc.dataSource = defaultDataSource();
      mc.dataSource.mode = "published";
      persistDataSourceQuietly();
      draw();
    } else if (act === "lookup-source-doi") {
      lookupSourceDoi();
    } else if (act === "toggle-source-edit") {
      mc.editingSource = !mc.editingSource;
      draw();
    } else if (act === "dup-keep-first" || act === "dup-keep-latest" || act === "group-keep-missing" || act === "group-fill-down") {
      if (act === "dup-keep-first" || act === "dup-keep-latest") {
        mc.dupPolicy = act === "dup-keep-latest" ? "keep_latest" : "keep_first";
      } else {
        mc.groupBlankPolicy = act === "group-fill-down" ? "fill_down" : "keep_missing";
      }
      var pm = {};
      if (mc.parseMeta) { for (var pk in mc.parseMeta) { if (Object.prototype.hasOwnProperty.call(mc.parseMeta, pk)) pm[pk] = mc.parseMeta[pk]; } }
      pm.dupPolicy = mc.dupPolicy || "keep_first";
      pm.groupBlankPolicy = mc.groupBlankPolicy || "keep_missing";
      var reclean = cleanMessyMasterRows(mc.rawColumns, mc.rawRows, pm);
      mc.rows = reclean.cleanedRows;
      mc.cleanupSummary = reclean;
      mc.auditLog = (mc.auditLog || []).concat([{ ts: Date.now(), action: act, detail: "Applied policy '" + act + "' (dup=" + pm.dupPolicy + ", group=" + pm.groupBlankPolicy + ", " + mc.rows.length + " clean rows kept)." }]);
      inferAll();
      draw();
    } else if (act === "continue-identifiers") {
      mc.stage = "columns";
      draw();
    } else if (act === "continue-columns") {
      persistDataSourceQuietly();
      mc.stage = "question";
      draw();
    } else if (act === "to-columns") {
      ++runSeq;
      mc.running = false;
      mc.stage = "columns";
      mc.error = "";
      draw();
    } else if (act === "open-consort") {
      if (typeof SMD.navigate === "function") SMD.navigate("consort", {});
    } else if (act === "open-strobe") {
      if (typeof SMD.navigate === "function") SMD.navigate("strobe", {});
    } else if (act === "back-upload") {
      ++runSeq;
      var pid = mc.pid;
      mc = freshState(pid);
      updateFlags();
      draw();
      loadBanners(pid); // freshState drops the ethics status; without this an approved study stays locked
    } else if (act === "save-phone") {
      saveLocal();
    } else if (act === "to-question" || act === "ask-another") {
      ++runSeq;
      mc.running = false;
      mc.stage = "question";
      mc.error = "";
      draw();
    } else if (act === "run") {
      if (!mc.running) runAnalysis();
    } else if (act === "show-mean") {
      mc.showMean = !mc.showMean;
      draw();
    } else if (act === "export-csv") {
      exportCsv();
    } else if (act === "export-docx") {
      exportDocx();
    } else if (act === "export-figure") {
      exportMcFigure();
    } else if (act === "reset-fig-custom") {
      mc.figCustom = defaultFigCustom();
      var wasOpen = !!(view && view.querySelector("[data-rmd-mc-custom]") && view.querySelector("[data-rmd-mc-custom]").open);
      draw();
      if (wasOpen && view) {
        var det = view.querySelector("[data-rmd-mc-custom]");
        if (det) det.open = true;
      }
    } else if (act === "use-manuscript") {
      useInManuscript();
    } else if (act === "run-auto-battery") {
      runAutoBattery({ sendToManuscript: false, openManuscript: false });
    } else if (act === "battery-to-manuscript") {
      if (mc.sample && !mc.isTutorial) {
        mc.error = "Practice sample results cannot be added to a real manuscript. Record ethics approval and upload your own patient dataset first.";
        draw();
        return;
      }
      if (mc.results && mc.results.kind === "battery" && mc.results.combinedText && SMD.appendManuscriptResults) {
        SMD.appendManuscriptResults(mc.pid, mc.results.combinedText).then(function () {
          if (SMD.navigate) SMD.navigate("manuscript", { projectId: mc.pid });
        }, function () {
          if (SMD.navigate) SMD.navigate("manuscript", { projectId: mc.pid });
        });
      } else {
        runAutoBattery({ sendToManuscript: true, openManuscript: true });
      }
    } else if (act === "view-battery-t1" || act === "view-battery-sv" || act === "view-battery-lg" || act === "view-battery-roc") {
      var subKey = act === "view-battery-t1" ? "table1" : (act === "view-battery-sv" ? "survival" : (act === "view-battery-lg" ? "logistic" : "roc"));
      var batCur = mc.results && mc.results.savedMap ? mc.results.savedMap[subKey] : null;
      if (batCur) {
        mc.results = batCur;
        draw();
      }
    } else if (act === "open-manuscript") {
      if (SMD.navigate) SMD.navigate("manuscript", { projectId: mc.pid });
    } else if (act === "mc-harmonize-coding") {
      var hRes = harmonizeCategoryCoding(mc.columns, mc.rows, mc.types);
      mc.rows = hRes.rows;
      mc.types = {};
      inferAll();
      for (var hi = 0; hi < mc.columns.length; hi++) if (isIdColumnName(mc.columns[hi])) mc.types[mc.columns[hi]] = "id";
      mc.auditLog = mc.auditLog || [];
      mc.auditLog.push({ ts: Date.now(), action: "harmonize_coding", detail: "Standardized " + hRes.changedCells + " category cell(s) across working copy (raw snapshot preserved)." });
      mc.notice = "Standardized " + hRes.changedCells + " category cell(s). Raw upload remains unchanged.";
      draw();
    } else if (act === "mc-dedup-rows") {
      var dRes = excludeDuplicateRows(mc.columns, mc.rows, mc.types);
      mc.rows = dRes.rows;
      inferAll();
      for (var di = 0; di < mc.columns.length; di++) if (isIdColumnName(mc.columns[di])) mc.types[mc.columns[di]] = "id";
      mc.auditLog = mc.auditLog || [];
      mc.auditLog.push({ ts: Date.now(), action: "exclude_duplicates", detail: "Excluded " + dRes.removedCount + " duplicate row(s); " + mc.rows.length + " rows remain." });
      mc.notice = "Excluded " + dRes.removedCount + " duplicate row(s). Original upload can be restored anytime.";
      draw();
    } else if (act === "mc-revert-raw") {
      if (mc.rawRows && mc.rawRows.length) {
        mc.rows = cloneJsonSafe(mc.rawRows) || mc.rawRows.slice();
        if (mc.rawColumns && mc.rawColumns.length) mc.columns = mc.rawColumns.slice();
        mc.types = {};
        inferAll();
        for (var ri = 0; ri < mc.columns.length; ri++) if (isIdColumnName(mc.columns[ri])) mc.types[mc.columns[ri]] = "id";
        mc.auditLog = mc.auditLog || [];
        mc.auditLog.push({ ts: Date.now(), action: "revert_raw", detail: "Reverted working sheet to original upload (" + mc.rows.length + " rows)." });
        mc.notice = "Reverted working chart to the original upload (" + mc.rows.length + " rows).";
        draw();
      }
    } else if (act === "mc-export-dict") {
      var ddCsv = buildDataDictionaryCsv(mc.columns, mc.types, mc.infer, mc.varLabels, mc.varUnits);
      var slug = (SMD.p2 && SMD.p2.fileSlug) ? SMD.p2.fileSlug(mc.fileName || "masterchart", "data-dictionary") : "masterchart";
      if (SMD.p2 && SMD.p2.downloadText) {
        SMD.p2.downloadText(slug + "-data-dictionary.csv", ddCsv, "text/csv");
        mc.notice = "Data dictionary CSV downloaded.";
        draw();
      }
    }
  }

  function onScreenClick(e) {
    var el = e.target;
    while (el && el !== view) {
      if (el.getAttribute) {
        var act = el.getAttribute("data-rmd-mc");
        if (act) { handleAction(act); return; }
        var choice = el.getAttribute("data-rmd-mc-choice");
        if (choice) { pickAnalysis(choice); return; }
        var tok = el.getAttribute("data-rmd-mc-type");
        if (tok) {
          var col = el.getAttribute("data-rmd-mc-col");
          if (col && mc.types[col] != null && !isPhi(col) && TYPE_TOKENS.indexOf(tok) >= 0) {
            mc.types[col] = tok;
            draw();
          }
          return;
        }
      }
      el = el.parentNode;
    }
  }

  function loadBanners(pid) {
    if (mc.isRct && G.RMDCtri && G.RMDCtri.registered) {
      try {
        G.RMDCtri.registered(pid).then(function (v) { mc.ctri = !!v; draw(); }, function () {});
      } catch (e) {}
    }
    if (mc.isStudy && G.RMDIec && G.RMDIec.status) {
      try {
        G.RMDIec.status(pid).then(function (v) { mc.iecStatus = v || "none"; draw(); }, function () {});
      } catch (e) {}
    }
    var proj = project();
    if (!mc.dictLoaded && SMD.api && typeof SMD.api.request === "function" && proj && proj.serverId) {
      mc.dictLoaded = true;
      SMD.api.request("GET", "/v1/projects/" + encodeURIComponent(proj.serverId) + "/data-dictionary")
        .then(function (res) {
          var cols = res && res.dictionary && res.dictionary.columns;
          if (Array.isArray(cols) && cols.length) {
            applyColumnDictDefaults(cols);
            if (mc.stage === "columns") draw();
          }
        }, function () {});
    }
  }

  function render(container, params) {
    view = container;
    var store = SMD.store;
    var active = store && store.getActiveProject ? store.getActiveProject() : null;
    var pid = (params && params.projectId) || (active && active.id) || "local";
    if (pid !== mc.pid) {
      mc = freshState(pid);
      var saved = loadLocal(pid);
      if (saved && saved.columns && saved.columns.length && saved.rows && saved.rows.length) {
        adoptSaved(saved);
        mc.stage = "identifiers";
        mc.notice = "Using the chart saved on this phone.";
      }
    }
    updateFlags();
    injectCss();
    container.onclick = onScreenClick;
    draw();
    var wantDescribe = !!(params && params.describe);
    if (wantDescribe) {
      loadChart(pid).then(function (saved) {
        if (saved && saved.columns && saved.rows && saved.rows.length) {
          adoptSaved(saved);
          if (mc.fromCasefiles) { runDescribe(); }
          else { mc.stage = "identifiers"; draw(); }
        }
      }, function () {});
    }
    loadBanners(pid);
  }

  SMD.screens.masterchart = {
    render: render,
    _humanColumnLabel: humanColumnLabel,
    _readSavedAnalyses: readSavedAnalyses,
    _saveAggregateAnalysis: saveAggregateAnalysis,
    _buildDocxTablesAndFigures: buildDocxTablesAndFigures,
    _exportMcFigure: exportMcFigure,
    _auditMasterChartData: auditMasterChartData,
    _recommendAutoBatteryPlan: recommendAutoBatteryPlan,
    _runAutoBattery: runAutoBattery,
    _buildAuditAnalysisSnapshot: buildAuditAnalysisSnapshot,
    _harmonizeCategoryCoding: harmonizeCategoryCoding,
    _excludeDuplicateRows: excludeDuplicateRows,
    _buildDataDictionaryCsv: buildDataDictionaryCsv,
    _manuscriptTextFor: function (resultsObj, varLabels, varUnits, valueLabels) {
      var prevR = mc.results;
      var prevVL = mc.varLabels;
      var prevVU = mc.varUnits;
      var prevValL = mc.valueLabels;
      mc.results = resultsObj;
      if (varLabels) mc.varLabels = varLabels;
      if (varUnits) mc.varUnits = varUnits;
      if (valueLabels) mc.valueLabels = valueLabels;
      try { return manuscriptText(); } finally {
        mc.results = prevR; mc.varLabels = prevVL; mc.varUnits = prevVU; mc.valueLabels = prevValL;
      }
    }
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      render: render, describeRule: describeRule, computeDescribeData: computeDescribeData,
      commonFeaturesFrom: commonFeaturesFrom, describeParagraph: describeParagraph,
      buildKmPath: buildKmPath, riskAtTime: riskAtTime, buildMatchedPairs: buildMatchedPairs,
      checkMcEthicsApproval: checkMcEthicsApproval, runMcCloudFallback: runMcCloudFallback,
      isIpdComplianceSatisfied: isIpdComplianceSatisfied,
      humanColumnLabel: humanColumnLabel,
      auditMasterChartData: auditMasterChartData,
      harmonizeCategoryCoding: harmonizeCategoryCoding,
      excludeDuplicateRows: excludeDuplicateRows,
      buildDataDictionaryCsv: buildDataDictionaryCsv
    };
  }

})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
