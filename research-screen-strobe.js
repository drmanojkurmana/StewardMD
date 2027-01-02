/* StewardMD - ResearchMD STROBE participant flow diagram screen.
 * ES5 IIFE. Registers SMD.screens.strobe and window.SMD_RESEARCH_STROBE.
 * STROBE item 13 participant flow for observational studies (cohort,
 * case-control, cross-sectional): user-entered counts only (no prefill,
 * empty boxes render blank), live arithmetic checks (warn, never auto-fix),
 * live SVG diagram, PNG/SVG/TIFF/PDF journal export, and DOCX figure support.
 * No em or en dashes.
 */
(function (G) {
  "use strict";
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};
  var KEY = "strobe";

  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function trimStr(s) {
    return s == null ? "" : String(s).replace(/^\s+|\s+$/g, "");
  }

  function isObservationalProject(proj) {
    if (SMD.isObservationalDesign) return SMD.isObservationalDesign(proj);
    var t = String((proj && (proj.studyType || proj.study_type)) || "").toLowerCase();
    if (!t) return false;
    if (t.indexOf("synthesis") >= 0 || t.indexOf("systematic review") >= 0 ||
        t.indexOf("meta-analysis") >= 0 || t.indexOf("meta analysis") >= 0 ||
        t.indexOf("diagnostic accuracy review") >= 0) {
      return false;
    }
    if (t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0) return true;
    if (t.indexOf("cross-sectional") >= 0 || t.indexOf("cross sectional") >= 0) return true;
    if (t.indexOf("diagnostic") >= 0) return true;
    if (t.indexOf("cohort") >= 0) return true;
    if (t.indexOf("observational") >= 0) return true;
    return false;
  }

  function designOf(proj) {
    var t = String((proj && (proj.studyType || proj.study_type)) || "").toLowerCase();
    if (t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0) return "case-control";
    if (t.indexOf("cross-sectional") >= 0 || t.indexOf("cross sectional") >= 0) return "cross-sectional";
    if (t.indexOf("diagnostic") >= 0 && t.indexOf("review") < 0 && t.indexOf("synthesis") < 0) return "diagnostic";
    if (t.indexOf("cohort") >= 0) return "cohort";
    return "observational";
  }

  function designLabel(design) {
    if (design === "case-control") return "Case-control study";
    if (design === "cross-sectional") return "Cross-sectional study";
    if (design === "diagnostic") return "Diagnostic accuracy study";
    if (design === "cohort") return "Cohort study";
    return "Observational study";
  }

  function emptyFlowData(proj) {
    return {
      studyDesign: designOf(proj),
      potentiallyEligible: "",
      examinedForEligibility: "",
      excludedTotal: "",
      excludedReasons: [],
      confirmedEligible: "",
      includedInStudy: "",
      completedFollowUp: "",
      lostToFollowUpTotal: "",
      lostToFollowUpReasons: [],
      analysed: ""
    };
  }

  function normalizeReasons(arr) {
    var out = [], i, row;
    if (!Array.isArray(arr)) return out;
    for (i = 0; i < arr.length; i++) {
      row = arr[i];
      if (!row || typeof row !== "object") continue;
      out.push({
        reason: row.reason == null ? "" : String(row.reason),
        count: (row.count === null || row.count === undefined) ? "" : String(row.count)
      });
    }
    return out;
  }

  function normalizeFlowData(raw, proj) {
    var d = emptyFlowData(proj);
    if (!raw || typeof raw !== "object") return d;
    if (raw.studyDesign) d.studyDesign = String(raw.studyDesign);
    var fields = [
      "potentiallyEligible", "examinedForEligibility", "excludedTotal",
      "confirmedEligible", "includedInStudy", "completedFollowUp",
      "lostToFollowUpTotal", "analysed"
    ];
    for (var i = 0; i < fields.length; i++) {
      var k = fields[i];
      if (raw[k] !== null && raw[k] !== undefined && trimStr(raw[k]) !== "") {
        d[k] = String(raw[k]);
      }
    }
    d.excludedReasons = normalizeReasons(raw.excludedReasons);
    d.lostToFollowUpReasons = normalizeReasons(raw.lostToFollowUpReasons);
    if (raw.updatedAt) d.updatedAt = raw.updatedAt;
    return d;
  }

  /* Returns null when blank, non-negative integer when valid, NaN when invalid. */
  function parseCount(val) {
    if (val === null || val === undefined) return null;
    var s = trimStr(val);
    if (!s) return null;
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    return NaN;
  }

  function isValidInt(n) {
    return typeof n === "number" && isFinite(n) && n >= 0 && Math.floor(n) === n;
  }

  function hasStrobeData(raw) {
    if (!raw || typeof raw !== "object") return false;
    var fields = [
      "potentiallyEligible", "examinedForEligibility", "excludedTotal",
      "confirmedEligible", "includedInStudy", "completedFollowUp",
      "lostToFollowUpTotal", "analysed"
    ];
    for (var i = 0; i < fields.length; i++) {
      if (isValidInt(parseCount(raw[fields[i]]))) return true;
    }
    var lists = [raw.excludedReasons, raw.lostToFollowUpReasons];
    for (var li = 0; li < lists.length; li++) {
      var arr = lists[li];
      if (!Array.isArray(arr)) continue;
      for (var ri = 0; ri < arr.length; ri++) {
        if (!arr[ri]) continue;
        if (isValidInt(parseCount(arr[ri].count)) || trimStr(arr[ri].reason) !== "") return true;
      }
    }
    return false;
  }

  function checkStrobeArithmetic(raw) {
    var d = normalizeFlowData(raw);
    var pot = parseCount(d.potentiallyEligible);
    var exam = parseCount(d.examinedForEligibility);
    var excl = parseCount(d.excludedTotal);
    var conf = parseCount(d.confirmedEligible);
    var incl = parseCount(d.includedInStudy);
    var comp = parseCount(d.completedFollowUp);
    var lost = parseCount(d.lostToFollowUpTotal);
    var ana = parseCount(d.analysed);

    var checks = [];
    var warnings = [];

    // Check 0: non-negative whole numbers on all filled fields
    var allNums = [pot, exam, excl, conf, incl, comp, lost, ana];
    var i, badNum = false;
    for (i = 0; i < allNums.length; i++) {
      if (allNums[i] !== null && !isValidInt(allNums[i])) badNum = true;
    }
    for (i = 0; i < d.excludedReasons.length; i++) {
      var ec = parseCount(d.excludedReasons[i].count);
      if (ec !== null && !isValidInt(ec)) badNum = true;
    }
    for (i = 0; i < d.lostToFollowUpReasons.length; i++) {
      var lc = parseCount(d.lostToFollowUpReasons[i].count);
      if (lc !== null && !isValidInt(lc)) badNum = true;
    }
    if (badNum) {
      var m0 = "All participant counts must be whole numbers (0 or greater).";
      checks.push({ id: 0, name: "Whole numbers", pass: false, message: m0 });
      warnings.push(m0);
    }

    var activeChecks = 0;

    // Check 1: Potentially eligible >= Examined for eligibility
    if (isValidInt(pot) && isValidInt(exam)) {
      activeChecks++;
      var pass1 = pot >= exam;
      var msg1 = pass1
        ? "Examined for eligibility does not exceed potentially eligible."
        : "Examined for eligibility (" + exam + ") exceeds potentially eligible (" + pot + ").";
      checks.push({ id: 1, name: "Potentially eligible vs Examined", pass: pass1, message: msg1 });
      if (!pass1) warnings.push(msg1);
    }

    // Check 2: Examined for eligibility = Excluded + Confirmed eligible
    if (isValidInt(exam) && isValidInt(excl) && isValidInt(conf)) {
      activeChecks++;
      var pass2 = exam === excl + conf;
      var msg2 = pass2
        ? "Examined for eligibility equals excluded plus confirmed eligible."
        : "Examined for eligibility (" + exam + ") does not equal excluded (" + excl + ") plus confirmed eligible (" + conf + ").";
      checks.push({ id: 2, name: "Examined vs Excluded + Confirmed eligible", pass: pass2, message: msg2 });
      if (!pass2) warnings.push(msg2);
    } else if (isValidInt(exam) && isValidInt(conf)) {
      activeChecks++;
      var pass2b = conf <= exam;
      var msg2b = pass2b
        ? "Confirmed eligible does not exceed examined for eligibility."
        : "Confirmed eligible (" + conf + ") exceeds examined for eligibility (" + exam + ").";
      checks.push({ id: 2, name: "Examined vs Confirmed eligible", pass: pass2b, message: msg2b });
      if (!pass2b) warnings.push(msg2b);
    } else if (isValidInt(exam) && isValidInt(excl)) {
      activeChecks++;
      var pass2c = excl <= exam;
      var msg2c = pass2c
        ? "Excluded does not exceed examined for eligibility."
        : "Excluded (" + excl + ") exceeds examined for eligibility (" + exam + ").";
      checks.push({ id: 2, name: "Examined vs Excluded", pass: pass2c, message: msg2c });
      if (!pass2c) warnings.push(msg2c);
    }

    // Check 3: Excluded reason rows sum == Excluded total
    var exclSum = 0, exclCounted = 0;
    for (i = 0; i < d.excludedReasons.length; i++) {
      var rc = parseCount(d.excludedReasons[i].count);
      if (isValidInt(rc)) {
        exclSum += rc;
        exclCounted++;
      }
    }
    if (exclCounted > 0 && isValidInt(excl)) {
      activeChecks++;
      var pass3 = exclSum === excl;
      var msg3 = pass3
        ? "Excluded reason counts add up to excluded total."
        : "Excluded reason counts sum (" + exclSum + ") does not equal excluded total (" + excl + ").";
      checks.push({ id: 3, name: "Excluded reasons sum", pass: pass3, message: msg3 });
      if (!pass3) warnings.push(msg3);
    }

    // Check 4: Confirmed eligible >= Included in study
    if (isValidInt(conf) && isValidInt(incl)) {
      activeChecks++;
      var pass4 = incl <= conf;
      var msg4 = pass4
        ? "Included in study does not exceed confirmed eligible."
        : "Included in study (" + incl + ") exceeds confirmed eligible (" + conf + ").";
      checks.push({ id: 4, name: "Confirmed eligible vs Included", pass: pass4, message: msg4 });
      if (!pass4) warnings.push(msg4);
    }

    // Check 5: Included in study = Completed follow-up + Lost to follow-up
    if (isValidInt(incl) && isValidInt(comp) && isValidInt(lost)) {
      activeChecks++;
      var pass5 = incl === comp + lost;
      var msg5 = pass5
        ? "Included in study equals completed follow-up plus lost to follow-up."
        : "Included in study (" + incl + ") does not equal completed follow-up (" + comp + ") plus lost to follow-up (" + lost + ").";
      checks.push({ id: 5, name: "Included vs Follow-up", pass: pass5, message: msg5 });
      if (!pass5) warnings.push(msg5);
    } else if (isValidInt(incl) && isValidInt(comp)) {
      activeChecks++;
      var pass5b = comp <= incl;
      var msg5b = pass5b
        ? "Completed follow-up does not exceed included in study."
        : "Completed follow-up (" + comp + ") exceeds included in study (" + incl + ").";
      checks.push({ id: 5, name: "Included vs Completed follow-up", pass: pass5b, message: msg5b });
      if (!pass5b) warnings.push(msg5b);
    } else if (isValidInt(incl) && isValidInt(lost)) {
      activeChecks++;
      var pass5c = lost <= incl;
      var msg5c = pass5c
        ? "Lost to follow-up does not exceed included in study."
        : "Lost to follow-up (" + lost + ") exceeds included in study (" + incl + ").";
      checks.push({ id: 5, name: "Included vs Lost to follow-up", pass: pass5c, message: msg5c });
      if (!pass5c) warnings.push(msg5c);
    }

    // Check 6: Lost to follow-up reason rows sum == Lost to follow-up total
    var lostSum = 0, lostCounted = 0;
    for (i = 0; i < d.lostToFollowUpReasons.length; i++) {
      var lrc = parseCount(d.lostToFollowUpReasons[i].count);
      if (isValidInt(lrc)) {
        lostSum += lrc;
        lostCounted++;
      }
    }
    if (lostCounted > 0 && isValidInt(lost)) {
      activeChecks++;
      var pass6 = lostSum === lost;
      var msg6 = pass6
        ? "Lost to follow-up reason counts add up to lost to follow-up total."
        : "Lost to follow-up reason counts sum (" + lostSum + ") does not equal lost to follow-up total (" + lost + ").";
      checks.push({ id: 6, name: "Lost to follow-up reasons sum", pass: pass6, message: msg6 });
      if (!pass6) warnings.push(msg6);
    }

    // Check 7: Analysed <= Completed follow-up (or <= Included in study when follow-up is blank)
    if (isValidInt(ana)) {
      if (isValidInt(comp)) {
        activeChecks++;
        var pass7 = ana <= comp;
        var msg7 = pass7
          ? "Analysed does not exceed completed follow-up."
          : "Analysed (" + ana + ") exceeds completed follow-up (" + comp + ").";
        checks.push({ id: 7, name: "Completed follow-up vs Analysed", pass: pass7, message: msg7 });
        if (!pass7) warnings.push(msg7);
      } else if (isValidInt(incl)) {
        activeChecks++;
        var pass7b = ana <= incl;
        var msg7b = pass7b
          ? "Analysed does not exceed included in study."
          : "Analysed (" + ana + ") exceeds included in study (" + incl + ").";
        checks.push({ id: 7, name: "Included vs Analysed", pass: pass7b, message: msg7b });
        if (!pass7b) warnings.push(msg7b);
      }
    }

    return {
      ok: warnings.length === 0,
      empty: !hasStrobeData(d),
      activeChecks: activeChecks,
      checks: checks,
      warnings: warnings
    };
  }

  function formatCountLabel(val) {
    var n = parseCount(val);
    if (!isValidInt(n)) return "";
    return "n = " + n;
  }

  function formatReasonLine(row) {
    var reason = trimStr(row && row.reason);
    var n = parseCount(row && row.count);
    var hasN = isValidInt(n);
    if (!reason && !hasN) return "";
    if (reason && hasN) return reason + ": " + n;
    if (reason) return reason;
    return "Reason: " + n;
  }

  function generateStrobeSvg(raw, opts) {
    var d = normalizeFlowData(raw);
    opts = opts || {};
    var light = opts.theme === "light";

    var bgCol = light ? "#ffffff" : "var(--rmd-bg, #fffdf9)";
    var panelCol = light ? "#ffffff" : "var(--rmd-panel, #fffdf9)";
    var softCol = light ? "#eef2ff" : "var(--rmd-acc-soft, #e4e9f8)";
    var lineCol = light ? "#cbd5e1" : "var(--rmd-line, #e5ddce)";
    var accCol = light ? "#1b41bf" : "var(--rmd-acc, #1b41bf)";
    var inkCol = light ? "#111c44" : "var(--rmd-ink, #111c44)";
    var mutCol = light ? "#475569" : "var(--rmd-mut, #5b607a)";

    var exclLines = [];
    var i, line;
    for (i = 0; i < d.excludedReasons.length; i++) {
      line = formatReasonLine(d.excludedReasons[i]);
      if (line) exclLines.push(line);
    }
    var lostLines = [];
    for (i = 0; i < d.lostToFollowUpReasons.length; i++) {
      line = formatReasonLine(d.lostToFollowUpReasons[i]);
      if (line) lostLines.push(line);
    }

    var mainX = 20, mainW = 340, boxH = 66;
    var sideX = 416, sideW = 284;
    var gapY = 30;

    var yPot = 20;
    var yExam = yPot + boxH + gapY;
    var exclBoxH = Math.max(boxH, 54 + exclLines.length * 16);
    var yConf = Math.max(yExam + boxH + gapY, yExam + exclBoxH + 18);
    var yIncl = yConf + boxH + gapY;
    var yComp = yIncl + boxH + gapY;
    var lostBoxH = Math.max(boxH, 54 + lostLines.length * 16);
    var yAna = Math.max(yComp + boxH + gapY, yComp + lostBoxH + 18);
    var totalH = yAna + boxH + 24;

    var flowTitle = d.studyDesign === "diagnostic" ? "STARD participant flow diagram" : "STROBE participant flow diagram";
    var s = [];
    s.push('<svg class="rmd-strobe-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ' + totalH + '" width="100%" role="img" aria-label="' + flowTitle + '" style="background:' + bgCol + ';">');
    s.push('<title>' + flowTitle + '</title>');
    s.push('<defs><marker id="rmdStrobeArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="' + mutCol + '"/></marker></defs>');
    s.push('<style>');
    s.push('.rs-title { font: 600 12.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; fill: ' + inkCol + '; }');
    s.push('.rs-sub { font: 400 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; fill: ' + mutCol + '; }');
    s.push('.rs-count { font: 700 15px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; fill: ' + accCol + '; font-variant-numeric: tabular-nums; }');
    s.push('.rs-reason { font: 400 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; fill: ' + mutCol + '; }');
    s.push('.rs-arrow { stroke: ' + mutCol + '; stroke-width: 1.5; fill: none; }');
    s.push('</style>');

    function mainBox(y, title, plain, val, countFor, highlight) {
      var fill = highlight ? softCol : panelCol;
      var stroke = highlight ? accCol : lineCol;
      var countTxt = formatCountLabel(val);
      var out = [];
      out.push('<rect x="' + mainX + '" y="' + y + '" width="' + mainW + '" height="' + boxH + '" rx="8" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.5"/>');
      out.push('<text x="' + (mainX + 14) + '" y="' + (y + 21) + '" class="rs-title">' + esc(title) + '</text>');
      out.push('<text x="' + (mainX + 14) + '" y="' + (y + 37) + '" class="rs-sub">' + esc(plain) + '</text>');
      out.push('<text x="' + (mainX + 14) + '" y="' + (y + 56) + '" class="rs-count" data-count-for="' + esc(countFor) + '">' + esc(countTxt) + '</text>');
      return out.join("");
    }

    function sideBox(y, h, title, plain, val, countFor, reasons) {
      var countTxt = formatCountLabel(val);
      var out = [];
      out.push('<rect x="' + sideX + '" y="' + y + '" width="' + sideW + '" height="' + h + '" rx="8" fill="' + panelCol + '" stroke="' + lineCol + '" stroke-width="1.5"/>');
      out.push('<text x="' + (sideX + 14) + '" y="' + (y + 21) + '" class="rs-title">' + esc(title) + '</text>');
      out.push('<text x="' + (sideX + 14) + '" y="' + (y + 36) + '" class="rs-sub">' + esc(plain) + '</text>');
      if (countTxt) {
        out.push('<text x="' + (sideX + sideW - 14) + '" y="' + (y + 21) + '" text-anchor="end" class="rs-count" data-count-for="' + esc(countFor) + '">' + esc(countTxt) + '</text>');
      } else {
        out.push('<text x="' + (sideX + sideW - 14) + '" y="' + (y + 21) + '" text-anchor="end" class="rs-count" data-count-for="' + esc(countFor) + '"></text>');
      }
      for (var ri = 0; ri < reasons.length; ri++) {
        var txt = reasons[ri].length > 40 ? (reasons[ri].slice(0, 39) + "...") : reasons[ri];
        out.push('<text x="' + (sideX + 16) + '" y="' + (y + 54 + ri * 16) + '" class="rs-reason">' + esc(txt) + '</text>');
      }
      return out.join("");
    }

    function arrow(x1, y1, x2, y2) {
      return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="rs-arrow" marker-end="url(#rmdStrobeArrow)"/>';
    }

    var cx = mainX + mainW / 2;

    // 1. Potentially eligible
    s.push(mainBox(yPot, "Potentially eligible", "(all identified before screening)", d.potentiallyEligible, "potentiallyEligible", false));
    s.push(arrow(cx, yPot + boxH, cx, yExam - 2));

    // 2. Examined for eligibility -> Excluded side box
    s.push(mainBox(yExam, "Examined for eligibility", "(checked against criteria)", d.examinedForEligibility, "examinedForEligibility", false));
    s.push(arrow(mainX + mainW, yExam + boxH / 2, sideX - 2, yExam + boxH / 2));
    s.push(sideBox(yExam, exclBoxH, "Excluded", "(did not meet criteria)", d.excludedTotal, "excludedTotal", exclLines));
    s.push(arrow(cx, yExam + boxH, cx, yConf - 2));

    // 3. Confirmed eligible
    s.push(mainBox(yConf, "Confirmed eligible", "(met all eligibility criteria)", d.confirmedEligible, "confirmedEligible", false));
    s.push(arrow(cx, yConf + boxH, cx, yIncl - 2));

    // 4. Included in study
    s.push(mainBox(yIncl, "Included in study", "(enrolled participants)", d.includedInStudy, "includedInStudy", false));
    s.push(arrow(cx, yIncl + boxH, cx, yComp - 2));

    // 5. Completed follow-up / Index+Reference -> Lost / Inconclusive side box
    var isDiag = d.studyDesign === "diagnostic";
    var compLbl = isDiag ? "Index & reference done" : "Completed follow-up";
    var compSub = isDiag ? "(conclusive test results)" : "(retained to study end)";
    var lostLbl = isDiag ? "No reference / inconclusive" : "Lost to follow-up";
    var lostSub = isDiag ? "(missing reference or untraced)" : "(dropped out or untraced)";
    s.push(mainBox(yComp, compLbl, compSub, d.completedFollowUp, "completedFollowUp", false));
    s.push(arrow(mainX + mainW, yComp + boxH / 2, sideX - 2, yComp + boxH / 2));
    s.push(sideBox(yComp, lostBoxH, lostLbl, lostSub, d.lostToFollowUpTotal, "lostToFollowUpTotal", lostLines));
    s.push(arrow(cx, yComp + boxH, cx, yAna - 2));

    // 6. Analysed
    s.push(mainBox(yAna, "Analysed", "(included in final analysis)", d.analysed, "analysed", true));

    s.push('</svg>');
    return s.join("");
  }

  function injectCss() {
    var D = G.document;
    if (!D || !D.head || D.getElementById("rmdStrobeCss")) return;
    var el = D.createElement("style");
    el.id = "rmdStrobeCss";
    el.textContent = [
      "#researchMD .rmd-strobe-screen .rmd-btn, #researchMD .rmd-strobe-screen select, #researchMD .rmd-strobe-screen input { min-height: 48px; box-sizing: border-box; }",
      "#researchMD .rmd-strobe-grid { display: grid; grid-template-columns: 1fr; gap: 16px; align-items: start; }",
      "@media (min-width: 768px) { #researchMD .rmd-strobe-grid { grid-template-columns: minmax(290px, 1fr) minmax(320px, 1.15fr); } }",
      "#researchMD .rmd-strobe-form { display: grid; gap: 12px; min-width: 0; }",
      "#researchMD .rmd-strobe-group { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 12px; display: grid; gap: 10px; min-width: 0; }",
      "#researchMD .rmd-strobe-group h4 { margin: 0; font: 600 14px/1.3 var(--rmd-f); color: var(--rmd-acc); }",
      "#researchMD .rmd-strobe-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }",
      "#researchMD .rmd-strobe-field label { font: 500 12.5px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-strobe-input { width: 100%; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 8px 10px; font: 400 16px/1.3 var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-fill); font-variant-numeric: tabular-nums; }",
      "#researchMD .rmd-strobe-input:focus, #researchMD .rmd-strobe-input:focus-visible, #researchMD .rmd-strobe-export select:focus, #researchMD .rmd-strobe-export select:focus-visible { outline: none; box-shadow: none; border-color: color-mix(in srgb, var(--rmd-ink) 32%, var(--rmd-line)); }",
      "#researchMD .rmd-strobe-reasons { display: grid; gap: 8px; padding-top: 6px; border-top: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-strobe-reasons-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-strobe-reasons-head span { font: 500 12.5px/1.3 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-strobe-reason-row { display: grid; grid-template-columns: 1fr 88px 48px; gap: 6px; align-items: center; }",
      "@media (max-width: 360px) { #researchMD .rmd-strobe-reason-row { grid-template-columns: 1fr 72px 48px; } }",
      "#researchMD .rmd-strobe-rm-btn { min-width: 48px; min-height: 48px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }",
      "#researchMD .rmd-strobe-preview-col { min-width: 0; display: grid; gap: 10px; }",
      "#researchMD .rmd-strobe-svg-wrap { border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-panel); overflow-x: auto; -webkit-overflow-scrolling: touch; padding: 8px; box-sizing: border-box; }",
      "#researchMD .rmd-strobe-svg { display: block; width: 100%; min-width: 320px; }",
      "#researchMD .rmd-strobe-export { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; margin: 12px 0 14px; padding: 10px 12px; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-fill); }",
      "#researchMD .rmd-strobe-export-field { display: flex; flex-direction: column; gap: 4px; font: 500 12px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-strobe-export select { border: 1px solid var(--rmd-line); border-radius: 8px; padding: 6px 10px; font: 500 13.5px var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-panel); }",
      "#researchMD .rmd-strobe-banner { margin: 12px 0; padding: 12px; border-radius: 8px; font-size: 13px; line-height: 1.45; }"
    ].join("\n");
    D.head.appendChild(el);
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

  function deliverFigure(container, bytes, filename, mime, title) {
    if (!SMD.p2 || !SMD.p2.downloadBytes) return Promise.resolve();
    return SMD.p2.downloadBytes(filename, bytes, mime, title).then(function (res) {
      if (res && res.cancelled) return res;
      if (SMD.p2.flashNotice) SMD.p2.flashNotice(container, "Your figure is ready to save or share.", "info");
      return res;
    }, function (err) {
      if (SMD.p2.flashNotice) SMD.p2.flashNotice(container, (SMD.p2.friendlyError ? SMD.p2.friendlyError(err).message : "Could not export the figure."), "error");
    });
  }

  /* Journal-ready STROBE export: PNG (300/600 dpi), SVG, TIFF, PDF. */
  function exportFigure(data, project, opts) {
    opts = opts || {};
    var format = String(opts.format || "png").toLowerCase();
    var dpi = Number(opts.dpi) === 600 ? 600 : 300;
    var widthIn = Number(opts.widthIn) > 0 ? Number(opts.widthIn) : 7;
    var D = G.document;
    var container = D ? (D.querySelector(".rmd-strobe-screen") || D.getElementById("rmdScreenBody")) : null;
    var FE = figureExportModule();
    if (!FE) {
      if (SMD.p2 && SMD.p2.flashNotice) SMD.p2.flashNotice(container, "The figure export module is not loaded.", "error");
      return Promise.resolve();
    }
    var svgHtml = generateStrobeSvg(data, { theme: "light" });
    var dims = FE.svgDimensions(svgHtml);
    var slug = (SMD.p2 && SMD.p2.fileSlug) ? SMD.p2.fileSlug(project && project.title, "observational-study") : "observational-study";
    var ratio = dims.height / Math.max(1, dims.width);

    if (format === "svg") {
      var svgOut = FE.prepareSvg(svgHtml, Math.round(widthIn * 96), Math.round(widthIn * 96 * ratio));
      return deliverFigure(container, stringBytes(svgOut), slug + "-strobe-flow.svg", "image/svg+xml", "STROBE Flow Diagram");
    }

    var pxW = Math.max(1, Math.round(widthIn * dpi));
    var pxH = Math.max(1, Math.round(pxW * ratio));
    return rasterizeSvgToCanvas(svgHtml, pxW, pxH).then(function (canvas) {
      if (format === "png") {
        return canvasToBytes(canvas, "image/png").then(function (bytes) {
          return deliverFigure(container, FE.withPngDpi(bytes, dpi),
            slug + "-strobe-flow-" + dpi + "dpi.png", "image/png", "STROBE Flow Diagram");
        });
      }
      var rgba = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      var rgb = FE.rgbaToRgb(rgba, canvas.width, canvas.height);
      if (format === "tiff") {
        var tiff = FE.tiffFromRgb(rgb, canvas.width, canvas.height, dpi);
        return deliverFigure(container, tiff,
          slug + "-strobe-flow-" + dpi + "dpi.tiff", "image/tiff", "STROBE Flow Diagram");
      }
      if (format === "pdf") {
        return deflateBytes(rgb).then(function (compressed) {
          if (compressed) {
            return deliverFigure(container, FE.pdfFromRgbFlate(compressed, canvas.width, canvas.height, dpi),
              slug + "-strobe-flow-" + dpi + "dpi.pdf", "application/pdf", "STROBE Flow Diagram");
          }
          return canvasToBytes(canvas, "image/jpeg", 0.95).then(function (jpeg) {
            return deliverFigure(container, FE.pdfFromJpeg(jpeg, canvas.width, canvas.height, dpi),
              slug + "-strobe-flow-" + dpi + "dpi.pdf", "application/pdf", "STROBE Flow Diagram");
          });
        });
      }
      throw new Error("Unknown figure format: " + format);
    }).then(null, function (err) {
      if (SMD.p2 && SMD.p2.flashNotice) SMD.p2.flashNotice(container, (SMD.p2.friendlyError ? SMD.p2.friendlyError(err).message : "Could not export the figure."), "error");
    });
  }

  function renderReasonsHtml(kind, list) {
    var isExcl = kind === "excluded";
    var addAttr = isExcl ? "strobe-add-excl-reason" : "strobe-add-lost-reason";
    var rmAttr = isExcl ? "strobe-rm-excl-reason" : "strobe-rm-lost-reason";
    var rowCls = isExcl ? "rmd-strobe-excl-row" : "rmd-strobe-lost-row";
    var title = isExcl ? "Excluded reasons (non-eligibility causes)" : "Lost to follow-up reasons (causes of drop-out)";
    var ph = isExcl ? "Reason, e.g. Missing baseline data" : "Reason, e.g. Moved away";

    var h = [];
    h.push('<div class="rmd-strobe-reasons" data-rmd-strobe-reasons="' + kind + '">');
    h.push('<div class="rmd-strobe-reasons-head"><span>' + esc(title) + '</span>');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="' + addAttr + '">+ Add reason</button>');
    h.push('</div>');
    for (var i = 0; i < list.length; i++) {
      var r = list[i] || { reason: "", count: "" };
      h.push('<div class="rmd-strobe-reason-row ' + rowCls + '" data-idx="' + i + '">');
      h.push('<input type="text" class="rmd-strobe-input rmd-strobe-reason-text" value="' + esc(r.reason) + '" placeholder="' + esc(ph) + '" aria-label="Reason text" />');
      h.push('<input type="number" min="0" step="1" class="rmd-strobe-input rmd-strobe-reason-count" value="' + esc(r.count) + '" placeholder="Count" aria-label="Reason count" />');
      h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm rmd-strobe-rm-btn" data-rmd="' + rmAttr + '" data-idx="' + i + '" aria-label="Remove reason">&times;</button>');
      h.push('</div>');
    }
    h.push('</div>');
    return h.join("");
  }

  function bannerStyleAndHtml(arith) {
    if (arith.empty) {
      return {
        style: "background: var(--rmd-fill); border: 1px solid var(--rmd-line); color: var(--rmd-mut);",
        html: "<strong>Participant flow:</strong> Enter your counts below. Empty boxes stay blank until you type a number."
      };
    }
    if (arith.ok) {
      return {
        style: "background: var(--rmd-acc-soft); border: 1px solid var(--rmd-acc); color: var(--rmd-acc);",
        html: "<strong>Arithmetic check:</strong> Flow numbers balance across the filled stages."
      };
    }
    return {
      style: "background: var(--rmd-warn-soft); border: 1px solid var(--rmd-warn); color: var(--rmd-warn);",
      html: "<strong>Arithmetic check warning:</strong><br/>" + esc(arith.warnings.join(" | "))
    };
  }

  function render(container) {
    if (!container) return;
    injectCss();
    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    if (proj && !isObservationalProject(proj)) {
      var j = SMD.journeyFor ? SMD.journeyFor(proj) : [];
      var backScreen = j[0] || "projects";
      container.innerHTML = [
        '<div class="rmd-p2-screen rmd-' + KEY + '-screen"><div class="rmd-card">',
        '<h3 style="margin:0 0 8px;">STROBE flow diagram</h3>',
        '<p class="rmd-muted">STROBE participant flow diagrams are offered only for observational studies (cohort, case-control, and cross-sectional designs).</p>',
        '<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="strobe-back">Back to project</button>',
        '</div></div>'
      ].join("");
      var backBtn = container.querySelector('[data-rmd="strobe-back"]');
      if (backBtn) backBtn.onclick = function () { if (SMD.navigate) SMD.navigate(backScreen, {}); };
      return;
    }

    var pid = (proj && proj.id) || "default";
    renderContent(container, proj, pid, emptyFlowData(proj));

    var storePromise = (G.RMDStore && G.RMDStore.get) ? G.RMDStore.get(pid, "strobe", "flow") : Promise.resolve(null);
    storePromise.then(function (saved) {
      if (saved) {
        renderContent(container, proj, pid, normalizeFlowData(saved, proj));
      }
    }).catch(function () {});
  }

  function renderContent(container, proj, pid, data) {
    var d = normalizeFlowData(data, proj);
    var arith = checkStrobeArithmetic(d);
    var banner = bannerStyleAndHtml(arith);

    var h = [];
    h.push('<div class="rmd-p2-screen rmd-' + KEY + '-screen">');
    h.push('<div class="rmd-card">');

    h.push('<div class="rmd-step-banner" role="status">');
    h.push('<div class="rmd-step-line"><span class="rmd-step-text"><strong>' + (d.studyDesign === "diagnostic" ? "STARD flow diagram" : "STROBE flow diagram") + '</strong> for ' + esc(designLabel(d.studyDesign)) + ' (' + (d.studyDesign === "diagnostic" ? "Item 19" : "Item 13") + ')</span></div>');
    h.push('</div>');

    h.push('<div id="rmd-strobe-banner" class="rmd-strobe-banner" style="' + banner.style + '" role="status">' + banner.html + '</div>');

    h.push('<div class="rmd-strobe-export">');
    h.push('<label class="rmd-strobe-export-field">Format<select data-rmd="strobe-export-format"><option value="png" selected>PNG</option><option value="svg">SVG</option><option value="tiff">TIFF</option><option value="pdf">PDF</option></select></label>');
    h.push('<label class="rmd-strobe-export-field">DPI<select data-rmd="strobe-export-dpi"><option value="300" selected>300 dpi</option><option value="600">600 dpi</option></select></label>');
    h.push('<label class="rmd-strobe-export-field">Width<select data-rmd="strobe-export-width"><option value="3.5">3.5 in (1 col)</option><option value="7" selected>7 in (2 col)</option></select></label>');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="strobe-export-figure"><span data-rmd="strobe-export-label">Download PNG</span></button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd="strobe-save">Save numbers</button>');
    h.push('</div>');

    h.push('<div class="rmd-strobe-grid">');

    // Form column
    h.push('<div class="rmd-strobe-form">');

    // Group 1: Identification and screening
    h.push('<div class="rmd-strobe-group">');
    h.push('<h4>1. Screening and eligibility</h4>');
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-potentially">Potentially eligible (all people identified before screening)</label><input type="number" min="0" step="1" id="rmd-sf-potentially" class="rmd-strobe-input" value="' + esc(d.potentiallyEligible) + '" placeholder="Enter count" /></div>');
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-examined">Examined for eligibility (people checked against inclusion and exclusion rules)</label><input type="number" min="0" step="1" id="rmd-sf-examined" class="rmd-strobe-input" value="' + esc(d.examinedForEligibility) + '" placeholder="Enter count" /></div>');
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-excluded">Excluded (people left out after checking eligibility)</label><input type="number" min="0" step="1" id="rmd-sf-excluded" class="rmd-strobe-input" value="' + esc(d.excludedTotal) + '" placeholder="Enter count" /></div>');
    h.push(renderReasonsHtml("excluded", d.excludedReasons));
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-confirmed">Confirmed eligible (people who met all eligibility criteria)</label><input type="number" min="0" step="1" id="rmd-sf-confirmed" class="rmd-strobe-input" value="' + esc(d.confirmedEligible) + '" placeholder="Enter count" /></div>');
    h.push('</div>');

    // Group 2: Inclusion, follow-up, analysis
    h.push('<div class="rmd-strobe-group">');
    h.push('<h4>2. Inclusion, follow-up, and analysis</h4>');
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-included">Included in study (people enrolled in the study)</label><input type="number" min="0" step="1" id="rmd-sf-included" class="rmd-strobe-input" value="' + esc(d.includedInStudy) + '" placeholder="Enter count" /></div>');
    var isDiagForm = d.studyDesign === "diagnostic";
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-completed">' + (isDiagForm ? "Index &amp; reference done (conclusive test results)" : "Completed follow-up (participants with complete follow-up data)") + '</label><input type="number" min="0" step="1" id="rmd-sf-completed" class="rmd-strobe-input" value="' + esc(d.completedFollowUp) + '" placeholder="Enter count" /></div>');
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-lost">' + (isDiagForm ? "No reference / inconclusive (missing reference standard or untraced)" : "Lost to follow-up (participants who dropped out or could not be traced)") + '</label><input type="number" min="0" step="1" id="rmd-sf-lost" class="rmd-strobe-input" value="' + esc(d.lostToFollowUpTotal) + '" placeholder="Enter count" /></div>');
    h.push(renderReasonsHtml("lost", d.lostToFollowUpReasons));
    h.push('<div class="rmd-strobe-field"><label for="rmd-sf-analysed">Analysed (participants included in the final analysis)</label><input type="number" min="0" step="1" id="rmd-sf-analysed" class="rmd-strobe-input" value="' + esc(d.analysed) + '" placeholder="Enter count" /></div>');
    h.push('</div>');

    h.push('</div>'); // form

    // Live SVG preview column
    h.push('<div class="rmd-strobe-preview-col">');
    h.push('<div id="rmd-strobe-svg-wrap" class="rmd-strobe-svg-wrap">');
    h.push(generateStrobeSvg(d));
    h.push('</div>');
    h.push('<p class="rmd-what-mean" data-rmd="strobe-how-to-read">How to read this: follow the main boxes down from potentially eligible to analysed to see how many participants stayed at each stage. Side boxes show how many were excluded or lost to follow-up and why.</p>');
    h.push('</div>');

    h.push('</div>'); // grid
    h.push('</div></div>');
    container.innerHTML = h.join("");
    wireEvents(container, proj, pid, d);
  }

  function readFormData(container, proj) {
    function valOf(sel) {
      var el = container.querySelector(sel);
      return el ? String(el.value || "") : "";
    }
    function readReasons(rowSel) {
      var rows = container.querySelectorAll(rowSel);
      var out = [], i;
      for (i = 0; i < rows.length; i++) {
        var rEl = rows[i].querySelector(".rmd-strobe-reason-text");
        var cEl = rows[i].querySelector(".rmd-strobe-reason-count");
        out.push({
          reason: rEl ? String(rEl.value || "") : "",
          count: cEl ? String(cEl.value || "") : ""
        });
      }
      return out;
    }
    return {
      studyDesign: designOf(proj),
      potentiallyEligible: valOf("#rmd-sf-potentially"),
      examinedForEligibility: valOf("#rmd-sf-examined"),
      excludedTotal: valOf("#rmd-sf-excluded"),
      excludedReasons: readReasons(".rmd-strobe-excl-row"),
      confirmedEligible: valOf("#rmd-sf-confirmed"),
      includedInStudy: valOf("#rmd-sf-included"),
      completedFollowUp: valOf("#rmd-sf-completed"),
      lostToFollowUpTotal: valOf("#rmd-sf-lost"),
      lostToFollowUpReasons: readReasons(".rmd-strobe-lost-row"),
      analysed: valOf("#rmd-sf-analysed")
    };
  }

  function wireEvents(container, proj, pid, currentData) {
    if (!container || !container.querySelector) return;

    function refreshLive() {
      var cur = readFormData(container, proj);
      var svgWrap = container.querySelector("#rmd-strobe-svg-wrap");
      if (svgWrap) svgWrap.innerHTML = generateStrobeSvg(cur);

      var arith = checkStrobeArithmetic(cur);
      var banner = container.querySelector("#rmd-strobe-banner");
      if (banner) {
        var b = bannerStyleAndHtml(arith);
        banner.setAttribute("style", b.style);
        banner.innerHTML = b.html;
      }
    }

    var formEl = container.querySelector(".rmd-strobe-form");
    if (formEl) {
      formEl.addEventListener("input", refreshLive);
      formEl.addEventListener("click", function (ev) {
        var target = ev.target;
        while (target && target !== formEl) {
          if (target.getAttribute && target.getAttribute("data-rmd")) break;
          target = target.parentNode;
        }
        if (!target || target === formEl) return;
        var act = target.getAttribute("data-rmd");
        var cur = readFormData(container, proj);
        var idx;
        if (act === "strobe-add-excl-reason") {
          cur.excludedReasons.push({ reason: "", count: "" });
          renderContent(container, proj, pid, cur);
        } else if (act === "strobe-rm-excl-reason") {
          idx = parseInt(target.getAttribute("data-idx"), 10);
          if (!isNaN(idx) && idx >= 0 && idx < cur.excludedReasons.length) {
            cur.excludedReasons.splice(idx, 1);
            renderContent(container, proj, pid, cur);
          }
        } else if (act === "strobe-add-lost-reason") {
          cur.lostToFollowUpReasons.push({ reason: "", count: "" });
          renderContent(container, proj, pid, cur);
        } else if (act === "strobe-rm-lost-reason") {
          idx = parseInt(target.getAttribute("data-idx"), 10);
          if (!isNaN(idx) && idx >= 0 && idx < cur.lostToFollowUpReasons.length) {
            cur.lostToFollowUpReasons.splice(idx, 1);
            renderContent(container, proj, pid, cur);
          }
        }
      });
    }

    var saveBtn = container.querySelector('[data-rmd="strobe-save"]');
    if (saveBtn) {
      saveBtn.onclick = function () {
        var cur = readFormData(container, proj);
        cur.updatedAt = new Date().toISOString();
        if (G.RMDStore && G.RMDStore.put) {
          G.RMDStore.put(pid, "strobe", "flow", cur).then(function () {
            saveBtn.textContent = "Saved";
            setTimeout(function () { saveBtn.textContent = "Save numbers"; }, 2000);
          });
        }
      };
    }

    var formatSel = container.querySelector('[data-rmd="strobe-export-format"]');
    var dpiSel = container.querySelector('[data-rmd="strobe-export-dpi"]');
    var widthSel = container.querySelector('[data-rmd="strobe-export-width"]');
    var expBtn = container.querySelector('[data-rmd="strobe-export-figure"]');
    var expLabel = container.querySelector('[data-rmd="strobe-export-label"]');

    function syncExportUi() {
      var fmt = formatSel ? String(formatSel.value || "png") : "png";
      var raster = fmt !== "svg";
      if (dpiSel) dpiSel.disabled = !raster;
      if (expLabel) expLabel.textContent = "Download " + fmt.toUpperCase();
      if (dpiSel && dpiSel.parentNode && dpiSel.parentNode.style) {
        dpiSel.parentNode.style.opacity = raster ? "1" : "0.45";
      }
    }
    if (formatSel) formatSel.onchange = syncExportUi;
    syncExportUi();

    if (expBtn) {
      expBtn.onclick = function () {
        var cur = readFormData(container, proj);
        exportFigure(cur, proj, {
          format: formatSel ? formatSel.value : "png",
          dpi: dpiSel ? dpiSel.value : 300,
          widthIn: widthSel ? widthSel.value : 7
        });
      };
    }
  }

  var API = {
    isObservationalProject: isObservationalProject,
    emptyFlowData: emptyFlowData,
    parseCount: parseCount,
    hasData: hasStrobeData,
    checkArithmetic: checkStrobeArithmetic,
    generateSvg: generateStrobeSvg,
    exportFigure: exportFigure,
    render: render
  };

  if (G) {
    G.SMD_RESEARCH_STROBE = API;
    SMD.screens[KEY] = {
      render: render,
      generateSvg: generateStrobeSvg,
      hasData: hasStrobeData,
      isObservationalProject: isObservationalProject
    };
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
