/* StewardMD - ResearchMD Meta-Analysis & Forest Plot Screen (window.SMD_RESEARCH.screens.run).
 * ES5 only, buildless, mobile-first.
 * Runs meta-analysis via SMD_RESEARCH_ENGINE, renders inline SVG forest plot, and exports CSV + manifest.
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

  var RATIO_MEASURES = { OR: 1, RR: 1, HR: 1 };

  function figureExportModule() {
    var m = G.SMD_FIGURE_EXPORT;
    if (!m && typeof require === "function") {
      try { m = require("./research-figure-export.js"); } catch (e) { m = null; }
    }
    return m;
  }

  // Current analysis settings
  var runSettings = {
    projectId: null,
    measure: null,
    model: "random_dl", // "random_dl", "fixed", "random_reml"
    test: "wald",       // "wald", "knha"
    level: 0.95
  };

  function defaultFigCustom() {
    return {
      title: "", xLabel: "", yLabel: "", palette: "default",
      fontSize: 12, decimals: 2, width: "", height: ""
    };
  }
  var figCustom = defaultFigCustom();
  var figCustomProjectId = null;
  var activeSensKind = "";

  function mergeFigCustomOpts(base, minWidth) {
    var out = {}, k;
    if (base) for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    if (figCustom.title) out.title = figCustom.title;
    if (figCustom.xLabel) out.xLabel = figCustom.xLabel;
    if (figCustom.yLabel) out.yLabel = figCustom.yLabel;
    if (figCustom.palette && figCustom.palette !== "default") out.palette = figCustom.palette;
    var fs = Number(figCustom.fontSize);
    if (isFinite(fs) && fs >= 8 && fs <= 20) out.fontSize = fs;
    var dec = (figCustom.decimals !== "" && figCustom.decimals != null) ? Number(figCustom.decimals) : NaN;
    if (isFinite(dec) && dec >= 0 && dec <= 6) out.decimals = Math.round(dec);
    var w = Number(figCustom.width);
    if (isFinite(w) && w >= 320 && w <= 2400) out.width = minWidth ? Math.max(minWidth, Math.round(w)) : Math.round(w);
    var h = Number(figCustom.height);
    if (isFinite(h) && h >= 200 && h <= 2400) out.height = Math.round(h);
    return out;
  }

  function figureCustomiseHtml() {
    var pal = figCustom.palette || "default";
    var fs = Number(figCustom.fontSize) || 12;
    var dec = (figCustom.decimals !== "" && figCustom.decimals != null) ? Number(figCustom.decimals) : 2;
    var h = [];
    h.push('    <details class="rmd-fig-custom" data-rmd="run-fig-custom">');
    h.push('      <summary class="rmd-fig-custom-toggle"><span>Customise figure</span><svg class="rmd-fig-custom-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg></summary>');
    h.push('      <div class="rmd-fig-custom-grid">');
    h.push('        <div class="rmd-fig-custom-field"><label>Figure title<input type="text" data-rmd="fig-opt-title" placeholder="Default title" value="' + esc(figCustom.title) + '"></label></div>');
    h.push('        <div class="rmd-fig-custom-field"><label>Palette<select data-rmd="fig-opt-palette">' +
      '<option value="default"' + (pal === "default" ? ' selected' : '') + '>Default</option>' +
      '<option value="colourblind"' + (pal === "colourblind" ? ' selected' : '') + '>Colour-blind safe</option>' +
      '<option value="greyscale"' + (pal === "greyscale" ? ' selected' : '') + '>Greyscale</option></select></label></div>');
    h.push('        <div class="rmd-fig-custom-field"><label>X-axis label<input type="text" data-rmd="fig-opt-xlabel" placeholder="Default X-axis label" value="' + esc(figCustom.xLabel) + '"></label></div>');
    h.push('        <div class="rmd-fig-custom-field"><label>Y-axis label<input type="text" data-rmd="fig-opt-ylabel" placeholder="Default Y-axis label" value="' + esc(figCustom.yLabel) + '"></label></div>');
    h.push('        <div class="rmd-fig-custom-field"><label>Font size<select data-rmd="fig-opt-fontsize">' +
      '<option value="10"' + (fs === 10 ? ' selected' : '') + '>10 px</option>' +
      '<option value="11"' + (fs === 11 ? ' selected' : '') + '>11 px</option>' +
      '<option value="12"' + (fs === 12 ? ' selected' : '') + '>12 px (default)</option>' +
      '<option value="14"' + (fs === 14 ? ' selected' : '') + '>14 px</option>' +
      '<option value="16"' + (fs === 16 ? ' selected' : '') + '>16 px</option></select></label></div>');
    h.push('        <div class="rmd-fig-custom-field"><label>Decimal places<select data-rmd="fig-opt-decimals">' +
      '<option value="1"' + (dec === 1 ? ' selected' : '') + '>1</option>' +
      '<option value="2"' + (dec === 2 ? ' selected' : '') + '>2 (default)</option>' +
      '<option value="3"' + (dec === 3 ? ' selected' : '') + '>3</option>' +
      '<option value="4"' + (dec === 4 ? ' selected' : '') + '>4</option></select></label></div>');
    h.push('        <div class="rmd-fig-custom-field"><label>Width (px)<input type="number" min="360" max="2400" step="20" data-rmd="fig-opt-width" placeholder="Auto" value="' + esc(figCustom.width) + '"></label></div>');
    h.push('        <div class="rmd-fig-custom-field"><label>Height (px)<input type="number" min="200" max="2400" step="20" data-rmd="fig-opt-height" placeholder="Auto" value="' + esc(figCustom.height) + '"></label></div>');
    h.push('        <div class="rmd-fig-custom-actions"><button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd="fig-opt-reset">Reset defaults</button></div>');
    h.push('      </div>');
    h.push('    </details>');
    return h.join("\n");
  }

  function hasCountInputs(inp) {
    return !!(inp && inp.events1 !== undefined && inp.events1 !== null && inp.n1 !== undefined && inp.n1 !== null &&
      inp.events2 !== undefined && inp.events2 !== null && inp.n2 !== undefined && inp.n2 !== null);
  }

  function hasMeanInputs(inp) {
    return !!(inp && inp.mean1 !== undefined && inp.mean1 !== null && inp.sd1 !== undefined && inp.sd1 !== null &&
      inp.n1 !== undefined && inp.n1 !== null && inp.mean2 !== undefined && inp.mean2 !== null &&
      inp.sd2 !== undefined && inp.sd2 !== null && inp.n2 !== undefined && inp.n2 !== null);
  }

  function hasCiOrGenericInputs(inp) {
    if (!inp) return false;
    var hasCi = inp.effect !== undefined && inp.effect !== null && inp.ciLower !== undefined && inp.ciUpper !== undefined;
    var hasGen = inp.yi !== undefined && inp.yi !== null && (inp.se != null || inp.sei != null || inp.vi != null);
    return !!(hasCi || hasGen);
  }

  function compatibleMeasuresFor(studies) {
    var list = studies || [];
    if (!list.length) return ["RR", "OR", "RD"];
    var allCounts = true, allMeans = true, allDirect = true;
    for (var i = 0; i < list.length; i++) {
      var inp = (list[i] && list[i].inputs) || {};
      if (!hasCountInputs(inp)) allCounts = false;
      if (!hasMeanInputs(inp)) allMeans = false;
      if (!hasCiOrGenericInputs(inp)) allDirect = false;
    }
    if (allDirect) return ["RR", "OR", "HR", "RD", "MD", "SMD"];
    if (allCounts && !allMeans) return ["RR", "OR", "RD"];
    if (allMeans && !allCounts) return ["MD", "SMD"];
    if (allCounts && allMeans) return ["RR", "OR", "RD", "MD", "SMD"];
    return [];
  }

  function checkMeasureCompatibility(measure, studies) {
    var list = studies || [];
    if (!list.length) return { ok: true };
    var needsContinuous = (measure === "MD" || measure === "SMD");
    var needsCounts = (measure === "RR" || measure === "OR" || measure === "RD");
    var needsDirect = (measure === "HR");
    for (var i = 0; i < list.length; i++) {
      var s = list[i] || {};
      var inp = s.inputs || {};
      var label = s.label || ("Study " + (i + 1));
      if (hasCiOrGenericInputs(inp)) continue;
      if (needsContinuous && !hasMeanInputs(inp)) {
        if (hasCountInputs(inp)) {
          return {
            ok: false,
            suggested: "RR",
            message: label + " (and studies with event counts like " + inp.events1 + "/" + inp.n1 + ") do not have Mean and SD values needed for " + (MEASURE_LABELS[measure] || measure) + ". Switch Effect Measure to Risk ratio (RR), Odds ratio (OR), or Risk difference (RD)."
          };
        }
        return {
          ok: false,
          suggested: "MD",
          message: label + " is missing Mean, SD, or sample size (N) needed for " + (MEASURE_LABELS[measure] || measure) + "."
        };
      }
      if (needsCounts && !hasCountInputs(inp)) {
        if (hasMeanInputs(inp)) {
          return {
            ok: false,
            suggested: "MD",
            message: label + " reports Mean and SD rather than event counts. Switch Effect Measure to Mean difference (MD) or Standardised mean difference (SMD)."
          };
        }
        return {
          ok: false,
          suggested: "RR",
          message: label + " is missing 2x2 event counts needed for " + (MEASURE_LABELS[measure] || measure) + "."
        };
      }
      if (needsDirect) {
        return {
          ok: false,
          suggested: hasMeanInputs(inp) ? "MD" : "RR",
          message: "Hazard ratio (HR) requires reported Hazard Ratio and 95% CI values on each study. Switch to " + (hasMeanInputs(inp) ? "Mean difference (MD)." : "Risk ratio (RR), Odds ratio (OR), or Risk difference (RD).")
        };
      }
    }
    return { ok: true };
  }

  function friendlyCalcError(err, measure, verifiedStudies) {
    var raw = String((err && err.message) || err || "Could not run meta-analysis.");
    var compat = checkMeasureCompatibility(measure, verifiedStudies);
    if (!compat.ok) return compat;
    var byId = {};
    for (var i = 0; i < (verifiedStudies || []).length; i++) {
      var st = verifiedStudies[i];
      if (st && st.id) byId[st.id] = st.label || st.id;
    }
    var msg = raw.replace(/^research:\s*/i, "").replace(/study\s+(\S+)/gi, function (m, sid) {
      return byId[sid] ? ('study "' + byId[sid] + '"') : m;
    });
    return { ok: false, suggested: null, message: msg };
  }

  function fmtNum(n, digits) {
    if (n == null || !isFinite(n)) return "N/A";
    var d = digits !== undefined ? digits : 2;
    return Number(n).toFixed(d);
  }

  function fmtP(p) {
    if (p == null || !isFinite(p)) return "N/A";
    if (p < 0.0001) return "< 0.0001";
    if (p < 0.001) return "< 0.001";
    return p.toFixed(4);
  }

  var MEASURE_LABELS = {
    RR: "Risk ratio (RR)",
    OR: "Odds ratio (OR)",
    HR: "Hazard ratio (HR)",
    RD: "Risk difference (RD)",
    MD: "Mean difference (MD)",
    SMD: "Standardised mean difference (SMD)"
  };

  var REPORT_WHY = {
    counts: "Risk ratio (RR): the chance of the event with treatment divided by the chance without it.",
    average: "Mean difference (MD): the average in one group minus the average in the other.",
    ratio: "The ratio each study reported, with its 95% confidence interval (CI)."
  };

  /* Normal CDF (Zelen & Severo approximation), same as the manuscript screen,
   * for the two-sided p of the pooled effect. */
  function normCdf(x) {
    var t = 1 / (1 + 0.2316419 * Math.abs(x));
    var d = 0.3989422804014327 * Math.exp(-x * x / 2);
    var p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x >= 0 ? 1 - p : p;
  }

  function pooledP(result) {
    var pooled = result && result.pooled;
    if (!pooled || pooled.effect == null || !pooled.se) return undefined;
    return 2 * (1 - normCdf(Math.abs(pooled.effect / pooled.se)));
  }

  /* Deterministic "What this means" lines under the result cards. RD has no
   * plain-words rule in the helper, so only heterogeneity and p are shown. */
  function whatMeansHtml(result, measure) {
    var explain = G.SMD_RESEARCH_EXPLAIN;
    if (!explain || !result) return "";
    var isRatio = !!RATIO_MEASURES[measure];
    var pooled = result.pooled || {};
    var het = result.heterogeneity || {};
    var est = isRatio ? Math.exp(pooled.effect) : pooled.effect;
    var lo = isRatio ? Math.exp(pooled.ciLower) : pooled.ciLower;
    var hi = isRatio ? Math.exp(pooled.ciUpper) : pooled.ciUpper;
    var lines = [];
    if (measure !== "RD" && isFinite(est) && isFinite(lo) && isFinite(hi)) {
      try {
        lines.push(explain.effect({ measure: measure, estimate: est, ciLower: lo, ciUpper: hi, p: pooledP(result) }));
      } catch (e) {}
    }
    if (het.i2 != null) {
      try { lines.push(explain.heterogeneity(het.i2, het.tau2)); } catch (e) {}
    }
    if (het.p != null) {
      try { lines.push("Test of Homogeneity: " + explain.pValue(het.p)); } catch (e) {}
    }
    if (!lines.length) return "";
    var h = ['<div class="rmd-what-mean-box">', '<p class="rmd-what-mean-title">What this means</p>'];
    for (var i = 0; i < lines.length; i++) h.push('<p class="rmd-what-mean">' + esc(lines[i]) + '</p>');
    h.push('</div>');
    return h.join("");
  }

  /* The engine takes flat study fields (events1/n1/...), while the store keeps
   * them under inputs. Same mapping the Calculate button uses. */
  function engineStudiesOf(studies) {
    var out = [];
    for (var i = 0; i < (studies || []).length; i++) {
      var s = studies[i];
      var item = { id: s.id, label: s.label, verified: true };
      if (s.inputs) {
        for (var key in s.inputs) {
          if (Object.prototype.hasOwnProperty.call(s.inputs, key)) item[key] = s.inputs[key];
        }
      }
      out.push(item);
    }
    return out;
  }

  /* The last saved run fixes the model, test and level for the check analyses,
   * so a leave-one-out or funnel plot can never silently use different settings. */
  function activeAnalysisProject(project, studies) {
    var ar = SMD.store.getActiveRunResult();
    var m = (ar && ar.manifest) || {};
    return {
      measure: m.measure || runSettings.measure,
      model: m.model || runSettings.model,
      test: m.test || runSettings.test,
      level: m.level || runSettings.level,
      studies: engineStudiesOf(studies),
      createdAt: project && project.createdAt
    };
  }

  function effectOnScale(effect, measure) {
    return RATIO_MEASURES[measure] ? Math.exp(effect) : effect;
  }

  function sensitivityCardHtml(activeResult, verifiedStudies) {
    if (!activeResult) return "";
    var k = verifiedStudies.length;
    var measure = (activeResult.manifest && activeResult.manifest.measure) || "RR";
    var h = [];
    h.push('<div class="rmd-card rmd-sens-card" id="rmdSensitivityCard">');
    h.push('  <h3 class="rmd-card-heading">Sensitivity and publication bias</h3>');
    h.push('  <p class="rmd-muted">Checks that the pooled result is not carried by one study, and looks for small-study effects when there are enough studies.</p>');
    var sbStyle = ' style="min-height:48px;"';
    h.push('  <div class="rmd-run-export-actions" style="display:flex;flex-wrap:wrap;gap:8px;">');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sens-loo"' + (k < 3 ? ' disabled' : '') + sbStyle + '>Leave-one-out</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sens-baujat"' + (k < 3 ? ' disabled' : '') + sbStyle + '>Baujat plot</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sens-galbraith"' + (k < 2 ? ' disabled' : '') + sbStyle + '>Galbraith plot</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sens-fixed"' + sbStyle + '>Fixed-effect check</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sens-funnel"' + (k < 10 ? ' disabled' : '') + sbStyle + '>Funnel plot</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="sens-egger"' + (k < 10 ? ' disabled' : '') + sbStyle + '>Egger test</button>');
    h.push('  </div>');
    if (k < 3) h.push('  <p class="rmd-muted">Leave-one-out and Baujat plot need at least three studies.</p>');
    if (k < 10) h.push('  <p class="rmd-muted">The funnel plot and Egger test are only used at 10 or more studies. This analysis has ' + k + '.</p>');
    h.push('  <div id="rmdSensitivityOut" role="status" aria-live="polite"></div>');
    h.push('</div>');
    return h.join("\n");
  }

  function sensLabel(studies, id) {
    for (var i = 0; i < studies.length; i++) {
      if (studies[i] && studies[i].id === id) return studies[i].label || id;
    }
    return id;
  }

  function outcomeLabel(measure) {
    return measure === "OR" ? "odds ratio" : measure === "RR" ? "risk ratio" : measure === "HR" ? "hazard ratio" : "effect";
  }

  function renderLooTable(rows, ap) {
    var measure = ap.measure;
    var isRatio = !!RATIO_MEASURES[measure];
    var flips = 0;
    var h = [];
    h.push('<div class="rmd-sens-table-wrap">');
    h.push('<table class="rmd-count-table" data-rmd="sens-loo-table">');
    h.push('<thead><tr><th scope="col">Study omitted</th><th scope="col">Pooled ' + esc(outcomeLabel(measure)) + ' (95% CI)</th><th scope="col">I&sup2;</th></tr></thead><tbody>');
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var est = effectOnScale(r.effect, measure);
      var lo = effectOnScale(r.ciLower, measure);
      var hi = effectOnScale(r.ciUpper, measure);
      var crosses = isRatio ? (lo <= 1 && hi >= 1) : (lo <= 0 && hi >= 0);
      if (crosses) flips++;
      h.push('<tr><td>' + esc(sensLabel(ap.studies, r.id)) + '</td><td>' + fmtNum(est, 3) + ' (' + fmtNum(lo, 3) + ' to ' + fmtNum(hi, 3) + ')' + (crosses ? ' <span class="rmd-muted">crosses no effect</span>' : '') + '</td><td>' + fmtNum(r.i2, 1) + '%</td></tr>');
    }
    h.push('</tbody></table>');
    h.push('</div>');
    h.push('<p class="rmd-muted">Each row refits the model with that one study removed. ' + flips + ' of ' + rows.length + ' refits ' + (flips === 1 ? 'has' : 'have') + ' a confidence interval that includes no effect.</p>');
    return h.join("");
  }

  function renderFixedTable(ap) {
    var engine = G.SMD_RESEARCH_ENGINE;
    var fixed = engine.run({
      measure: ap.measure, model: "fixed", test: "wald", level: ap.level,
      studies: ap.studies, createdAt: ap.createdAt
    });
    var isRatio = !!RATIO_MEASURES[ap.measure];
    var est = isRatio ? Math.exp(fixed.pooled.effect) : fixed.pooled.effect;
    var lo = isRatio ? Math.exp(fixed.pooled.ciLower) : fixed.pooled.ciLower;
    var hi = isRatio ? Math.exp(fixed.pooled.ciUpper) : fixed.pooled.ciUpper;
    return '<table class="rmd-count-table" data-rmd="sens-fixed-table"><tbody>' +
      '<tr><td>Fixed-effect ' + esc(outcomeLabel(ap.measure)) + '</td><td>' + fmtNum(est, 3) + ' (' + fmtNum(lo, 3) + ' to ' + fmtNum(hi, 3) + ')</td></tr>' +
      '<tr><td>I&sup2;</td><td>' + fmtNum(fixed.heterogeneity.i2, 1) + '%</td></tr>' +
      '</tbody></table><p class="rmd-muted">A fixed-effect estimate assumes every study measures the same effect. A large difference from the random-effects estimate is another sign of between-study heterogeneity.</p>';
  }

  function sensThemeName() {
    var dark = false;
    try { dark = document.body.classList.contains("v3-dark") || document.body.classList.contains("dark"); } catch (e) {}
    return dark ? "dark" : "light";
  }

  function sensLabelMap(studies) {
    var map = {};
    for (var i = 0; i < (studies || []).length; i++) {
      if (studies[i] && studies[i].id != null) map[studies[i].id] = studies[i].label || studies[i].id;
    }
    return map;
  }

  function renderLooBlock(rows, ap, activeResult) {
    var plots = G.SMD_RESEARCH_PLOTS;
    var h = [];
    if (plots && typeof plots.leaveOneOutSvg === "function") {
      var overall = activeResult && activeResult.result ? activeResult.result.pooled : null;
      h.push('<div class="rmd-svg-scroll-container" data-rmd="sens-loo-plot">');
      h.push(plots.leaveOneOutSvg(rows, mergeFigCustomOpts({
        theme: sensThemeName(),
        width: 980,
        measure: ap.measure,
        level: ap.level,
        labelMap: sensLabelMap(ap.studies),
        title: "Leave-one-out meta-analysis",
        subtitle: "Pooled " + outcomeLabel(ap.measure) + " after omitting one study at a time",
        overall: overall
      }, 600)));
      h.push('</div>');
      h.push('<p class="rmd-what-mean" data-rmd="sens-loo-help">How to read this: leave-one-out analysis (each row re-pools the studies after leaving one out). If every row stays on the same side of the line, no single study is carrying the result.</p>');
    } else {
      h.push('<p class="rmd-muted">The leave-one-out figure could not be drawn.</p>');
    }
    h.push(renderLooTable(rows, ap));
    return h.join("");
  }

  function figureExportControlsHtml(attrs, btnClass) {
    var selStyle = 'font:13px var(--rmd-f);padding:8px 10px;height:48px;min-height:48px;box-sizing:border-box;border-radius:8px;border:1px solid var(--rmd-line);background:var(--rmd-card);color:var(--rmd-ink);';
    var lblStyle = 'display:inline-flex;align-items:center;gap:6px;font:600 12px var(--rmd-f);color:var(--rmd-mut);min-height:48px;';
    var h = [];
    h.push('      <label style="' + lblStyle + '">Format');
    h.push('        <select ' + attrs.format + ' style="' + selStyle + '">');
    h.push('          <option value="png" selected>PNG</option><option value="svg">SVG (vector)</option><option value="tiff">TIFF</option><option value="pdf">PDF</option>');
    h.push('        </select>');
    h.push('      </label>');
    h.push('      <label style="' + lblStyle + '">DPI');
    h.push('        <select ' + attrs.dpi + ' style="' + selStyle + '">');
    h.push('          <option value="300" selected>300</option><option value="600">600</option>');
    h.push('        </select>');
    h.push('      </label>');
    h.push('      <label style="' + lblStyle + '">Width');
    h.push('        <select ' + attrs.width + ' style="' + selStyle + '">');
    h.push('          <option value="3.5">1 column (3.5 in)</option><option value="7" selected>2 columns (7 in)</option>');
    h.push('        </select>');
    h.push('      </label>');
    h.push('      <button type="button" class="rmd-btn ' + (btnClass || 'rmd-btn-primary') + ' rmd-btn-sm" ' + attrs.button + ' style="min-height:48px;">');
    h.push('        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>');
    h.push('        <span ' + attrs.label + '>Download PNG</span>');
    h.push('      </button>');
    return h.join("\n");
  }

  function bindFigureExportControls(root, attrs, onExport) {
    if (!root) return;
    var formatSel = root.querySelector('[' + attrs.format + ']');
    var dpiSel = root.querySelector('[' + attrs.dpi + ']');
    var widthSel = root.querySelector('[' + attrs.width + ']');
    var expBtn = root.querySelector('[' + attrs.button + ']');
    var figLabel = root.querySelector('[' + attrs.label + ']');
    function sync() {
      var fmt = formatSel ? String(formatSel.value || "png") : "png";
      var raster = fmt !== "svg";
      if (dpiSel) dpiSel.disabled = !raster;
      if (figLabel) figLabel.textContent = "Download " + fmt.toUpperCase();
      if (dpiSel && dpiSel.parentNode && dpiSel.parentNode.style) {
        dpiSel.parentNode.style.opacity = raster ? "1" : "0.45";
      }
    }
    if (formatSel) formatSel.onchange = sync;
    sync();
    if (expBtn) {
      expBtn.onclick = function () {
        onExport({
          format: formatSel ? formatSel.value : "png",
          dpi: dpiSel ? dpiSel.value : 300,
          widthIn: widthSel ? widthSel.value : 7
        });
      };
    }
  }

  var BAUJAT_EXPORT_ATTRS = {
    format: 'data-rmd="baujat-export-format"',
    dpi: 'data-rmd="baujat-export-dpi"',
    width: 'data-rmd="baujat-export-width"',
    button: 'data-rmd="baujat-export-btn"',
    label: 'data-rmd="baujat-export-label"'
  };

  var FOREST_EXPORT_ATTRS = {
    format: 'data-rmd="export-figure-format"',
    dpi: 'data-rmd="export-figure-dpi"',
    width: 'data-rmd="export-figure-width"',
    button: 'data-rmd="export-png"',
    label: 'data-rmd="export-figure-label"'
  };

  function renderBaujatBlock(data, ap) {
    var plots = G.SMD_RESEARCH_PLOTS;
    if (!plots || typeof plots.baujatSvg !== "function") return '<p class="rmd-muted">The Baujat plot could not be drawn.</p>';
    var labels = sensLabelMap(ap.studies);
    var h = [];
    h.push('<div class="rmd-svg-scroll-container" data-rmd="sens-baujat-plot">');
    h.push(plots.baujatSvg(data.points, mergeFigCustomOpts({
      theme: sensThemeName(),
      labelMap: labels,
      pointLabels: true,
      title: "Baujat plot",
      subtitle: "Heterogeneity contribution (Q) against influence on the pooled " + outcomeLabel(ap.measure)
    }, 360)));
    h.push('</div>');
    h.push('<p class="rmd-what-mean" data-rmd="sens-baujat-help">How to read this: Baujat plot (each dot shows how much one study adds to heterogeneity on the bottom axis and shifts the pooled result on the side axis). Studies toward the top-right corner drive both inconsistency and the overall result.</p>');
    h.push('<div class="rmd-run-export-actions" data-rmd="sens-baujat-export" style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 12px;">');
    h.push(figureExportControlsHtml(BAUJAT_EXPORT_ATTRS, "rmd-btn-subtle"));
    h.push('</div>');
    var sorted = (data.points || []).slice().sort(function (a, b) {
      return (b.x + b.y) - (a.x + a.y);
    });
    h.push('<div class="rmd-sens-table-wrap">');
    h.push('<table class="rmd-count-table" data-rmd="sens-baujat-table">');
    h.push('<thead><tr><th scope="col">Study</th><th scope="col">Heterogeneity contribution (Q)</th><th scope="col">Influence on pooled result</th></tr></thead><tbody>');
    for (var i = 0; i < sorted.length; i++) {
      var pt = sorted[i];
      var lbl = labels[pt.id] || pt.id || ("Study " + (i + 1));
      h.push('<tr><td>' + esc(lbl) + '</td><td>' + fmtNum(pt.x, 3) + '</td><td>' + fmtNum(pt.y, 3) + '</td></tr>');
    }
    h.push('</tbody></table>');
    h.push('</div>');
    return h.join("");
  }

  function renderGalbraithBlock(data, ap) {
    var plots = G.SMD_RESEARCH_PLOTS;
    if (!plots || typeof plots.galbraithSvg !== "function") return '<p class="rmd-muted">The Galbraith plot could not be drawn.</p>';
    var isRatio = !!RATIO_MEASURES[ap.measure];
    var yLabel = isRatio ? ("Standardised log " + outcomeLabel(ap.measure) + " (log effect/SE)") : "Standardised effect (effect/SE)";
    var h = [];
    h.push('<div class="rmd-svg-scroll-container" data-rmd="sens-galbraith-plot">');
    h.push(plots.galbraithSvg(data.points, mergeFigCustomOpts({
      theme: sensThemeName(),
      effect: data.effect,
      level: data.level,
      measure: data.measure,
      labelMap: sensLabelMap(ap.studies),
      pointLabels: true,
      title: "Galbraith plot",
      subtitle: "Precision against standardised effect, with the pooled slope",
      yLabel: yLabel
    }, 360)));
    h.push('</div>');
    h.push('<p class="rmd-what-mean" data-rmd="sens-galbraith-help">How to read this: Galbraith plot (each dot is a study, placed by its precision and standardised effect). Dots close to the solid line agree with the pooled estimate; dots far outside the dashed band are the studies adding most heterogeneity.</p>');
    h.push('<p class="rmd-muted">Pooled slope ' + fmtNum(data.effect, 3) + ' on the ' + esc(RATIO_MEASURES[ap.measure] ? "log" : "analysis") + ' scale, k = ' + data.k + '.</p>');
    return h.join("");
  }

  function funnelBlockHtml(fd, eggerRes, ap) {
    var plots = G.SMD_RESEARCH_PLOTS;
    if (!plots || typeof plots.funnelSvg !== "function") return '<p class="rmd-muted">The funnel plot could not be drawn.</p>';
    var dark = false;
    try { dark = document.body.classList.contains("v3-dark") || document.body.classList.contains("dark"); } catch (e) {}
    var points = [], i, pt;
    for (i = 0; i < (fd.points || []).length; i++) {
      pt = fd.points[i];
      points.push({ id: pt.id, label: sensLabel(ap.studies, pt.id), yi: pt.yi, se: pt.se });
    }
    var h = [];
    h.push('<div class="rmd-svg-scroll-container" data-rmd="sens-funnel-plot">');
    h.push(plots.funnelSvg({ points: points, fe: fd.fe, limits: fd.limits }, mergeFigCustomOpts({
      theme: dark ? "dark" : "light",
      title: "Funnel plot of pseudo-95% limits",
      xLabel: "Effect estimate (" + outcomeLabel(ap.measure) + ")",
      yLabel: "Standard error",
      pointLabels: true,
      egger: eggerRes,
      contourEnhanced: false
    }, 360)));
    h.push('</div>');
    h.push('<p class="rmd-what-mean" data-rmd="sens-funnel-help">How to read this: each dot is one study, and studies with more people sit higher up. If the dots are lopsided, small studies may differ from large ones, which suggests small-study effects but is not proof of publication bias.</p>');
    if (eggerRes) {
      h.push('<p class="rmd-muted" data-rmd="sens-egger-result">Egger test: intercept ' + fmtNum(eggerRes.est, 3) + ' (t = ' + fmtNum(eggerRes.t, 2) + ', df = ' + eggerRes.df + ', p ' + esc(fmtP(eggerRes.p)) + ').</p>');
    }
    return h.join("");
  }

  /* One entry point for the sensitivity checks so the UI and the tests exercise
   * the same code path. kind is loo, baujat, galbraith, fixed, funnel or egger. */
  function analyzeSensitivity(project, kind, activeResult) {
    var engine = G.SMD_RESEARCH_ENGINE;
    if (!engine) throw new Error("The analysis engine is not loaded.");
    if (!project) throw new Error("Run the meta-analysis first.");
    /* Accept either the store shape (inputs nested) or the flat engine shape. */
    if (project.studies && project.studies.length && project.studies[0].inputs) {
      project = {
        measure: project.measure, model: project.model, test: project.test,
        level: project.level, createdAt: project.createdAt,
        studies: engineStudiesOf(project.studies)
      };
    }
    if (kind === "loo") return { kind: kind, rows: engine.leaveOneOut(project) };
    if (kind === "baujat") {
      var res = activeResult && activeResult.result;
      var sameCount = res && res.weights && project.studies &&
        (res.weights.length + (res.excluded ? res.excluded.length : 0)) === project.studies.length;
      return { kind: kind, data: engine.baujat(project, sameCount ? { full: res } : undefined) };
    }
    if (kind === "galbraith") return { kind: kind, data: engine.galbraith(project) };
    if (kind === "fixed") {
      return { kind: kind, result: engine.run({
        measure: project.measure, model: "fixed", test: "wald", level: project.level,
        studies: project.studies, createdAt: project.createdAt
      }) };
    }
    if (kind === "funnel") return { kind: kind, data: engine.funnel(project) };
    if (kind === "egger") return { kind: kind, data: engine.funnel(project), egger: engine.egger(project) };
    throw new Error("Unknown check: " + kind);
  }

  function renderSensitivityKind(kind, out, ap, project, verifiedStudies, activeResult) {
    if (!out || !kind) return;
    function fail(err) {
      out.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><strong>' + esc((err && err.message) || "Could not run this check.") + '</strong></div>';
    }
    try {
      activeSensKind = kind;
      if (kind === "loo") {
        out.innerHTML = renderLooBlock(analyzeSensitivity(ap, "loo").rows, ap, activeResult);
      } else if (kind === "baujat") {
        out.innerHTML = renderBaujatBlock(analyzeSensitivity(ap, "baujat", activeResult).data, ap);
        bindFigureExportControls(out, BAUJAT_EXPORT_ATTRS, function (opts) {
          exportBaujatFigure(project, verifiedStudies, activeResult, opts);
        });
      } else if (kind === "galbraith") {
        out.innerHTML = renderGalbraithBlock(analyzeSensitivity(ap, "galbraith").data, ap);
      } else if (kind === "fixed") {
        out.innerHTML = renderFixedTable(ap);
      } else if (kind === "funnel") {
        out.innerHTML = funnelBlockHtml(analyzeSensitivity(ap, "funnel").data, null, ap);
      } else if (kind === "egger") {
        var res = analyzeSensitivity(ap, "egger");
        out.innerHTML = funnelBlockHtml(res.data, res.egger, ap);
      }
    } catch (e) {
      fail(e);
    }
  }

  function bindSensitivity(container, project, verifiedStudies, activeResult) {
    if (!activeResult) return;
    var out = container.querySelector("#rmdSensitivityOut");
    if (!out) return;
    var ap = activeAnalysisProject(project, verifiedStudies);
    var looBtn = container.querySelector('[data-rmd="sens-loo"]');
    var baujatBtn = container.querySelector('[data-rmd="sens-baujat"]');
    var galbraithBtn = container.querySelector('[data-rmd="sens-galbraith"]');
    var fixedBtn = container.querySelector('[data-rmd="sens-fixed"]');
    var funnelBtn = container.querySelector('[data-rmd="sens-funnel"]');
    var eggerBtn = container.querySelector('[data-rmd="sens-egger"]');
    if (looBtn) looBtn.onclick = function () { renderSensitivityKind("loo", out, ap, project, verifiedStudies, activeResult); };
    if (baujatBtn) baujatBtn.onclick = function () { renderSensitivityKind("baujat", out, ap, project, verifiedStudies, activeResult); };
    if (galbraithBtn) galbraithBtn.onclick = function () { renderSensitivityKind("galbraith", out, ap, project, verifiedStudies, activeResult); };
    if (fixedBtn) fixedBtn.onclick = function () { renderSensitivityKind("fixed", out, ap, project, verifiedStudies, activeResult); };
    if (funnelBtn) funnelBtn.onclick = function () { renderSensitivityKind("funnel", out, ap, project, verifiedStudies, activeResult); };
    if (eggerBtn) eggerBtn.onclick = function () { renderSensitivityKind("egger", out, ap, project, verifiedStudies, activeResult); };
  }

  function renderRunScreen(container) {
    var store = SMD.store;
    var engine = G.SMD_RESEARCH_ENGINE;
    if (!store) return;
    var project = store.getActiveProject();
    if (!project) {
      container.innerHTML = '<div class="rmd-empty-state"><p>No project selected.</p></div>';
      return;
    }

    var allStudies = store.getStudies(project.id);
    var verifiedStudies = allStudies.filter(function (s) { return !!s.verified; });
    var unverifiedCount = allStudies.length - verifiedStudies.length;

    // Detect primary measure from studies or preserve valid user selection
    if (runSettings.projectId !== project.id) {
      runSettings.projectId = project.id;
      runSettings.measure = null;
    }
    if (figCustomProjectId !== project.id) {
      figCustomProjectId = project.id;
      figCustom = defaultFigCustom();
      activeSensKind = "";
    }
    var compatList = compatibleMeasuresFor(verifiedStudies);
    var defaultMeasure = "RR";
    if (verifiedStudies.length > 0 && verifiedStudies[0].measure) {
      defaultMeasure = verifiedStudies[0].measure;
    } else if (compatList.length) {
      defaultMeasure = compatList[0];
    }
    var measure = runSettings.measure || defaultMeasure;
    var activeResult = store.getActiveRunResult();
    var displayMeasure = (activeResult && activeResult.manifest && activeResult.manifest.measure) || measure;

    var h = [];
    h.push('<div class="rmd-run-screen">');

    // Header (exports live below the Forest Plot, not at the top)
    h.push('  <div class="rmd-studies-topbar">');
    h.push('    <div class="rmd-topbar-left">');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="to-studies">');
    h.push('        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="15 18 9 12 15 6"></polyline></svg>');
    h.push('        <span>Studies</span>');
    h.push('      </button>');
    h.push('      <div class="rmd-topbar-proj-info">');
    h.push('        <h2 class="rmd-topbar-proj-title">Meta-Analysis &amp; Forest Plot</h2>');
    h.push('        <span class="rmd-badge rmd-badge-pill">' + esc(project.title) + '</span>');
    h.push('      </div>');
    h.push('    </div>');
    h.push('  </div>');

    // Two-pane or top/bottom layout: Left/Top is Settings, Right/Bottom is Plot & Stats
    h.push('  <div class="rmd-run-layout">');

    // SETTINGS CARD
    h.push('    <div class="rmd-run-settings-panel">');
    h.push('      <div class="rmd-card">');
    h.push('        <h3 class="rmd-card-heading">Analysis Specification</h3>');

    // Plain choosers: set the measure and model selects below without jargon.
    var reportKind = "counts";
    if (verifiedStudies.length && verifiedStudies[0].inputs) {
      var inp0 = verifiedStudies[0].inputs;
      if (inp0.mean1 !== undefined) reportKind = "average";
      else if (inp0.effect !== undefined || inp0.yi !== undefined) reportKind = "ratio";
    }
    var reportOpts = [
      { key: "counts", label: "Counts of people with the event" },
      { key: "average", label: "An average with spread" },
      { key: "ratio", label: "A ratio with its range" }
    ];
    h.push('        <div class="rmd-plain-chooser">');
    h.push('          <p class="rmd-plain-q">What did each study report?</p>');
    h.push('          <div class="rmd-plain-opts">');
    for (var ro = 0; ro < reportOpts.length; ro++) {
      h.push('            <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-plain-report="' + reportOpts[ro].key + '" aria-pressed="' + (reportKind === reportOpts[ro].key ? 'true' : 'false') + '">' + reportOpts[ro].label + '</button>');
    }
    h.push('          </div>');
    h.push('          <p class="rmd-plain-why" id="rmdPlainReportWhy">' + esc(REPORT_WHY[reportKind]) + '</p>');
    h.push('        </div>');

    var sameThing = runSettings.model === "fixed";
    var explainInit = G.SMD_RESEARCH_EXPLAIN;
    var modelWhyText = explainInit ? explainInit.model(sameThing ? "fixed" : "random") : "";
    h.push('        <div class="rmd-plain-chooser">');
    h.push('          <p class="rmd-plain-q">Should we assume every study measures the same thing?</p>');
    h.push('          <div class="rmd-plain-opts">');
    h.push('            <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-plain-model="same" aria-pressed="' + (sameThing ? 'true' : 'false') + '">Yes, the same thing</button>');
    h.push('            <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-plain-model="different" aria-pressed="' + (sameThing ? 'false' : 'true') + '">Not sure, probably a bit different</button>');
    h.push('          </div>');
    h.push('          <p class="rmd-plain-why" id="rmdPlainModelWhy">' + esc(modelWhyText) + '</p>');
    h.push('        </div>');

    h.push('        <form id="rmdRunConfigForm" class="rmd-form" novalidate>');

    h.push('          <div class="rmd-field">');
    h.push('            <label for="rmd_run_measure">Effect Measure</label>');
    h.push('            <select id="rmd_run_measure">');
    var measures = ["RR", "OR", "HR", "RD", "MD", "SMD"];
    for (var m = 0; m < measures.length; m++) {
      var mLabel = MEASURE_LABELS[measures[m]];
      h.push('              <option value="' + measures[m] + '"' + (measure === measures[m] ? ' selected' : '') + '>' + mLabel + '</option>');
    }
    h.push('            </select>');
    h.push('          </div>');

    h.push('          <div class="rmd-field">');
    h.push('            <label for="rmd_run_model">Statistical Model</label>');
    h.push('            <select id="rmd_run_model">');
    h.push('              <option value="random_dl"' + (runSettings.model === 'random_dl' ? ' selected' : '') + '>Random Effects: DerSimonian-Laird (DL)</option>');
    h.push('              <option value="random_reml"' + (runSettings.model === 'random_reml' ? ' selected' : '') + '>Random Effects: REML (Fisher Scoring)</option>');
    h.push('              <option value="fixed"' + (runSettings.model === 'fixed' ? ' selected' : '') + '>Fixed Effect: Inverse Variance (FE)</option>');
    h.push('            </select>');
    h.push('          </div>');

    h.push('          <div class="rmd-field">');
    h.push('            <label for="rmd_run_test">Hypothesis Test / CI Method</label>');
    h.push('            <select id="rmd_run_test">');
    h.push('              <option value="wald"' + (runSettings.test === 'wald' ? ' selected' : '') + '>Wald Test (Standard Normal Z)</option>');
    h.push('              <option value="knha"' + (runSettings.test === 'knha' ? ' selected' : '') + '>Hartung-Knapp-Sidik-Jonkman (t-dist, HKSJ)</option>');
    h.push('            </select>');
    h.push('          </div>');

    h.push('          <div class="rmd-field">');
    h.push('            <label for="rmd_run_level">Confidence Level</label>');
    h.push('            <select id="rmd_run_level">');
    h.push('              <option value="0.95" selected>95% Confidence Interval (alpha = 0.05)</option>');
    h.push('              <option value="0.90">90% Confidence Interval (alpha = 0.10)</option>');
    h.push('              <option value="0.99">99% Confidence Interval (alpha = 0.01)</option>');
    h.push('            </select>');
    h.push('          </div>');

    // Studies Eligibility Callout
    h.push('          <div class="rmd-eligibility-box">');
    h.push('            <div class="rmd-elig-stat"><strong>' + verifiedStudies.length + '</strong> verified studies included</div>');
    if (unverifiedCount > 0) {
      h.push('            <div class="rmd-elig-warn"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg> ' + unverifiedCount + ' unverified ' + (unverifiedCount === 1 ? 'study' : 'studies') + ' excluded per integrity rules.</div>');
    }
    h.push('          </div>');

    var canRun = verifiedStudies.length >= 2;
    h.push('          <button type="submit" class="rmd-btn rmd-btn-primary rmd-btn-block" data-rmd="calculate"' + (!canRun ? ' disabled' : '') + '>');
    h.push('            <span>Calculate Meta-Analysis</span>');
    h.push('          </button>');

    h.push('        </form>');
    h.push('      </div>'); // .rmd-card
    h.push('    </div>'); // .rmd-run-settings-panel

    // RESULTS & FOREST PLOT AREA
    h.push('    <div class="rmd-run-results-panel">');
    if (!activeResult) {
      h.push('      <div class="rmd-empty-state rmd-card">');
      h.push('        <div class="rmd-empty-icon"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg></div>');
      h.push('        <h3>Ready to Calculate</h3>');
      h.push('        <p>Select your model and tap "Calculate Meta-Analysis" to pool studies and generate the forest plot.</p>');
      h.push('      </div>');
    } else {
      h.push(renderRunResultsHtml(activeResult, displayMeasure, verifiedStudies));
    }
    h.push('    </div>'); // .rmd-run-results-panel

    h.push('  </div>'); // .rmd-run-layout
    h.push('</div>'); // .rmd-run-screen

    container.innerHTML = h.join("\n");
    if (typeof SMD.setStepBannerGateLock === "function") {
      if (!verifiedStudies.length) {
        SMD.setStepBannerGateLock("run", {
          blocked: true,
          text: "Extract verified outcome data before running meta-analysis",
          ctaLabel: "Fix: Go to Studies",
          targetTab: "studies"
        });
      } else {
        SMD.setStepBannerGateLock("run", { blocked: false });
      }
    }
    bindEvents(container, project, verifiedStudies);
    bindSensitivity(container, project, verifiedStudies, activeResult);
  }

  function renderRunResultsHtml(activeResult, measure, verifiedStudies) {
    var result = activeResult.result;
    var manifest = activeResult.manifest;
    var isRatio = !!RATIO_MEASURES[measure];

    // Exponentiate pooled effect & CI if ratio measure
    var pooledEst = isRatio ? Math.exp(result.pooled.effect) : result.pooled.effect;
    var pooledLower = isRatio ? Math.exp(result.pooled.ciLower) : result.pooled.ciLower;
    var pooledUpper = isRatio ? Math.exp(result.pooled.ciUpper) : result.pooled.ciUpper;

    var h = [];

    // Top KPI Summary Cards
    h.push('<div class="rmd-results-wrap">');
    h.push('  <div class="rmd-kpi-grid">');

    // KPI 1: Pooled Effect
    h.push('    <div class="rmd-kpi-card rmd-kpi-highlight">');
    h.push('      <span class="rmd-kpi-lbl">Pooled ' + esc(MEASURE_LABELS[measure] || measure) + ', ' + (manifest.model === 'fixed' ? 'fixed-effect model' : 'random-effects model') + '</span>');
    h.push('      <div class="rmd-kpi-val">' + fmtNum(pooledEst, 3) + '</div>');
    h.push('      <div class="rmd-kpi-sub">95% CI [' + fmtNum(pooledLower, 3) + ' to ' + fmtNum(pooledUpper, 3) + ']</div>');
    h.push('    </div>');

    // KPI 2: Heterogeneity
    var het = result.heterogeneity || {};
    h.push('    <div class="rmd-kpi-card">');
    h.push('      <span class="rmd-kpi-lbl">Heterogeneity (I² &amp; tau²)</span>');
    h.push('      <div class="rmd-kpi-val">I² = ' + fmtNum(het.i2, 1) + '%</div>');
    h.push('      <div class="rmd-kpi-sub">tau² = ' + fmtNum(het.tau2, 4) + ' (' + esc(het.tau2Estimator || 'DL') + ')</div>');
    h.push('    </div>');

    // KPI 3: Statistical Significance
    h.push('    <div class="rmd-kpi-card">');
    h.push('      <span class="rmd-kpi-lbl">Test of Homogeneity</span>');
    h.push('      <div class="rmd-kpi-val">Q = ' + fmtNum(het.q, 2) + '</div>');
    h.push('      <div class="rmd-kpi-sub">df = ' + het.df + ', p ' + esc(fmtP(het.p)) + '</div>');
    h.push('    </div>');

    // KPI 4: Prediction Interval (if k >= 3)
    if (result.predictionInterval) {
      var pi = result.predictionInterval;
      var piLo = isRatio ? Math.exp(pi.lower) : pi.lower;
      var piHi = isRatio ? Math.exp(pi.upper) : pi.upper;
      h.push('    <div class="rmd-kpi-card">');
      h.push('      <span class="rmd-kpi-lbl">Prediction Interval (95%)</span>');
      h.push('      <div class="rmd-kpi-val">[' + fmtNum(piLo, 2) + ', ' + fmtNum(piHi, 2) + ']</div>');
      h.push('      <div class="rmd-kpi-sub">Future study expected range</div>');
      h.push('    </div>');
    }

    h.push('  </div>'); // .rmd-kpi-grid

    h.push(whatMeansHtml(result, measure));

    // Method Notices / Warnings
    if (result.notices && result.notices.length > 0) {
      h.push('  <div class="rmd-notices-box">');
      for (var n = 0; n < result.notices.length; n++) {
        h.push('    <div class="rmd-notice-item">');
        h.push('      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="12" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="8"></line></svg>');
        h.push('      <span>' + esc(result.notices[n]) + '</span>');
        h.push('    </div>');
      }
      h.push('  </div>');
    }

    // Forest Plot Card (Inline SVG)
    h.push('  <div class="rmd-card rmd-forest-card">');
    h.push('    <div class="rmd-forest-card-header">');
    h.push('      <h3 class="rmd-card-heading">Forest Plot</h3>');
    h.push('      <div class="rmd-forest-legend">');
    h.push('        <span class="rmd-legend-item"><span class="rmd-leg-box"></span> Study estimate (size ~ weight)</span>');
    h.push('        <span class="rmd-legend-item"><span class="rmd-leg-diamond"></span> Pooled summary</span>');
    h.push('      </div>');
    h.push('    </div>');

    // Inline SVG Forest Plot
    h.push('    <div class="rmd-svg-scroll-container">');
    h.push(generateForestPlotSvg(result, manifest, verifiedStudies));
    h.push('    </div>');
    h.push('    <p class="rmd-run-scroll-hint">Swipe sideways to view the full forest plot.</p>');

    // One-time plain caption, shown the first time a forest plot appears.
    var explainCap = G.SMD_RESEARCH_EXPLAIN;
    var capSeen = false;
    try { capSeen = localStorage.getItem("smd_rmd_forest_caption") === "1"; } catch (e) {}
    if (explainCap && !capSeen) {
      h.push('    <p class="rmd-what-mean rmd-forest-caption">' + esc(explainCap.forestCaption()) + '</p>');
      try { localStorage.setItem("smd_rmd_forest_caption", "1"); } catch (e) {}
    }

    h.push('  </div>'); // .rmd-forest-card

    // Export Downloads Card (placed below the Forest Plot)
    h.push('  <div class="rmd-card rmd-run-export-bar">');
    h.push('    <p class="rmd-run-export-title">Export results &amp; plot</p>');
    h.push('    <div class="rmd-run-export-actions">');
    h.push(figureExportControlsHtml(FOREST_EXPORT_ATTRS, "rmd-btn-primary"));
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="export-csv">');
    h.push('        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>');
    h.push('        <span>Download CSV</span>');
    h.push('      </button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="export-manifest">');
    h.push('        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>');
    h.push('        <span>Download details (JSON)</span>');
    h.push('      </button>');
    h.push('    </div>');
    h.push(figureCustomiseHtml());
    h.push('  </div>');

    h.push(sensitivityCardHtml(activeResult, verifiedStudies));

    h.push('</div>'); // .rmd-results-wrap

    return h.join("\n");
  }

  /* ==================== FOREST PLOT (shared builder) ==================== */
  /* renderRunResultsHtml and the PNG export both go through this helper, so the
   * screen, the DOCX and the exported image use one geometry implementation. */
  function plotStudiesFor(studies, result, measure, level) {
    var engine = G.SMD_RESEARCH_ENGINE;
    var weights = result.weights || [];
    var out = [], i, s, eff, incIdx = 0, fullMatch = (weights.length === studies.length);
    for (i = 0; i < studies.length; i++) {
      s = studies[i];
      eff = null;
      try {
        if (s.inputs && s.inputs.events1 !== undefined) {
          eff = engine.effectFromRaw(s.inputs, measure, level || 0.95);
        } else if (s.inputs && s.inputs.effect !== undefined) {
          eff = engine.effectFromCI(s.inputs, measure);
        } else if (s.inputs && s.inputs.yi !== undefined) {
          eff = engine.effectFromGeneric(s.inputs, measure, level || 0.95);
        }
      } catch (e) {
        eff = null;
      }
      var isExcl = !!(eff && eff.excluded);
      var wVal = isExcl ? 0 : (fullMatch ? weights[i] : weights[incIdx++]);
      out.push({
        id: s.id,
        label: s.label || ("Study " + (i + 1)),
        inputs: s.inputs,
        calc: eff,
        weight: wVal != null ? wVal : 0
      });
    }
    return out;
  }

  function generateForestPlotSvg(result, manifest, studies) {
    var plots = G.SMD_RESEARCH_PLOTS;
    if (!plots && typeof require === "function") {
      try { plots = require("./research-plots.js"); } catch (e) { plots = null; }
    }
    var measure = manifest.measure;
    var rows = plotStudiesFor(studies, result, measure, manifest.level);
    var dark = false;
    try { dark = document.body.classList.contains("v3-dark") || document.body.classList.contains("dark"); } catch (e) {}
    if (plots && typeof plots.forestSvg === "function") {
      return plots.forestSvg({
        pooled: result.pooled,
        predictionInterval: result.predictionInterval,
        heterogeneity: result.heterogeneity,
        weights: result.weights,
        manifest: manifest,
        subgroups: result.subgroups || manifest.subgroups,
        studies: rows
      }, mergeFigCustomOpts({ theme: dark ? "dark" : "light", width: 1040 }, 640));
    }
    throw new Error("The forest plot module is not loaded.");
  }

  /* ==================== CSV & MANIFEST EXPORT ==================== */
  function exportCsv(activeResult, project, studies) {
    var result = activeResult.result;
    var manifest = activeResult.manifest;
    var measure = manifest.measure;
    var isRatio = !!RATIO_MEASURES[measure];
    var engine = G.SMD_RESEARCH_ENGINE;

    var csvRows = [];
    csvRows.push(["Study", "Measure", "Events1", "N1", "Events2", "N2", "Effect", "CI_Lower", "CI_Upper", "Weight_Percent", "Citation", "Page"].join(","));

    var incCsvIdx = 0, fullCsvMatch = !!(result.weights && result.weights.length === studies.length);
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      var eff = null;
      try {
        if (s.inputs && s.inputs.events1 !== undefined) {
          eff = engine.effectFromRaw(s.inputs, measure, manifest.level || 0.95);
        } else if (s.inputs && s.inputs.effect !== undefined) {
          eff = engine.effectFromCI(s.inputs, measure);
        } else if (s.inputs && s.inputs.yi !== undefined) {
          eff = engine.effectFromGeneric(s.inputs, measure, manifest.level || 0.95);
        }
      } catch (e) {
        eff = null;
      }

      var rawW = (eff && eff.excluded) ? 0 : (result.weights ? (fullCsvMatch ? result.weights[i] : result.weights[incCsvIdx++]) : null);
      var weight = rawW != null ? Number(rawW).toFixed(2) : "0.00";
      var effPtVal = eff && !eff.excluded
        ? ((eff.effect != null && isFinite(eff.effect)) ? eff.effect : (isRatio ? Math.exp(eff.yi) : eff.yi))
        : null;
      var effPt = effPtVal != null ? effPtVal.toFixed(4) : "";
      var effLo = eff && !eff.excluded && eff.ciLower != null ? Number(eff.ciLower).toFixed(4) : "";
      var effHi = eff && !eff.excluded && eff.ciUpper != null ? Number(eff.ciUpper).toFixed(4) : "";
      var ev1 = (s.inputs && s.inputs.events1 != null) ? s.inputs.events1 : "";
      var n1 = (s.inputs && s.inputs.n1 != null) ? s.inputs.n1 : "";
      var ev2 = (s.inputs && s.inputs.events2 != null) ? s.inputs.events2 : "";
      var n2 = (s.inputs && s.inputs.n2 != null) ? s.inputs.n2 : "";
      var cit = (s.locator && s.locator.citation) ? s.locator.citation.replace(/"/g, '""') : "";
      var pg = (s.locator && s.locator.page) ? String(s.locator.page).replace(/"/g, '""') : "";

      csvRows.push([
        '"' + (s.label || "").replace(/"/g, '""') + '"',
        '"' + measure + '"',
        ev1, n1, ev2, n2,
        effPt, effLo, effHi,
        weight,
        '"' + cit + '"',
        '"' + pg + '"'
      ].join(","));
    }

    // Pooled Summary Row
    var pooledPt = isRatio ? Math.exp(result.pooled.effect).toFixed(4) : result.pooled.effect.toFixed(4);
    var pooledLo = isRatio ? Math.exp(result.pooled.ciLower).toFixed(4) : result.pooled.ciLower.toFixed(4);
    var pooledHi = isRatio ? Math.exp(result.pooled.ciUpper).toFixed(4) : result.pooled.ciUpper.toFixed(4);
    var hetNote = "Heterogeneity: Q=" + result.heterogeneity.q.toFixed(2) + " (df=" + result.heterogeneity.df + " p=" + result.heterogeneity.p.toFixed(4) + ") I2=" + result.heterogeneity.i2.toFixed(1) + "% tau2=" + result.heterogeneity.tau2.toFixed(4);

    csvRows.push([
      '"Summary (' + manifest.model + ')"',
      '"' + measure + '"',
      "", "", "", "",
      pooledPt, pooledLo, pooledHi,
      "100.00",
      '"' + hetNote.replace(/"/g, '""') + '"',
      '""'
    ].join(","));

    return deliverExport(csvRows.join("\n"), "text/csv",
      SMD.p2.fileSlug(project && project.title, "meta-analysis") + "-results.csv");
  }

  function deliverExport(text, mime, filename) {
    var container = document.querySelector(".rmd-run-screen") || document.getElementById("rmdScreenBody");
    return SMD.p2.downloadText(filename, text, mime).then(function (res) {
      if (res && res.cancelled) return res;
      SMD.p2.flashNotice(container, "Your file is ready to save or share.", "info");
      return res;
    }, function (err) {
      SMD.p2.flashNotice(container, SMD.p2.friendlyError(err).message, "error");
    });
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

  function serializeDomSvg(selector) {
    var container = document.querySelector(".rmd-run-screen") || document.getElementById("rmdScreenBody");
    var svgEl = container ? container.querySelector(selector) : null;
    if (svgEl && G.XMLSerializer) {
      return new G.XMLSerializer().serializeToString(svgEl);
    }
    return "";
  }

  function currentForestSvg(activeResult, verifiedStudies) {
    var domSvg = serializeDomSvg("svg.rmd-forest-svg");
    if (domSvg) return domSvg;
    if (!activeResult || !activeResult.result || !activeResult.manifest) return "";
    return generateForestPlotSvg(activeResult.result, activeResult.manifest, verifiedStudies || []);
  }

  function currentBaujatSvg(project, verifiedStudies, activeResult) {
    var domSvg = serializeDomSvg("svg.rmd-baujat-svg");
    if (domSvg) return domSvg;
    var plots = G.SMD_RESEARCH_PLOTS;
    if (!plots || typeof plots.baujatSvg !== "function" || !activeResult) return "";
    var ap = activeAnalysisProject(project, verifiedStudies || []);
    var res = analyzeSensitivity(ap, "baujat", activeResult);
    return plots.baujatSvg(res.data.points, mergeFigCustomOpts({
      theme: sensThemeName(),
      labelMap: sensLabelMap(ap.studies),
      pointLabels: true,
      title: "Baujat plot",
      subtitle: "Heterogeneity contribution (Q) against influence on the pooled " + outcomeLabel(ap.measure)
    }, 360));
  }

  function deliverFigure(container, bytes, filename, mime, title) {
    return SMD.p2.downloadBytes(filename, bytes, mime, title).then(function (res) {
      if (res && res.cancelled) return res;
      SMD.p2.flashNotice(container, "Your file is ready to save or share.", "info");
      return res;
    }, function (err) {
      SMD.p2.flashNotice(container, SMD.p2.friendlyError(err).message, "error");
    });
  }

  /* Shared journal-ready figure exporter for Run screen SVGs.
   * Formats: png, svg, tiff, pdf. Physical resolution is written into
   * PNG pHYs and TIFF/PDF headers. */
  function exportSvgFigure(svgHtml, title, fileBase, opts) {
    opts = opts || {};
    var format = String(opts.format || "png").toLowerCase();
    var dpi = Number(opts.dpi) === 600 ? 600 : 300;
    var widthIn = Number(opts.widthIn) > 0 ? Number(opts.widthIn) : 7;
    var container = document.querySelector(".rmd-run-screen") || document.getElementById("rmdScreenBody");
    var FE = figureExportModule();
    if (!FE) {
      SMD.p2.flashNotice(container, "The figure export module is not loaded.", "error");
      return Promise.resolve();
    }
    if (!svgHtml) {
      SMD.p2.flashNotice(container, "Run the analysis before exporting the figure.", "error");
      return Promise.resolve();
    }
    var dims = FE.svgDimensions(svgHtml);
    var ratio = dims.height / Math.max(1, dims.width);

    if (format === "svg") {
      var svgOut = FE.prepareSvg(svgHtml, Math.round(widthIn * 96), Math.round(widthIn * 96 * ratio));
      return deliverFigure(container, stringBytes(svgOut), fileBase + ".svg", "image/svg+xml", title);
    }

    var pxW = Math.max(1, Math.round(widthIn * dpi));
    var pxH = Math.max(1, Math.round(pxW * ratio));
    return rasterizeSvgToCanvas(svgHtml, pxW, pxH).then(function (canvas) {
      if (format === "png") {
        return canvasToBytes(canvas, "image/png").then(function (bytes) {
          return deliverFigure(container, FE.withPngDpi(bytes, dpi),
            fileBase + "-" + dpi + "dpi.png", "image/png", title);
        });
      }
      var rgba = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      var rgb = FE.rgbaToRgb(rgba, canvas.width, canvas.height);
      if (format === "tiff") {
        var tiff = FE.tiffFromRgb(rgb, canvas.width, canvas.height, dpi);
        return deliverFigure(container, tiff,
          fileBase + "-" + dpi + "dpi.tiff", "image/tiff", title);
      }
      if (format === "pdf") {
        return deflateBytes(rgb).then(function (compressed) {
          if (compressed) {
            return deliverFigure(container, FE.pdfFromRgbFlate(compressed, canvas.width, canvas.height, dpi),
              fileBase + "-" + dpi + "dpi.pdf", "application/pdf", title);
          }
          /* Older browsers without CompressionStream: lossy fallback. */
          return canvasToBytes(canvas, "image/jpeg", 0.95).then(function (jpeg) {
            return deliverFigure(container, FE.pdfFromJpeg(jpeg, canvas.width, canvas.height, dpi),
              fileBase + "-" + dpi + "dpi.pdf", "application/pdf", title);
          });
        });
      }
      throw new Error("Unknown figure format: " + format);
    }).then(null, function (err) {
      SMD.p2.flashNotice(container, SMD.p2.friendlyError(err).message, "error");
    });
  }

  function exportFigure(activeResult, project, verifiedStudies, opts) {
    var slug = SMD.p2.fileSlug(project && project.title, "meta-analysis");
    return exportSvgFigure(currentForestSvg(activeResult, verifiedStudies), "Forest Plot", slug + "-forest-plot", opts);
  }

  function exportBaujatFigure(project, verifiedStudies, activeResult, opts) {
    var slug = SMD.p2.fileSlug(project && project.title, "meta-analysis");
    var svgHtml = "";
    try { svgHtml = currentBaujatSvg(project, verifiedStudies, activeResult); } catch (e) { svgHtml = ""; }
    return exportSvgFigure(svgHtml, "Baujat Plot", slug + "-baujat-plot", opts);
  }

  function exportForestPng(activeResult, project, verifiedStudies) {
    return exportFigure(activeResult, project, verifiedStudies, { format: "png", dpi: 300, widthIn: 7 });
  }

  function exportManifest(activeResult, project) {
    var manifestExport = {
      engine: "research-engine",
      engineVersion: "rmd1",
      measure: activeResult.manifest.measure,
      model: activeResult.manifest.model,
      test: activeResult.manifest.test,
      level: activeResult.manifest.level,
      studyVersions: activeResult.run ? activeResult.run.studyVersions : [],
      inputs: activeResult.manifest.inputs,
      result: activeResult.result,
      createdAt: activeResult.manifest.createdAt || new Date().toISOString()
    };

    var jsonStr = JSON.stringify(manifestExport, null, 2);
    return deliverExport(jsonStr, "application/json",
      SMD.p2.fileSlug(project && project.title, "meta-analysis") + "-analysis-details.json");
  }

  function bindEvents(container, project, verifiedStudies) {
    var store = SMD.store;
    var engine = G.SMD_RESEARCH_ENGINE;
    if (!store || !engine) return;

    // Navigation back to studies
    var toStudies = container.querySelectorAll('[data-rmd="to-studies"]');
    for (var a = 0; a < toStudies.length; a++) {
      toStudies[a].onclick = function () {
        if (SMD.navigate) SMD.navigate("studies", { projectId: project.id });
      };
    }

    // Export buttons (located below the Forest Plot)
    bindFigureExportControls(container, FOREST_EXPORT_ATTRS, function (opts) {
      var activeRes = store.getActiveRunResult();
      if (!activeRes) return;
      exportFigure(activeRes, project, verifiedStudies, opts);
    });

    var expCsvBtn = container.querySelector('[data-rmd="export-csv"]');
    if (expCsvBtn) {
      expCsvBtn.onclick = function () {
        var activeRes = store.getActiveRunResult();
        if (activeRes) exportCsv(activeRes, project, verifiedStudies);
      };
    }

    var expManBtn = container.querySelector('[data-rmd="export-manifest"]');
    if (expManBtn) {
      expManBtn.onclick = function () {
        var activeRes = store.getActiveRunResult();
        if (activeRes) exportManifest(activeRes, project);
      };
    }

    function refreshRunFigures() {
      var activeRes = store.getActiveRunResult();
      if (!activeRes || !activeRes.result || !activeRes.manifest) return;
      var forestWrap = container.querySelector(".rmd-forest-card .rmd-svg-scroll-container");
      if (forestWrap) {
        forestWrap.innerHTML = generateForestPlotSvg(activeRes.result, activeRes.manifest, verifiedStudies);
      }
      if (activeSensKind) {
        var sensOut = container.querySelector("#rmdSensitivityOut");
        if (sensOut) {
          renderSensitivityKind(activeSensKind, sensOut, activeAnalysisProject(project, verifiedStudies), project, verifiedStudies, activeRes);
        }
      }
    }

    function bindFigOpt(sel, key, eventName, trimVal) {
      var el = container.querySelector(sel);
      if (!el) return;
      el["on" + eventName] = function () {
        figCustom[key] = trimVal ? String(el.value || "").trim() : el.value;
        refreshRunFigures();
      };
    }
    bindFigOpt('[data-rmd="fig-opt-title"]', "title", "input", true);
    bindFigOpt('[data-rmd="fig-opt-xlabel"]', "xLabel", "input", true);
    bindFigOpt('[data-rmd="fig-opt-ylabel"]', "yLabel", "input", true);
    bindFigOpt('[data-rmd="fig-opt-palette"]', "palette", "change", false);
    bindFigOpt('[data-rmd="fig-opt-fontsize"]', "fontSize", "change", false);
    bindFigOpt('[data-rmd="fig-opt-decimals"]', "decimals", "change", false);
    bindFigOpt('[data-rmd="fig-opt-width"]', "width", "input", true);
    bindFigOpt('[data-rmd="fig-opt-height"]', "height", "input", true);

    var resetFigBtn = container.querySelector('[data-rmd="fig-opt-reset"]');
    if (resetFigBtn) {
      resetFigBtn.onclick = function () {
        figCustom = defaultFigCustom();
        var map = {
          "fig-opt-title": "", "fig-opt-xlabel": "", "fig-opt-ylabel": "",
          "fig-opt-palette": "default", "fig-opt-fontsize": "12", "fig-opt-decimals": "2",
          "fig-opt-width": "", "fig-opt-height": ""
        };
        for (var attr in map) {
          var inp = container.querySelector('[data-rmd="' + attr + '"]');
          if (inp) inp.value = map[attr];
        }
        refreshRunFigures();
      };
    }

    // Plain choosers drive the advanced selects; the selects stay editable.
    var measSel0 = container.querySelector("#rmd_run_measure");
    var modSel0 = container.querySelector("#rmd_run_model");
    var reportWhy = container.querySelector("#rmdPlainReportWhy");
    var modelWhy = container.querySelector("#rmdPlainModelWhy");
    var explain = G.SMD_RESEARCH_EXPLAIN;

    function showCalcWarning(compat) {
      var errBox = container.querySelector(".rmd-run-results-panel");
      if (!errBox || !compat) return;
      var sug = compat.suggested;
      var sugLabel = sug ? (MEASURE_LABELS[sug] || sug) : "";
      var html = '<div class="rmd-card"><div class="rmd-banner rmd-banner-warn" role="alert">';
      html += '<strong>Incompatible effect measure</strong>';
      html += '<span>' + esc(compat.message) + '</span>';
      if (sug) {
        html += '<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-switch-measure="' + esc(sug) + '">Switch to ' + esc(sugLabel) + '</button>';
      }
      html += '</div></div>';
      errBox.innerHTML = html;
      var swBtn = errBox.querySelector('[data-rmd-switch-measure]');
      if (swBtn) {
        swBtn.onclick = function () {
          var targetM = this.getAttribute("data-rmd-switch-measure");
          if (measSel0) measSel0.value = targetM;
          runSettings.measure = targetM;
          doCalculate();
        };
      }
    }

    if (measSel0) {
      measSel0.onchange = function () {
        runSettings.measure = measSel0.value;
        var compat = checkMeasureCompatibility(measSel0.value, verifiedStudies);
        if (!compat.ok) showCalcWarning(compat);
      };
    }

    function markPressed(attr, key) {
      var btns = container.querySelectorAll("[" + attr + "]");
      for (var i = 0; i < btns.length; i++) {
        btns[i].setAttribute("aria-pressed", btns[i].getAttribute(attr) === key ? "true" : "false");
      }
    }

    var reportBtns = container.querySelectorAll("[data-rmd-plain-report]");
    for (var rb = 0; rb < reportBtns.length; rb++) {
      reportBtns[rb].onclick = function () {
        var key = this.getAttribute("data-rmd-plain-report");
        if (measSel0) {
          if (key === "counts") measSel0.value = "RR";
          else if (key === "average") measSel0.value = "MD";
          else if (!RATIO_MEASURES[measSel0.value]) measSel0.value = "RR";
          runSettings.measure = measSel0.value;
        }
        markPressed("data-rmd-plain-report", key);
        if (reportWhy) reportWhy.textContent = REPORT_WHY[key] || "";
        if (measSel0) {
          var compat = checkMeasureCompatibility(measSel0.value, verifiedStudies);
          if (!compat.ok) showCalcWarning(compat);
        }
      };
    }

    var modelBtns = container.querySelectorAll("[data-rmd-plain-model]");
    for (var mb = 0; mb < modelBtns.length; mb++) {
      modelBtns[mb].onclick = function () {
        var fixed = this.getAttribute("data-rmd-plain-model") === "same";
        if (modSel0) modSel0.value = fixed ? "fixed" : "random_dl";
        runSettings.model = fixed ? "fixed" : "random_dl";
        markPressed("data-rmd-plain-model", fixed ? "same" : "different");
        if (modelWhy && explain) modelWhy.textContent = explain.model(fixed ? "fixed" : "random");
      };
    }
    if (modSel0) {
      modSel0.onchange = function () {
        var fixed = modSel0.value === "fixed";
        markPressed("data-rmd-plain-model", fixed ? "same" : "different");
        if (modelWhy && explain) modelWhy.textContent = explain.model(fixed ? "fixed" : "random");
      };
    }

    // Run Form submission
    var form = container.querySelector("#rmdRunConfigForm");
    var calcBtn = container.querySelector('[data-rmd="calculate"]');

    function doCalculate(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();

      var measSel = form ? form.querySelector("#rmd_run_measure") : null;
      var modSel = form ? form.querySelector("#rmd_run_model") : null;
      var testSel = form ? form.querySelector("#rmd_run_test") : null;
      var lvlSel = form ? form.querySelector("#rmd_run_level") : null;

      var measure = measSel ? measSel.value : "RR";
      var model = modSel ? modSel.value : "random_dl";
      var test = testSel ? testSel.value : "wald";
      var level = lvlSel ? parseFloat(lvlSel.value) : 0.95;

      runSettings.measure = measure;
      runSettings.model = model;
      runSettings.test = test;
      runSettings.level = level;

      var preCompat = checkMeasureCompatibility(measure, verifiedStudies);
      if (!preCompat.ok) {
        showCalcWarning(preCompat);
        return false;
      }

      // Build project spec for engine.run() per engine-api.md contract
      var engineStudies = [];
      for (var i = 0; i < verifiedStudies.length; i++) {
        var s = verifiedStudies[i];
        var item = {
          id: s.id,
          verified: true // engine throws if verified is false
        };
        if (s.inputs) {
          for (var key in s.inputs) {
            item[key] = s.inputs[key];
          }
        }
        engineStudies.push(item);
      }

      var spec = {
        measure: measure,
        model: model,
        test: test,
        level: level,
        createdAt: new Date().toISOString(),
        studies: engineStudies
      };

      try {
        activeSensKind = "";
        var res = engine.run(spec);
        store.saveRunResult(res, res.manifest, function (err) {
          if (!err) return;
          var msg = String(err.message || (err.error && err.error.message) || "Could not save this analysis to your project.")
            .replace(/[\u2014\u2013]/g, "-");
          if (SMD.p2 && SMD.p2.flashNotice) SMD.p2.flashNotice(container, msg, "error");
        });
        renderRunScreen(container);
      } catch (err) {
        showCalcWarning(friendlyCalcError(err, measure, verifiedStudies));
      }

      return false;
    }

    if (form) form.onsubmit = doCalculate;
    if (calcBtn) calcBtn.onclick = doCalculate;
  }

  SMD.screens.run = {
    render: renderRunScreen,
    exportCsv: exportCsv,
    exportManifest: exportManifest,
    exportForestPng: exportForestPng,
    exportFigure: exportFigure,
    exportBaujatFigure: exportBaujatFigure,
    currentForestSvg: currentForestSvg,
    currentBaujatSvg: currentBaujatSvg,
    generateForestPlotSvg: generateForestPlotSvg,
    analyzeSensitivity: analyzeSensitivity,
    renderLooBlock: renderLooBlock,
    renderBaujatBlock: renderBaujatBlock,
    renderGalbraithBlock: renderGalbraithBlock,
    sensitivityCardHtml: sensitivityCardHtml,
    activeAnalysisProject: activeAnalysisProject
  };

})(typeof window !== "undefined" ? window : globalThis);
