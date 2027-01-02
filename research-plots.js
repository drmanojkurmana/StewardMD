/* StewardMD - ResearchMD Plots (window.SMD_RESEARCH_PLOTS / CommonJS).
 * Pure: no DOM, no Date, no Math.random, no I/O. ES5 only (var/function).
 * Package 4.4: publication-quality forest plots, funnel plots, Cochrane-style
 * risk-of-bias traffic-light and summary plots, and study characteristics tables.
 *
 * Note: svgToPngDataUrl is not needed; export is the SVG string at 300-dpi-equivalent viewBox sizing.
 */
(function (G) {
  "use strict";

  var RATIO_MEASURES = { OR: 1, RR: 1, HR: 1 };

  /* XML escaping helper. All user-supplied and dynamic text in SVGs must pass through this. */
  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* Numeric formatting helper. Returns "--" when not finite (no em-dashes). */
  function fmtNum(n, digits) {
    if (n == null || !isFinite(n)) return "--";
    if (digits === undefined || digits === null) digits = 2;
    return Number(n).toFixed(digits);
  }

  function clippedNum(v, lo, hi) {
    return Math.max(lo, Math.min(hi, Number(v)));
  }

  function numOpt(v, fallback) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : fallback;
  }

  /* Journal-safe palettes. "default" is the StewardMD ink/teal pair;
   * "greyscale" survives black-and-white print; "colourblind" uses
   * Okabe-Ito blue/orange/green. Callers may override any entry with opts.colors. */
  var PALETTES = {
    default: {
      light: { bg: "#ffffff", text: "#12202a", muted: "#64748b", line: "#e2e8f0", nullLine: "#94a3b8", poolLine: "#111c44", axis: "#475569", ci: "#12202a", box: "#111c44", diamondFill: "#111c44", diamondStroke: "#0a1230", piBar: "#b45309" },
      dark: { bg: "#0f172a", text: "#f1f5f9", muted: "#94a3b8", line: "#334155", nullLine: "#64748b", poolLine: "#2dd4bf", axis: "#64748b", ci: "#f1f5f9", box: "#14b8a6", diamondFill: "#14b8a6", diamondStroke: "#2dd4bf", piBar: "#fbbf24" }
    },
    greyscale: {
      light: { bg: "#ffffff", text: "#111111", muted: "#555555", line: "#d4d4d4", nullLine: "#777777", poolLine: "#000000", axis: "#333333", ci: "#111111", box: "#000000", diamondFill: "#000000", diamondStroke: "#000000", piBar: "#555555" },
      dark: { bg: "#111111", text: "#f5f5f5", muted: "#bdbdbd", line: "#3a3a3a", nullLine: "#888888", poolLine: "#ffffff", axis: "#bbbbbb", ci: "#f5f5f5", box: "#ffffff", diamondFill: "#ffffff", diamondStroke: "#ffffff", piBar: "#cccccc" }
    },
    colourblind: {
      light: { bg: "#ffffff", text: "#12202a", muted: "#5a5a5a", line: "#e2e8f0", nullLine: "#666666", poolLine: "#000000", axis: "#444444", ci: "#111111", box: "#0072B2", diamondFill: "#009E73", diamondStroke: "#006644", piBar: "#E69F00" },
      dark: { bg: "#0f172a", text: "#f1f5f9", muted: "#a8b3c2", line: "#334155", nullLine: "#94a3b8", poolLine: "#56B4E9", axis: "#94a3b8", ci: "#f1f5f9", box: "#56B4E9", diamondFill: "#009E73", diamondStroke: "#34d399", piBar: "#E69F00" }
    }
  };

  function paletteName(name) {
    var n = String(name || "default").toLowerCase();
    if (n === "colorblind" || n === "color-blind" || n === "colour-blind safe" || n === "colourblind-safe") return "colourblind";
    if (n === "grey" || n === "grayscale" || n === "greyscale") return "greyscale";
    return PALETTES[n] ? n : "default";
  }

  function resolveColors(opts, isDark, extra) {
    var base = PALETTES[paletteName(opts.palette)][isDark ? "dark" : "light"];
    var out = {}, k;
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    out.bg = opts.transparentBg ? "none" : out.bg;
    if (extra) for (k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) {
      out[k] = (k === "bg" && opts.transparentBg) ? "none" : extra[k];
    }
    if (opts.colors) for (k in opts.colors) if (Object.prototype.hasOwnProperty.call(opts.colors, k)) {
      out[k] = (k === "bg" && opts.transparentBg) ? "none" : opts.colors[k];
    }
    return out;
  }

  /* Normalise either the engine subgroup() object or a plain array of
   * {group, k, ids, result}. Returns null when there are no subgroups. */
  function groupList(run, opts) {
    var raw = opts.subgroups || run.subgroups;
    if (!raw) return null;
    var groups = raw.groups || (Object.prototype.toString.call(raw) === "[object Array]" ? raw : null);
    if (!groups || !groups.length) return null;
    var out = [], i, g, ids, j;
    for (i = 0; i < groups.length; i++) {
      g = groups[i] || {};
      ids = g.ids;
      if (!ids && g.result && g.result.manifest && g.result.manifest.inputs) {
        ids = [];
        for (j = 0; j < g.result.manifest.inputs.length; j++) ids.push(g.result.manifest.inputs[j].id);
      }
      out.push({ group: g.group != null ? String(g.group) : "Group " + (i + 1), k: g.k, ids: ids || [], result: g.result || g });
    }
    return out;
  }

  /* =========================================================================
   * 1. FOREST PLOT: forestSvg(run, opts)
   * ========================================================================= */

  function forestSvg(run, opts) {
    run = run || {};
    opts = opts || {};

    var manifest = run.manifest || {};
    var measure = opts.measure || manifest.measure || run.measure || "RR";
    var isRatio = !!RATIO_MEASURES[measure];
    var confLevel = opts.level || manifest.level || run.level || 0.95;
    var zCrit = confLevel === 0.9 ? 1.644853 : (confLevel === 0.99 ? 2.575829 : 1.959964);

    var themeName = opts.theme === "dark" ? "dark" : "light";
    var isDark = themeName === "dark";

    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;
    var groups = groupList(run, opts);
    var groupSource = opts.subgroups || run.subgroups;
    var betweenTest = (groupSource && groupSource.between) || (run.subgroups && run.subgroups.between) || null;

    var rawStudies = opts.studies || run.studies || manifest.studies || manifest.inputs || [];
    var weights = run.weights || [];

    var rows = [];
    var i, s, effPt, effLo, effHi, weightVal, dataStr, labelStr;

    for (i = 0; i < rawStudies.length; i++) {
      s = rawStudies[i];
      effPt = null;
      effLo = null;
      effHi = null;
      dataStr = "";
      labelStr = s.label || s.study || s.name || s.id || ("Study " + (i + 1));

      // Extract data string if present
      if (s.dataStr) {
        dataStr = s.dataStr;
      } else if (s.data) {
        dataStr = s.data;
      } else if (s.events1 !== undefined && s.n1 !== undefined && s.events2 !== undefined && s.n2 !== undefined) {
        dataStr = s.events1 + "/" + s.n1 + " vs " + s.events2 + "/" + s.n2;
      } else if (s.inputs && s.inputs.events1 !== undefined && s.inputs.n1 !== undefined) {
        dataStr = s.inputs.events1 + "/" + s.inputs.n1 + " vs " + s.inputs.events2 + "/" + s.inputs.n2;
      } else if (s.values && s.values.events1 !== undefined && s.values.n1 !== undefined) {
        dataStr = s.values.events1 + "/" + s.values.n1 + " vs " + s.values.events2 + "/" + s.values.n2;
      } else if (s.mean1 !== undefined && s.mean2 !== undefined) {
        dataStr = s.mean1 + " vs " + s.mean2;
      } else if (s.inputs && s.inputs.mean1 !== undefined && s.inputs.mean2 !== undefined) {
        dataStr = s.inputs.mean1 + " vs " + s.inputs.mean2;
      } else if (s.values && s.values.mean1 !== undefined && s.values.mean2 !== undefined) {
        dataStr = s.values.mean1 + " vs " + s.values.mean2;
      }

      // Extract effect estimates
      if (s.calc && !s.calc.excluded) {
        if (s.calc.effect !== undefined && s.calc.ciLower !== undefined && s.calc.ciUpper !== undefined) {
          effPt = s.calc.effect;
          effLo = s.calc.ciLower;
          effHi = s.calc.ciUpper;
        } else if (s.calc.yi !== undefined) {
          var calcSe = s.calc.se !== undefined ? s.calc.se : (s.calc.vi ? Math.sqrt(s.calc.vi) : 0);
          if (isRatio) {
            effPt = Math.exp(s.calc.yi);
            effLo = Math.exp(s.calc.yi - zCrit * calcSe);
            effHi = Math.exp(s.calc.yi + zCrit * calcSe);
          } else {
            effPt = s.calc.yi;
            effLo = s.calc.yi - zCrit * calcSe;
            effHi = s.calc.yi + zCrit * calcSe;
          }
        }
      } else if (s.effect !== undefined && s.ciLower !== undefined && s.ciUpper !== undefined) {
        effPt = Number(s.effect);
        effLo = Number(s.ciLower);
        effHi = Number(s.ciUpper);
      } else if (s.inputs && s.inputs.effect !== undefined && s.inputs.ciLower !== undefined && s.inputs.ciUpper !== undefined) {
        effPt = Number(s.inputs.effect);
        effLo = Number(s.inputs.ciLower);
        effHi = Number(s.inputs.ciUpper);
      } else if (s.values && s.values.effect !== undefined && s.values.ciLower !== undefined && s.values.ciUpper !== undefined) {
        effPt = Number(s.values.effect);
        effLo = Number(s.values.ciLower);
        effHi = Number(s.values.ciUpper);
      } else if (s.yi !== undefined) {
        var sSe = s.se !== undefined ? Number(s.se) : (s.vi !== undefined ? Math.sqrt(Number(s.vi)) : (s.sei !== undefined ? Number(s.sei) : 0));
        var sYi = Number(s.yi);
        if (isRatio) {
          effPt = Math.exp(sYi);
          effLo = Math.exp(sYi - zCrit * sSe);
          effHi = Math.exp(sYi + zCrit * sSe);
        } else {
          effPt = sYi;
          effLo = sYi - zCrit * sSe;
          effHi = sYi + zCrit * sSe;
        }
      } else if (s.inputs && s.inputs.yi !== undefined) {
        var inSe = s.inputs.se !== undefined ? Number(s.inputs.se) : (s.inputs.vi !== undefined ? Math.sqrt(Number(s.inputs.vi)) : (s.inputs.sei !== undefined ? Number(s.inputs.sei) : 0));
        var inYi = Number(s.inputs.yi);
        if (isRatio) {
          effPt = Math.exp(inYi);
          effLo = Math.exp(inYi - zCrit * inSe);
          effHi = Math.exp(inYi + zCrit * inSe);
        } else {
          effPt = inYi;
          effLo = inYi - zCrit * inSe;
          effHi = inYi + zCrit * inSe;
        }
      }

      if (effPt == null && !s.excluded) {
        var engRef = G.SMD_RESEARCH_ENGINE;
        if (!engRef && typeof require === "function") {
          try { engRef = require("./research-engine.js"); } catch (eEng) { engRef = null; }
        }
        var rawSrc = (s.inputs && typeof s.inputs === "object") ? s.inputs
          : ((s.values && typeof s.values === "object") ? s.values : s);
        if (engRef && rawSrc && !s.excluded) {
          var fbCalc = null;
          try {
            if ((rawSrc.events1 !== undefined && rawSrc.n1 !== undefined && rawSrc.events2 !== undefined && rawSrc.n2 !== undefined) ||
                (rawSrc.mean1 !== undefined && rawSrc.sd1 !== undefined && rawSrc.n1 !== undefined && rawSrc.mean2 !== undefined && rawSrc.sd2 !== undefined && rawSrc.n2 !== undefined)) {
              fbCalc = engRef.effectFromRaw(rawSrc, measure, confLevel);
            } else if (rawSrc.effect !== undefined && rawSrc.ciLower !== undefined && rawSrc.ciUpper !== undefined) {
              fbCalc = engRef.effectFromCI(rawSrc, measure);
            } else if (rawSrc.yi !== undefined) {
              fbCalc = engRef.effectFromGeneric(rawSrc, measure, confLevel);
            }
          } catch (eFb) { fbCalc = null; }
          if (fbCalc && !fbCalc.excluded) {
            if (fbCalc.effect !== undefined && fbCalc.ciLower !== undefined && fbCalc.ciUpper !== undefined) {
              effPt = fbCalc.effect;
              effLo = fbCalc.ciLower;
              effHi = fbCalc.ciUpper;
            } else if (fbCalc.yi !== undefined) {
              var fbSe = fbCalc.se !== undefined ? fbCalc.se : (fbCalc.vi ? Math.sqrt(fbCalc.vi) : 0);
              effPt = isRatio ? Math.exp(fbCalc.yi) : fbCalc.yi;
              effLo = isRatio ? Math.exp(fbCalc.yi - zCrit * fbSe) : (fbCalc.yi - zCrit * fbSe);
              effHi = isRatio ? Math.exp(fbCalc.yi + zCrit * fbSe) : (fbCalc.yi + zCrit * fbSe);
            }
          }
        }
      }

      weightVal = weights[i] != null ? weights[i] : (s.weight != null ? s.weight : (100 / Math.max(1, rawStudies.length)));
      var maxLbl = (Number(opts.width) || 960) >= 820 ? 32 : 28;
      if (labelStr.length > maxLbl) labelStr = labelStr.slice(0, maxLbl - 3) + "...";
      if (dataStr.length > 22) dataStr = dataStr.slice(0, 19) + "...";

      rows.push({
        study: s,
        label: labelStr,
        dataStr: dataStr,
        effPt: effPt,
        effLo: effLo,
        effHi: effHi,
        weight: weightVal,
        excluded: !!(s.excluded || (s.calc && s.calc.excluded))
      });
    }

    // Pooled estimate handling. Engine ratio estimates are on the log scale;
    // pre-scaled run objects keep display-scale ratios. Never re-exponentiate twice.
    function displayPooled(pooled, engineFlag) {
      if (!pooled) return null;
      if (isRatio) {
        if (pooled.ciLower < 0 || pooled.effect < 0 || engineFlag) {
          return { pt: Math.exp(pooled.effect), lo: Math.exp(pooled.ciLower), hi: Math.exp(pooled.ciUpper) };
        }
        return { pt: pooled.effect, lo: pooled.ciLower, hi: pooled.ciUpper };
      }
      return { pt: pooled.effect, lo: pooled.ciLower, hi: pooled.ciUpper };
    }

    var pooled = displayPooled(run.pooled, !!manifest.engine);
    var pooledPt = pooled ? pooled.pt : null;
    var pooledLo = pooled ? pooled.lo : null;
    var pooledHi = pooled ? pooled.hi : null;

    // Prediction interval handling
    var predLo = null, predHi = null;
    if (run.predictionInterval && run.predictionInterval.lower != null && run.predictionInterval.upper != null) {
      predLo = isRatio ? Math.exp(run.predictionInterval.lower) : run.predictionInterval.lower;
      predHi = isRatio ? Math.exp(run.predictionInterval.upper) : run.predictionInterval.upper;
    }

    // Subgroup results: heading, member studies, subgroup diamond, in order.
    var groupsDisplay = null;
    if (groups) {
      groupsDisplay = [];
      for (var gi = 0; gi < groups.length; gi++) {
        var gd = displayPooled(groups[gi].result && groups[gi].result.pooled,
          !!(groups[gi].result && groups[gi].result.manifest && groups[gi].result.manifest.engine));
        groupsDisplay.push({
          label: groups[gi].group,
          k: groups[gi].k,
          ids: groups[gi].ids,
          pt: gd ? gd.pt : null,
          lo: gd ? gd.lo : null,
          hi: gd ? gd.hi : null
        });
      }
    }

    // One ordered render list so study rows, subgroup headings, subgroup
    // diamonds and the overall summary share one y-coordinate system.
    var items = [];
    if (groupsDisplay) {
      var idIndex = {}, usedRow = {}, ri, gj, id, rowIdx;
      for (ri = 0; ri < rows.length; ri++) {
        var rowId = rows[ri].study && rows[ri].study.id != null ? String(rows[ri].study.id) : String(ri);
        idIndex[rowId] = ri;
      }
      for (gj = 0; gj < groupsDisplay.length; gj++) {
        var g = groupsDisplay[gj];
        items.push({ type: "group", label: g.label, k: g.k });
        for (var gk = 0; gk < g.ids.length; gk++) {
          id = String(g.ids[gk]);
          rowIdx = idIndex[id];
          if (rowIdx != null && !usedRow[rowIdx]) {
            items.push({ type: "study", row: rows[rowIdx], indent: true });
            usedRow[rowIdx] = true;
          }
        }
        items.push({ type: "subtotal", group: g });
      }
      for (ri = 0; ri < rows.length; ri++) {
        if (!usedRow[ri]) items.push({ type: "study", row: rows[ri], indent: false });
      }
    } else {
      for (var ri2 = 0; ri2 < rows.length; ri2++) items.push({ type: "study", row: rows[ri2], indent: false });
    }

    // Determine coordinate scale bounds
    var minVal = Infinity, maxVal = -Infinity;
    for (var j = 0; j < rows.length; j++) {
      var r = rows[j];
      if (!r.excluded && r.effPt != null && isFinite(r.effPt)) {
        if (r.effLo != null && r.effLo < minVal) minVal = r.effLo;
        if (r.effHi != null && r.effHi > maxVal) maxVal = r.effHi;
        if (r.effPt < minVal) minVal = r.effPt;
        if (r.effPt > maxVal) maxVal = r.effPt;
      }
    }
    if (groupsDisplay) {
      for (var gb = 0; gb < groupsDisplay.length; gb++) {
        if (groupsDisplay[gb].lo != null && groupsDisplay[gb].lo < minVal) minVal = groupsDisplay[gb].lo;
        if (groupsDisplay[gb].hi != null && groupsDisplay[gb].hi > maxVal) maxVal = groupsDisplay[gb].hi;
      }
    }

    if (pooledLo != null && pooledLo < minVal) minVal = pooledLo;
    if (pooledHi != null && pooledHi > maxVal) maxVal = pooledHi;
    if (predLo != null && predLo < minVal) minVal = predLo;
    if (predHi != null && predHi > maxVal) maxVal = predHi;

    var nullVal = isRatio ? 1.0 : 0.0;
    if (nullVal < minVal) minVal = nullVal;
    if (nullVal > maxVal) maxVal = nullVal;

    if (opts.xMin != null) minVal = opts.xMin;
    if (opts.xMax != null) maxVal = opts.xMax;

    if (isRatio) {
      if (minVal > 0.1) minVal = 0.1;
      if (maxVal < 10) maxVal = 10;
      minVal = Math.max(0.01, minVal * 0.75);
      maxVal = Math.min(100, maxVal * 1.35);
    } else {
      if (minVal > -1) minVal = -1;
      if (maxVal < 1) maxVal = 1;
      var pad = (maxVal - minVal) * 0.15;
      minVal -= pad;
      maxVal += pad;
    }

    // SVG Coordinate layout
    var totalWidth = Math.max(640, Number(opts.width) || 960);
    var rowHeight = opts.rowHeight || 28;
    var topPadding = opts.topPadding || 65;
    var hasXLabel = !!(opts.xLabel);
    var hasPI = predLo != null && predHi != null;
    var hasHet = !!(run.heterogeneity);
    var hasBetween = !!betweenTest;
    var bottomPadding = 90 + (hasXLabel ? 18 : 0) + (hasPI ? 24 : 0) + (hasHet ? 24 : 0) + (hasBetween ? 22 : 0);
    var totalHeight = opts.height || (topPadding + (items.length * rowHeight) + bottomPadding);

    var compact = totalWidth < 820;
    var maxDataLen = 0;
    for (var dl = 0; dl < rows.length; dl++) {
      if (rows[dl] && rows[dl].dataStr && rows[dl].dataStr.length > maxDataLen) {
        maxDataLen = rows[dl].dataStr.length;
      }
    }
    var colStudyX = 15;
    var colDataX = compact ? 155 : 200;
    var neededEffX = colDataX + Math.round(maxDataLen * (fontSize * 0.66)) + 16;
    var colEffectX = Math.max(compact ? 290 : 370, neededEffX);
    var colWeightX = totalWidth - 18;
    var plotRight = colWeightX - 68;
    var plotLeft = Math.max(compact ? 425 : 515, colEffectX + 132);
    var plotWidth = Math.max(60, plotRight - plotLeft);

    function xCoord(val) {
      if (val == null || !isFinite(val)) return plotLeft + plotWidth / 2;
      var t;
      if (isRatio) {
        var safeRatio = Math.max(minVal, Math.min(maxVal, val));
        t = (Math.log(safeRatio) - Math.log(minVal)) / (Math.log(maxVal) - Math.log(minVal));
      } else {
        var safeLinear = Math.max(minVal, Math.min(maxVal, val));
        t = (safeLinear - minVal) / (maxVal - minVal);
      }
      return plotLeft + t * plotWidth;
    }

    var nullX = xCoord(nullVal);
    var pooledX = pooledPt != null ? xCoord(pooledPt) : null;

    var svg = [];
    svg.push('<svg class="smd-forest-svg rmd-forest-svg" viewBox="0 0 ' + totalWidth + ' ' + totalHeight + '" width="' + totalWidth + '" height="' + totalHeight + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .rf-bg { fill: ' + colors.bg + '; }');
    svg.push('    .rf-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .rf-hdr { font-weight: 600; font-size: ' + (fontSize - 0.5) + 'px; fill: ' + colors.muted + '; text-transform: uppercase; letter-spacing: 0.04em; }');
    svg.push('    .rf-bold { font-weight: 600; }');
    svg.push('    .rf-mono { font-family: ui-monospace, "SF Mono", "Roboto Mono", Menlo, Monaco, Consolas, monospace; font-size: ' + (fontSize - 0.5) + 'px; }');
    svg.push('    .rf-null-line { stroke: ' + colors.nullLine + '; stroke-width: 1.5; stroke-dasharray: 4,3; }');
    svg.push('    .rf-pool-line { stroke: ' + colors.poolLine + '; stroke-width: 1.2; stroke-dasharray: 2,2; opacity: 0.65; }');
    svg.push('    .rf-axis-line { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .rf-ci-line { stroke: ' + colors.ci + '; stroke-width: 1.8; stroke-linecap: round; }');
    svg.push('    .rf-box { fill: ' + colors.box + '; }');
    svg.push('    .rf-diamond { fill: ' + colors.diamondFill + '; stroke: ' + colors.diamondStroke + '; stroke-width: 1.2; }');
    svg.push('    .rf-subdiamond { fill: none; stroke: ' + colors.diamondStroke + '; stroke-width: 1.6; }');
    svg.push('    .rf-group { fill: ' + colors.text + '; font-weight: 600; }');
    svg.push('    .rf-pibar { stroke: ' + colors.piBar + '; stroke-width: 2.2; stroke-linecap: square; }');
    svg.push('  </style>');

    if (colors.bg !== "none") {
      svg.push('  <rect width="100%" height="100%" class="rf-bg" />');
    }

    // Optional Title
    var headerY = 28;
    if (opts.title) {
      svg.push('  <text x="' + colStudyX + '" y="20" class="rf-text rf-bold" font-size="14">' + esc(opts.title) + '</text>');
      headerY = 44;
      topPadding = Math.max(topPadding, 78);
    }

    // Column Headers
    var pctLabel = (confLevel * 100).toFixed(0);
    svg.push('  <text x="' + colStudyX + '" y="' + headerY + '" class="rf-hdr">Study</text>');
    svg.push('  <text x="' + colDataX + '" y="' + headerY + '" class="rf-hdr">Data</text>');
    svg.push('  <text x="' + colEffectX + '" y="' + headerY + '" class="rf-hdr">' + esc(measure) + ' [' + pctLabel + '% CI]</text>');
    svg.push('  <text x="' + colWeightX + '" y="' + headerY + '" class="rf-hdr" text-anchor="end">Weight</text>');
    svg.push('  <line x1="' + colStudyX + '" y1="' + (headerY + 8) + '" x2="' + (totalWidth - 15) + '" y2="' + (headerY + 8) + '" stroke="' + colors.line + '" stroke-width="1.2" />');

    // Reference lines
    var plotTopY = topPadding - 10;
    var plotBottomY = topPadding + (items.length * rowHeight) + 16;
    svg.push('  <line x1="' + nullX + '" y1="' + plotTopY + '" x2="' + nullX + '" y2="' + plotBottomY + '" class="rf-null-line" />');

    if (pooledX != null) {
      svg.push('  <line x1="' + pooledX + '" y1="' + plotTopY + '" x2="' + pooledX + '" y2="' + (plotBottomY + 22) + '" class="rf-pool-line" />');
    }

    // Ordered study, subgroup-heading and subgroup-diamond rows.
    for (var k = 0; k < items.length; k++) {
      var item = items[k];
      var y = topPadding + (k * rowHeight);
      if (item.type === "group") {
        svg.push('  <text x="' + colStudyX + '" y="' + (y + 4) + '" class="rf-text rf-group" fill="' + colors.text + '">' + esc(item.label) + (item.k != null ? ' (k=' + item.k + ')' : '') + '</text>');
        svg.push('  <line x1="' + colStudyX + '" y1="' + (y + 9) + '" x2="' + (totalWidth - 15) + '" y2="' + (y + 9) + '" stroke="' + colors.line + '" stroke-width="0.8" />');
        continue;
      }
      if (item.type === "subtotal") {
        var sg = item.group;
        svg.push('  <text x="' + (colStudyX + 12) + '" y="' + (y + 4) + '" class="rf-text rf-bold">' + esc("Subtotal " + sg.label) + '</text>');
        if (sg.pt != null && sg.lo != null && sg.hi != null) {
          svg.push('  <text x="' + colEffectX + '" y="' + (y + 4) + '" class="rf-text rf-mono rf-bold">' + esc(fmtNum(sg.pt, decimals) + " [" + fmtNum(sg.lo, decimals) + ", " + fmtNum(sg.hi, decimals) + "]") + '</text>');
          var sdL = xCoord(sg.lo), sdR = xCoord(sg.hi), sdC = xCoord(sg.pt);
          svg.push('  <polygon points="' + sdL + ',' + y + ' ' + sdC + ',' + (y - 6) + ' ' + sdR + ',' + y + ' ' + sdC + ',' + (y + 6) + '" class="rf-subdiamond" />');
        }
        continue;
      }

      var row = item.row;
      var labelX = item.indent ? colStudyX + 12 : colStudyX;
      var dispData = row.dataStr || ((!row.excluded && row.effPt != null && isFinite(row.effPt)) ? "NR" : "");
      svg.push('  <text x="' + labelX + '" y="' + (y + 4) + '" class="rf-text rf-bold">' + esc(row.label) + '</text>');
      svg.push('  <text x="' + colDataX + '" y="' + (y + 4) + '" class="rf-text rf-mono">' + esc(dispData) + '</text>');

      if (!row.excluded && row.effPt != null && isFinite(row.effPt)) {
        var effStr = fmtNum(row.effPt, decimals) + " [" + fmtNum(row.effLo, decimals) + ", " + fmtNum(row.effHi, decimals) + "]";
        svg.push('  <text x="' + colEffectX + '" y="' + (y + 4) + '" class="rf-text rf-mono">' + esc(effStr) + '</text>');

        var x1 = xCoord(row.effLo);
        var x2 = xCoord(row.effHi);
        svg.push('  <line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" class="rf-ci-line" />');

        var boxSize = Math.max(5, Math.min(22, 5 + Math.sqrt(Math.max(0, row.weight || 1)) * 2.8));
        var boxX = xCoord(row.effPt) - (boxSize / 2);
        var boxY = y - (boxSize / 2);
        svg.push('  <rect x="' + boxX + '" y="' + boxY + '" width="' + boxSize + '" height="' + boxSize + '" class="rf-box" rx="1" />');

        svg.push('  <text x="' + colWeightX + '" y="' + (y + 4) + '" class="rf-text rf-mono" text-anchor="end">' + fmtNum(row.weight, 1) + '%</text>');
      } else {
        svg.push('  <text x="' + colEffectX + '" y="' + (y + 4) + '" class="rf-text" fill="' + colors.muted + '">Excluded</text>');
        svg.push('  <text x="' + colWeightX + '" y="' + (y + 4) + '" class="rf-text rf-mono" text-anchor="end">0.0%</text>');
      }
    }

    // Divider before the overall summary
    var summaryY = topPadding + (items.length * rowHeight) + 14;
    svg.push('  <line x1="' + colStudyX + '" y1="' + (summaryY - 8) + '" x2="' + (totalWidth - 15) + '" y2="' + (summaryY - 8) + '" stroke="' + colors.line + '" stroke-width="1.2" />');

    // Pooled Estimate Diamond
    if (pooledPt != null && pooledLo != null && pooledHi != null) {
      var summaryLabel = manifest.model === "fixed" ? "Fixed Effect Model" : "Random Effects Model";
      if (manifest.model === "random_reml") summaryLabel += " (REML)";
      else if (manifest.model === "random_dl") summaryLabel += " (DL)";

      svg.push('  <text x="' + colStudyX + '" y="' + (summaryY + 4) + '" class="rf-text rf-bold">' + esc(summaryLabel) + '</text>');

      var poolStr = fmtNum(pooledPt, decimals) + " [" + fmtNum(pooledLo, decimals) + ", " + fmtNum(pooledHi, decimals) + "]";
      svg.push('  <text x="' + colEffectX + '" y="' + (summaryY + 4) + '" class="rf-text rf-mono rf-bold">' + esc(poolStr) + '</text>');
      svg.push('  <text x="' + colWeightX + '" y="' + (summaryY + 4) + '" class="rf-text rf-mono rf-bold" text-anchor="end">100.0%</text>');

      var dLeft = xCoord(pooledLo);
      var dRight = xCoord(pooledHi);
      var dCenter = xCoord(pooledPt);
      var dTop = summaryY - 7;
      var dBottom = summaryY + 7;
      var diamondPoints = dLeft + "," + summaryY + " " + dCenter + "," + dTop + " " + dRight + "," + summaryY + " " + dCenter + "," + dBottom;
      svg.push('  <polygon points="' + diamondPoints + '" class="rf-diamond" />');
    }

    // Prediction interval bar (if present)
    var curY = summaryY;
    if (hasPI) {
      curY += 22;
      var pBarX1 = xCoord(predLo);
      var pBarX2 = xCoord(predHi);
      svg.push('  <text x="' + colStudyX + '" y="' + (curY + 4) + '" class="rf-text" fill="' + colors.piBar + '">Prediction Interval</text>');
      var piText = "[" + fmtNum(predLo, decimals) + ", " + fmtNum(predHi, decimals) + "]";
      svg.push('  <text x="' + colEffectX + '" y="' + (curY + 4) + '" class="rf-text rf-mono" fill="' + colors.piBar + '">' + esc(piText) + '</text>');
      svg.push('  <line x1="' + pBarX1 + '" y1="' + curY + '" x2="' + pBarX2 + '" y2="' + curY + '" class="rf-pibar" />');
      svg.push('  <line x1="' + pBarX1 + '" y1="' + (curY - 4) + '" x2="' + pBarX1 + '" y2="' + (curY + 4) + '" stroke="' + colors.piBar + '" stroke-width="2" />');
      svg.push('  <line x1="' + pBarX2 + '" y1="' + (curY - 4) + '" x2="' + pBarX2 + '" y2="' + (curY + 4) + '" stroke="' + colors.piBar + '" stroke-width="2" />');
    }

    // X-Axis line and ticks
    var axisY = curY + 26;
    svg.push('  <line x1="' + plotLeft + '" y1="' + axisY + '" x2="' + plotRight + '" y2="' + axisY + '" class="rf-axis-line" />');

    var ticks = [];
    if (isRatio) {
      var candidateTicks = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0, 2.0, 5.0, 10.0, 20.0, 50.0, 100.0];
      for (var t = 0; t < candidateTicks.length; t++) {
        var tickVal = candidateTicks[t];
        if (tickVal >= minVal * 0.96 && tickVal <= maxVal * 1.04) {
          ticks.push(tickVal);
        }
      }
    } else {
      var range = maxVal - minVal;
      var step = range / 5;
      for (var sVal = minVal; sVal <= maxVal + 1e-9; sVal += step) {
        ticks.push(sVal);
      }
    }

    for (var u = 0; u < ticks.length; u++) {
      var tv = ticks[u];
      var tx = xCoord(tv);
      svg.push('  <line x1="' + tx + '" y1="' + axisY + '" x2="' + tx + '" y2="' + (axisY + 4) + '" class="rf-axis-line" />');
      var tickLabel = isRatio ? (tv >= 1 ? tv.toFixed(0) : (tv >= 0.1 ? tv.toFixed(1) : tv.toFixed(2))) : tv.toFixed(opts.decimals != null ? decimals : 1);
      svg.push('  <text x="' + tx + '" y="' + (axisY + 16) + '" class="rf-text rf-mono" text-anchor="middle" font-size="' + (fontSize - 1.5) + '">' + esc(tickLabel) + '</text>');
    }

    // Directional labels below axis
    var favorsLeft = (opts.labels && opts.labels.favorsLeft) || opts.favorsLeft || "Favors Intervention";
    var favorsRight = (opts.labels && opts.labels.favorsRight) || opts.favorsRight || "Favors Control";
    svg.push('  <text x="' + (plotLeft + 10) + '" y="' + (axisY + 34) + '" class="rf-text" font-size="10.5" fill="' + colors.muted + '">&larr; ' + esc(favorsLeft) + '</text>');
    svg.push('  <text x="' + (plotRight - 10) + '" y="' + (axisY + 34) + '" class="rf-text" font-size="10.5" fill="' + colors.muted + '" text-anchor="end">' + esc(favorsRight) + ' &rarr;</text>');
    if (hasXLabel) {
      svg.push('  <text x="' + (plotLeft + plotWidth / 2) + '" y="' + (axisY + 50) + '" class="rf-text rf-bold" font-size="' + fontSize + '" text-anchor="middle">' + esc(opts.xLabel) + '</text>');
    }

    // Heterogeneity details
    var hetOffset = hasXLabel ? 18 : 0;
    if (hasHet) {
      var het = run.heterogeneity;
      var hetY = axisY + 48 + hetOffset;
      var hetParts = [];
      if (het.tau2 != null) hetParts.push("Tau2 = " + fmtNum(het.tau2, 3));
      if (het.q != null) hetParts.push("Q = " + fmtNum(het.q, 2) + " (p = " + fmtNum(het.p, 3) + ")");
      if (het.i2 != null) hetParts.push("I2 = " + fmtNum(het.i2, 1) + "%");
      var hetStr = "Heterogeneity: " + hetParts.join(", ");
      svg.push('  <text x="' + colStudyX + '" y="' + hetY + '" class="rf-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(hetStr) + '</text>');
    }
    if (hasBetween) {
      var bt = betweenTest;
      var btY = axisY + 48 + hetOffset + (hasHet ? 18 : 0);
      var btStr = "Test for subgroup differences: Q = " + fmtNum(bt.q, 2) + " (df = " + bt.df + ", p = " + fmtNum(bt.p, 3) + ")";
      svg.push('  <text x="' + colStudyX + '" y="' + btY + '" class="rf-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(btStr) + '</text>');
    }

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 2. FUNNEL PLOT: funnelSvg(funnelData, opts)
   * ========================================================================= */

  function funnelSvg(funnelData, opts) {
    funnelData = funnelData || {};
    opts = opts || {};

    var themeName = opts.theme === "dark" ? "dark" : "light";
    var isDark = themeName === "dark";

    var colors = resolveColors(opts, isDark, isDark ? {
      feLine: "#2dd4bf",
      limitLine: "#94a3b8",
      coneFill: "rgba(45, 212, 191, 0.08)",
      pointFill: "#14b8a6",
      pointStroke: "#f1f5f9",
      egger: "#E69F00",
      contours: ["rgba(148,163,184,0.10)", "rgba(148,163,184,0.20)", "rgba(148,163,184,0.34)"]
    } : {
      feLine: "#111c44",
      limitLine: "#64748b",
      coneFill: "rgba(15, 118, 110, 0.07)",
      pointFill: "#111c44",
      pointStroke: "#ffffff",
      egger: "#b45309",
      contours: ["rgba(100,116,139,0.08)", "rgba(100,116,139,0.18)", "rgba(100,116,139,0.32)"]
    });
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;

    var width = opts.width || 640;
    var height = opts.height || 480;
    var subtitle = opts.subtitle || "";

    var marginLeft = 65;
    var marginRight = 35;
    var marginTop = subtitle ? 58 : 45;
    var marginBottom = 55;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    var points = funnelData.points || [];
    var fe = funnelData.fe || { effect: 0, se: 0 };
    var limits = funnelData.limits || {};
    var theta = fe.effect != null ? fe.effect : 0;
    var z = limits.z || 1.959964;

    var seMax = limits.seTo || 0;
    var i, pt;
    for (i = 0; i < points.length; i++) {
      pt = points[i];
      if (pt.se != null && pt.se > seMax) seMax = pt.se;
    }
    if (!(seMax > 0)) seMax = 1.0;

    // Egger regression line: yi = est + slope * se. Use only stored engine numbers.
    var egger = opts.egger || funnelData.egger || null;
    var eggerLine = null;
    if (egger && isFinite(Number(egger.est)) && isFinite(Number(egger.slope))) {
      eggerLine = {
        se0: 0, yi0: Number(egger.est),
        se1: seMax, yi1: Number(egger.est) + Number(egger.slope) * seMax
      };
    }

    // Determine horizontal bounds centered symmetrically on theta
    var minYi = theta, maxYi = theta;
    for (i = 0; i < points.length; i++) {
      pt = points[i];
      if (pt.yi != null && isFinite(pt.yi)) {
        if (pt.yi < minYi) minYi = pt.yi;
        if (pt.yi > maxYi) maxYi = pt.yi;
      }
    }
    if (eggerLine) {
      if (eggerLine.yi0 < minYi) minYi = eggerLine.yi0;
      if (eggerLine.yi0 > maxYi) maxYi = eggerLine.yi0;
      if (eggerLine.yi1 < minYi) minYi = eggerLine.yi1;
      if (eggerLine.yi1 > maxYi) maxYi = eggerLine.yi1;
    }

    var coneLeft = theta - z * seMax;
    var coneRight = theta + z * seMax;
    if (coneLeft < minYi) minYi = coneLeft;
    if (coneRight > maxYi) maxYi = coneRight;

    var spread = Math.max(Math.abs(theta - minYi), Math.abs(maxYi - theta));
    spread = Math.max(spread * 1.15, 0.4);
    var xMin = theta - spread;
    var xMax = theta + spread;

    // Contour-enhanced option: shade two-sided p bands outside the centre.
    var contour = !!opts.contourEnhanced || !!opts.contours;
    var contourZ = [1.644854, 1.959964, 2.575829];
    if (Object.prototype.toString.call(opts.contourLevels) === "[object Array]" && opts.contourLevels.length === 3) {
      contourZ = opts.contourLevels.map(Number);
    }
    // A k < 10 note is required on the figure when the option is enabled.
    var showKNote = opts.kNote !== false && points.length < 10;
    if (showKNote) {
      marginTop = Math.max(marginTop, subtitle ? 74 : 62);
      plotHeight = height - marginTop - marginBottom;
    }

    function xCoord(yi) {
      if (yi == null || !isFinite(yi)) return marginLeft + plotWidth / 2;
      return marginLeft + ((yi - xMin) / (xMax - xMin)) * plotWidth;
    }

    // Inverted Y-axis: se = 0 at top, seMax at bottom
    function yCoord(se) {
      if (se == null || !isFinite(se)) return marginTop;
      var clamped = Math.max(0, Math.min(seMax, se));
      return marginTop + (clamped / seMax) * plotHeight;
    }

    var svg = [];
    svg.push('<svg class="smd-funnel-svg rmd-funnel-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .fn-bg { fill: ' + colors.bg + '; }');
    svg.push('    .fn-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .fn-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .fn-grid { stroke: ' + colors.line + '; stroke-width: 1; stroke-dasharray: 2,3; }');
    svg.push('    .fn-fe { stroke: ' + colors.feLine + '; stroke-width: 1.8; stroke-dasharray: 4,3; }');
    svg.push('    .fn-limit { stroke: ' + colors.limitLine + '; stroke-width: 1.5; stroke-dasharray: 3,3; }');
    svg.push('    .fn-contour { stroke: ' + colors.limitLine + '; stroke-width: 0.9; stroke-dasharray: 2,3; fill: none; }');
    svg.push('    .fn-egger { stroke: ' + colors.egger + '; stroke-width: 1.8; }');
    svg.push('    .fn-point { fill: ' + colors.pointFill + '; stroke: ' + colors.pointStroke + '; stroke-width: 1.5; }');
    svg.push('  </style>');

    if (colors.bg !== "none") {
      svg.push('  <rect width="100%" height="100%" class="fn-bg" />');
    }

    // Title
    var title = opts.title || "Funnel Plot of Pseudo-95% Confidence Limits";
    svg.push('  <text x="' + (width / 2) + '" y="24" class="fn-text" font-weight="600" font-size="' + (fontSize + 1.5) + '" text-anchor="middle">' + esc(title) + '</text>');
    if (subtitle) {
      svg.push('  <text x="' + (width / 2) + '" y="42" class="fn-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '" text-anchor="middle">' + esc(subtitle) + '</text>');
    }
    if (showKNote) {
      var noteY = subtitle ? 60 : 44;
      svg.push('  <text x="' + (width / 2) + '" y="' + noteY + '" class="fn-text" font-size="' + (fontSize - 1.5) + '" fill="' + colors.muted + '" text-anchor="middle">k = ' + points.length + ' studies: funnel plots are unreliable below 10 studies; interpret with caution.</text>');
    }

    // Contour-enhanced shading (drawn under the cone and guide lines)
    if (contour) {
      var z10 = contourZ[0], z05 = contourZ[1], z01 = contourZ[2];
      var topYc = yCoord(0), botYc = yCoord(seMax);
      var bands = [
        { lo: 0, hi: z10, fill: colors.contours[0] },
        { lo: z10, hi: z05, fill: colors.contours[1] },
        { lo: z05, hi: z01, fill: colors.contours[2] }
      ];
      for (var bi = 0; bi < bands.length; bi++) {
        var b = bands[bi];
        var xlLo = xCoord(theta - b.lo * seMax), xlHi = xCoord(theta - b.hi * seMax);
        var xrLo = xCoord(theta + b.lo * seMax), xrHi = xCoord(theta + b.hi * seMax);
        svg.push('  <polygon points="' + xCoord(theta) + ',' + topYc + ' ' + xlHi + ',' + botYc + ' ' + xlLo + ',' + botYc + '" fill="' + b.fill + '" opacity="0.9" />');
        svg.push('  <polygon points="' + xCoord(theta) + ',' + topYc + ' ' + xrHi + ',' + botYc + ' ' + xrLo + ',' + botYc + '" fill="' + b.fill + '" opacity="0.9" />');
      }
      var guide = [z10, z05, z01];
      for (var ci = 0; ci < guide.length; ci++) {
        svg.push('  <line x1="' + xCoord(theta - guide[ci] * seMax) + '" y1="' + botYc + '" x2="' + xCoord(theta) + '" y2="' + topYc + '" class="fn-contour" />');
        svg.push('  <line x1="' + xCoord(theta + guide[ci] * seMax) + '" y1="' + botYc + '" x2="' + xCoord(theta) + '" y2="' + topYc + '" class="fn-contour" />');
      }
    }

    // Pseudo-95% confidence cone polygon
    var topX = xCoord(theta);
    var topY = yCoord(0);
    var botLeftX = xCoord(coneLeft);
    var botRightX = xCoord(coneRight);
    var botY = yCoord(seMax);

    var conePts = topX + "," + topY + " " + botLeftX + "," + botY + " " + botRightX + "," + botY;
    svg.push('  <polygon points="' + conePts + '" fill="' + colors.coneFill + '" />');

    // Pseudo-95% limits lines
    svg.push('  <line x1="' + topX + '" y1="' + topY + '" x2="' + botLeftX + '" y2="' + botY + '" class="fn-limit" />');
    svg.push('  <line x1="' + topX + '" y1="' + topY + '" x2="' + botRightX + '" y2="' + botY + '" class="fn-limit" />');

    // Fixed Effect reference line
    svg.push('  <line x1="' + topX + '" y1="' + topY + '" x2="' + topX + '" y2="' + botY + '" class="fn-fe" />');

    // Egger regression line (stored intercept and slope)
    if (eggerLine) {
      svg.push('  <line x1="' + xCoord(eggerLine.yi0) + '" y1="' + yCoord(eggerLine.se0) + '" x2="' + xCoord(eggerLine.yi1) + '" y2="' + yCoord(eggerLine.se1) + '" class="fn-egger" />');
      if (opts.eggerLabel !== false) {
        svg.push('  <text x="' + (width - 10) + '" y="' + (subtitle ? 60 : 40) + '" class="fn-text" font-size="' + (fontSize - 1.5) + '" fill="' + colors.egger + '" text-anchor="end">Egger line (stored slope)</text>');
      }
    }

    // Plot Points
    for (var k = 0; k < points.length; k++) {
      var p = points[k];
      if (p.yi != null && isFinite(p.yi) && p.se != null && isFinite(p.se)) {
        var px = xCoord(p.yi);
        var py = yCoord(p.se);
        var pointLabel = p.label || p.id || ("Study " + (k + 1));
        var tipText = pointLabel + " (effect=" + fmtNum(p.yi, decimals) + ", se=" + fmtNum(p.se, decimals) + ")";
        svg.push('  <circle cx="' + px + '" cy="' + py + '" r="5" class="fn-point"><title>' + esc(tipText) + '</title></circle>');
        if (opts.pointLabels || opts.labels === true || (opts.labels && opts.labels.points)) {
          svg.push('  <text x="' + (px + 7) + '" y="' + (py - 6) + '" class="fn-text" font-size="' + (fontSize - 2) + '" fill="' + colors.muted + '">' + esc(pointLabel) + '</text>');
        }
      }
    }

    // Axes
    // X-Axis line at bottom
    svg.push('  <line x1="' + marginLeft + '" y1="' + botY + '" x2="' + (marginLeft + plotWidth) + '" y2="' + botY + '" class="fn-axis" />');
    // Y-Axis line at left
    svg.push('  <line x1="' + marginLeft + '" y1="' + topY + '" x2="' + marginLeft + '" y2="' + botY + '" class="fn-axis" />');

    // X-Axis Ticks (5 intervals)
    var xStep = (xMax - xMin) / 4;
    for (var xi = 0; xi <= 4; xi++) {
      var xVal = xMin + xi * xStep;
      var curX = xCoord(xVal);
      svg.push('  <line x1="' + curX + '" y1="' + botY + '" x2="' + curX + '" y2="' + (botY + 5) + '" class="fn-axis" />');
      svg.push('  <text x="' + curX + '" y="' + (botY + 18) + '" class="fn-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + fmtNum(xVal, decimals) + '</text>');
    }

    // Y-Axis Ticks (4 intervals: 0 at top, increasing downwards)
    var yStep = seMax / 4;
    for (var yi = 0; yi <= 4; yi++) {
      var yVal = yi * yStep;
      var curY = yCoord(yVal);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + curY + '" x2="' + marginLeft + '" y2="' + curY + '" class="fn-axis" />');
      svg.push('  <text x="' + (marginLeft - 8) + '" y="' + (curY + 4) + '" class="fn-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + fmtNum(yVal, decimals) + '</text>');
    }

    // Axis Labels
    var xLabel = opts.xLabel || "Effect Estimate";
    var yLabel = opts.yLabel || "Standard Error";
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 14) + '" class="fn-text" font-weight="600" font-size="' + fontSize + '" text-anchor="middle">' + esc(xLabel) + '</text>');

    var rotY = marginTop + plotHeight / 2;
    svg.push('  <text x="' + 18 + '" y="' + rotY + '" class="fn-text" font-weight="600" font-size="' + fontSize + '" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(yLabel) + '</text>');

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 3. LEAVE-ONE-OUT FOREST: leaveOneOutSvg(rows, opts)
   * ========================================================================= */

  /* One row per omitted study: point estimate and CI from the stored engine
   * leaveOneOut() result. Engine rows are on the analysis scale (log for
   * ratio measures), so ratios are exponentiated once for display unless
   * opts.logScale === false. A dashed vertical line marks the all-studies
   * pooled estimate when opts.overall is supplied. */
  function leaveOneOutSvg(rows, opts) {
    rows = rows || [];
    opts = opts || {};
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var measure = opts.measure || "RR";
    var isRatio = !!RATIO_MEASURES[measure] && opts.logScale !== false;
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;
    var labelMap = opts.labelMap || {};
    var labelOf = typeof opts.labelOf === "function" ? opts.labelOf : null;

    var data = [], i, r, pt, lo, hi;
    for (i = 0; i < rows.length; i++) {
      r = rows[i] || {};
      pt = Number(r.effect);
      lo = Number(r.ciLower);
      hi = Number(r.ciUpper);
      if (!isFinite(pt) || !isFinite(lo) || !isFinite(hi)) continue;
      if (isRatio) { pt = Math.exp(pt); lo = Math.exp(lo); hi = Math.exp(hi); }
      var label = r.label || (labelOf ? labelOf(r, i) : (labelMap[r.id] || r.id || ("Study " + (i + 1))));
      if (label.length > 26) label = label.slice(0, 23) + "...";
      data.push({ id: r.id, label: label, pt: pt, lo: lo, hi: hi });
    }
    if (opts.order === "estimate") {
      data.sort(function (a, b) { return a.pt - b.pt; });
    }

    var overall = null;
    if (opts.overall) {
      var op = Number(opts.overall.effect);
      var olo = Number(opts.overall.ciLower);
      var ohi = Number(opts.overall.ciUpper);
      if (isFinite(op)) {
        overall = { pt: op, lo: olo, hi: ohi };
        if (isRatio) { overall.pt = Math.exp(op); overall.lo = Math.exp(olo); overall.hi = Math.exp(ohi); }
      }
    }

    var minVal = Infinity, maxVal = -Infinity;
    for (i = 0; i < data.length; i++) {
      if (data[i].lo < minVal) minVal = data[i].lo;
      if (data[i].hi > maxVal) maxVal = data[i].hi;
    }
    if (overall) {
      if (overall.lo < minVal) minVal = overall.lo;
      if (overall.hi > maxVal) maxVal = overall.hi;
    }
    if (!isFinite(minVal) || !isFinite(maxVal)) { minVal = 0; maxVal = 1; }
    var nullVal = isRatio ? 1 : 0;
    if (nullVal < minVal) minVal = nullVal;
    if (nullVal > maxVal) maxVal = nullVal;
    if (isRatio) {
      minVal = Math.max(0.01, minVal * 0.8);
      maxVal = Math.min(100, maxVal * 1.25);
    } else {
      var pad = Math.max((maxVal - minVal) * 0.15, 0.001);
      minVal -= pad; maxVal += pad;
    }
    if (opts.xMin != null) minVal = opts.xMin;
    if (opts.xMax != null) maxVal = opts.xMax;

    var width = opts.width || 900;
    var rowHeight = opts.rowHeight || 26;
    var topPadding = opts.title ? 64 : 46;
    if (opts.subtitle) topPadding = Math.max(topPadding, opts.title ? 80 : 62);
    var axisY = topPadding + (data.length * rowHeight) + 12;
    var height = opts.height || (axisY + 74);

    var labelX = 16;
    var valueX = 250;
    var plotLeft = 440;
    var plotRight = width - 24;
    var plotWidth = plotRight - plotLeft;

    function xCoord(val) {
      if (val == null || !isFinite(val)) return plotLeft + plotWidth / 2;
      var t;
      if (isRatio) {
        var safe = Math.max(minVal, Math.min(maxVal, val));
        t = (Math.log(safe) - Math.log(minVal)) / (Math.log(maxVal) - Math.log(minVal));
      } else {
        var safeL = Math.max(minVal, Math.min(maxVal, val));
        t = (safeL - minVal) / (maxVal - minVal);
      }
      return plotLeft + t * plotWidth;
    }

    var svg = [];
    svg.push('<svg class="smd-loo-svg rmd-loo-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .lo-bg { fill: ' + colors.bg + '; }');
    svg.push('    .lo-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .lo-hdr { font-weight: 600; font-size: ' + (fontSize - 0.5) + 'px; fill: ' + colors.muted + '; text-transform: uppercase; letter-spacing: 0.04em; }');
    svg.push('    .lo-mono { font-family: ui-monospace, "SF Mono", "Roboto Mono", Menlo, Monaco, Consolas, monospace; font-size: ' + (fontSize - 0.5) + 'px; }');
    svg.push('    .lo-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .lo-ci { stroke: ' + colors.ci + '; stroke-width: 1.8; stroke-linecap: round; }');
    svg.push('    .lo-point { fill: ' + colors.box + '; }');
    svg.push('    .lo-overall { stroke: ' + colors.poolLine + '; stroke-width: 1.4; stroke-dasharray: 5,4; }');
    svg.push('    .lo-null { stroke: ' + colors.nullLine + '; stroke-width: 1.2; stroke-dasharray: 3,3; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" class="lo-bg" />');

    if (opts.title) {
      svg.push('  <text x="' + labelX + '" y="22" class="lo-text" font-weight="600" font-size="14">' + esc(opts.title) + '</text>');
    }
    if (opts.subtitle) {
      svg.push('  <text x="' + labelX + '" y="' + (opts.title ? 42 : 24) + '" class="lo-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(opts.subtitle) + '</text>');
    }

    var headerY = opts.subtitle ? topPadding - 20 : topPadding - 18;
    svg.push('  <text x="' + labelX + '" y="' + headerY + '" class="lo-hdr">Study omitted</text>');
    svg.push('  <text x="' + valueX + '" y="' + headerY + '" class="lo-hdr">Pooled ' + esc(measure) + ' [' + Math.round((opts.level || 0.95) * 100) + '% CI]</text>');
    svg.push('  <line x1="' + labelX + '" y1="' + (headerY + 8) + '" x2="' + (width - 16) + '" y2="' + (headerY + 8) + '" stroke="' + colors.line + '" stroke-width="1.2" />');

    var plotTopY = topPadding - 8;
    var plotBottomY = topPadding + (data.length * rowHeight);
    if (overall) {
      svg.push('  <line x1="' + xCoord(overall.pt) + '" y1="' + plotTopY + '" x2="' + xCoord(overall.pt) + '" y2="' + plotBottomY + '" class="lo-overall" />');
    }
    svg.push('  <line x1="' + xCoord(nullVal) + '" y1="' + plotTopY + '" x2="' + xCoord(nullVal) + '" y2="' + plotBottomY + '" class="lo-null" />');

    for (i = 0; i < data.length; i++) {
      var d = data[i];
      var y = topPadding + (i * rowHeight) + 10;
      svg.push('  <text x="' + labelX + '" y="' + y + '" class="lo-text" font-weight="600">' + esc(d.label) + '</text>');
      svg.push('  <text x="' + valueX + '" y="' + y + '" class="lo-mono">' + esc(fmtNum(d.pt, decimals) + " [" + fmtNum(d.lo, decimals) + ", " + fmtNum(d.hi, decimals) + "]") + '</text>');
      svg.push('  <line x1="' + xCoord(d.lo) + '" y1="' + y + '" x2="' + xCoord(d.hi) + '" y2="' + y + '" class="lo-ci" />');
      svg.push('  <circle cx="' + xCoord(d.pt) + '" cy="' + y + '" r="4" class="lo-point" />');
    }

    svg.push('  <line x1="' + plotLeft + '" y1="' + axisY + '" x2="' + plotRight + '" y2="' + axisY + '" class="lo-axis" />');
    var ticks = [];
    if (isRatio) {
      var cand = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
      for (var t = 0; t < cand.length; t++) if (cand[t] >= minVal * 0.96 && cand[t] <= maxVal * 1.04) ticks.push(cand[t]);
    } else {
      var range = maxVal - minVal;
      var step = range / 4;
      for (var sv = 0; sv <= 4; sv++) ticks.push(minVal + sv * step);
    }
    for (var k = 0; k < ticks.length; k++) {
      var tv = ticks[k], tx = xCoord(tv);
      svg.push('  <line x1="' + tx + '" y1="' + axisY + '" x2="' + tx + '" y2="' + (axisY + 4) + '" class="lo-axis" />');
      var tickLabel = isRatio ? (tv >= 1 ? tv.toFixed(0) : (tv >= 0.1 ? tv.toFixed(1) : tv.toFixed(2))) : fmtNum(tv, decimals);
      svg.push('  <text x="' + tx + '" y="' + (axisY + 17) + '" class="lo-text lo-mono" text-anchor="middle" font-size="' + (fontSize - 1.5) + '">' + esc(tickLabel) + '</text>');
    }
    var xLabel = opts.xLabel || ("Pooled effect (" + measure + ")");
    svg.push('  <text x="' + (plotLeft + plotWidth / 2) + '" y="' + (axisY + 38) + '" class="lo-text" font-weight="600" font-size="' + fontSize + '" text-anchor="middle">' + esc(xLabel) + '</text>');
    var note = opts.note || "Each row refits the model with that one study removed. Dashed line: all studies pooled.";
    svg.push('  <text x="' + labelX + '" y="' + (axisY + 62) + '" class="lo-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(note) + '</text>');

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 4. GALBRAITH RADIAL PLOT: galbraithSvg(points, opts)
   * ========================================================================= */

  /* points are {id, yi, se} on the analysis scale (log for ratios), as
   * returned by ENGINE.galbraith(). x = 1/se, y = yi/se; the reference line
   * has slope opts.effect (the stored pooled estimate) and the dashed bands
   * are at +/- z for the requested level. No model is refitted here. */
  function galbraithSvg(points, opts) {
    points = points || [];
    opts = opts || {};
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;
    var level = opts.level || 0.95;
    var z = level === 0.9 ? 1.644853 : (level === 0.99 ? 2.575829 : 1.959964);
    var labelMap = opts.labelMap || {};

    var data = [], i, p;
    for (i = 0; i < points.length; i++) {
      p = points[i] || {};
      var se = Number(p.se);
      var yi = Number(p.yi);
      if (!isFinite(se) || !(se > 0) || !isFinite(yi)) continue;
      var precision = p.precision != null && isFinite(Number(p.precision)) ? Number(p.precision) : 1 / se;
      var standardised = p.standardised != null && isFinite(Number(p.standardised)) ? Number(p.standardised) : yi / se;
      data.push({
        id: p.id,
        label: p.label || labelMap[p.id] || p.id || ("Study " + (i + 1)),
        precision: precision,
        standardised: standardised
      });
    }

    var effect = opts.effect != null && isFinite(Number(opts.effect)) ? Number(opts.effect) : null;
    var xMax = 0;
    for (i = 0; i < data.length; i++) if (data[i].precision > xMax) xMax = data[i].precision;
    if (!(xMax > 0)) xMax = 1;
    xMax *= 1.08;
    var yMin = 0, yMax = 0;
    for (i = 0; i < data.length; i++) {
      if (data[i].standardised < yMin) yMin = data[i].standardised;
      if (data[i].standardised > yMax) yMax = data[i].standardised;
    }
    if (effect != null) {
      var b0 = effect * 0 - z, b1 = effect * xMax + z;
      var c0 = effect * 0 + z, c1 = effect * xMax - z;
      yMin = Math.min(yMin, b0, c1);
      yMax = Math.max(yMax, c0, b1);
    }
    var yPad = Math.max((yMax - yMin) * 0.12, 0.2);
    yMin -= yPad; yMax += yPad;

    var width = opts.width || 680;
    var height = opts.height || 460;
    var marginLeft = 66, marginRight = 30;
    var marginTop = opts.subtitle || opts.title ? 64 : 44;
    var marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    function xCoord(v) { return marginLeft + (Math.max(0, Math.min(xMax, v)) / xMax) * plotWidth; }
    function yCoord(v) { return marginTop + (1 - (Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * plotHeight; }

    var svg = [];
    svg.push('<svg class="smd-galbraith-svg rmd-galbraith-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .gb-bg { fill: ' + colors.bg + '; }');
    svg.push('    .gb-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .gb-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .gb-zero { stroke: ' + colors.nullLine + '; stroke-width: 1; stroke-dasharray: 3,3; }');
    svg.push('    .gb-ref { stroke: ' + colors.poolLine + '; stroke-width: 1.8; }');
    svg.push('    .gb-band { stroke: ' + colors.muted + '; stroke-width: 1.2; stroke-dasharray: 5,4; }');
    svg.push('    .gb-point { fill: ' + colors.box + '; stroke: ' + colors.bg + '; stroke-width: 1.2; }');
    svg.push('    .gb-line { stroke: ' + colors.line + '; stroke-width: 1; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" class="gb-bg" />');

    var title = opts.title || "Galbraith plot";
    svg.push('  <text x="' + marginLeft + '" y="22" class="gb-text" font-weight="600" font-size="14">' + esc(title) + '</text>');
    if (opts.subtitle) svg.push('  <text x="' + marginLeft + '" y="42" class="gb-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(opts.subtitle) + '</text>');

    if (effect != null) {
      svg.push('  <line x1="' + xCoord(0) + '" y1="' + yCoord(effect * 0) + '" x2="' + xCoord(xMax) + '" y2="' + yCoord(effect * xMax) + '" class="gb-ref" />');
      svg.push('  <line x1="' + xCoord(0) + '" y1="' + yCoord(effect * 0 + z) + '" x2="' + xCoord(xMax) + '" y2="' + yCoord(effect * xMax + z) + '" class="gb-band" />');
      svg.push('  <line x1="' + xCoord(0) + '" y1="' + yCoord(effect * 0 - z) + '" x2="' + xCoord(xMax) + '" y2="' + yCoord(effect * xMax - z) + '" class="gb-band" />');
    }
    svg.push('  <line x1="' + marginLeft + '" y1="' + yCoord(0) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + yCoord(0) + '" class="gb-zero" />');

    for (i = 0; i < data.length; i++) {
      var cx = xCoord(data[i].precision), cy = yCoord(data[i].standardised);
      svg.push('  <circle cx="' + cx + '" cy="' + cy + '" r="4.2" class="gb-point"><title>' + esc(data[i].label) + '</title></circle>');
      if (opts.pointLabels) {
        svg.push('  <text x="' + (cx + 7) + '" y="' + (cy - 5) + '" class="gb-text" font-size="' + (fontSize - 2) + '" fill="' + colors.muted + '">' + esc(data[i].label) + '</text>');
      }
    }

    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="gb-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="gb-axis" />');

    for (i = 0; i <= 4; i++) {
      var xv = (xMax / 4) * i, xx = xCoord(xv);
      svg.push('  <line x1="' + xx + '" y1="' + (marginTop + plotHeight) + '" x2="' + xx + '" y2="' + (marginTop + plotHeight + 5) + '" class="gb-axis" />');
      svg.push('  <text x="' + xx + '" y="' + (marginTop + plotHeight + 18) + '" class="gb-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(fmtNum(xv, 1)) + '</text>');
      var yv = yMin + ((yMax - yMin) / 4) * i, yy = yCoord(yv);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + yy + '" x2="' + marginLeft + '" y2="' + yy + '" class="gb-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (yy + 4) + '" class="gb-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtNum(yv, 1)) + '</text>');
    }
    var xLabel = opts.xLabel || "Precision (1/SE)";
    var yLabel = opts.yLabel || "Standardised effect (effect/SE)";
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 16) + '" class="gb-text" font-weight="600" font-size="' + fontSize + '" text-anchor="middle">' + esc(xLabel) + '</text>');
    var rotY = marginTop + plotHeight / 2;
    svg.push('  <text x="18" y="' + rotY + '" class="gb-text" font-weight="600" font-size="' + fontSize + '" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(yLabel) + '</text>');

    if (effect != null) {
      var legY = marginTop + 12;
      var legend = "Solid: pooled slope " + fmtNum(effect, decimals) + ". Dashed: " + Math.round(level * 100) + "% limits.";
      svg.push('  <text x="' + (width - 12) + '" y="' + legY + '" class="gb-text" font-size="' + (fontSize - 1.5) + '" fill="' + colors.muted + '" text-anchor="end">' + esc(legend) + '</text>');
    }

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 4b. BAUJAT DIAGNOSTIC PLOT: baujatSvg(points, opts)
   * ========================================================================= */

  /* points are {id, x, y} (or {id, contribution, influence}) from stored
   * ENGINE.baujat() output. x = contribution to overall heterogeneity Q;
   * y = influence on the pooled result. Pure renderer: never refits. */
  function baujatSvg(points, opts) {
    points = points || [];
    opts = opts || {};
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;
    var labelMap = opts.labelMap || {};
    var showLabels = opts.pointLabels !== false;

    var data = [], i, p;
    for (i = 0; i < points.length; i++) {
      p = points[i] || {};
      var xv = p.x != null ? Number(p.x) : Number(p.contribution);
      var yv = p.y != null ? Number(p.y) : Number(p.influence);
      if (!isFinite(xv) || !isFinite(yv)) continue;
      if (xv < 0) xv = 0;
      if (yv < 0) yv = 0;
      var lbl = String(p.label || labelMap[p.id] || p.id || ("Study " + (i + 1)));
      var shortLbl = lbl.length > 22 ? lbl.slice(0, 19) + "..." : lbl;
      data.push({ id: p.id, label: lbl, shortLabel: shortLbl, x: xv, y: yv });
    }

    var xMax = 0, yMax = 0;
    for (i = 0; i < data.length; i++) {
      if (data[i].x > xMax) xMax = data[i].x;
      if (data[i].y > yMax) yMax = data[i].y;
    }
    xMax = xMax > 0 ? xMax * 1.12 : 1;
    yMax = yMax > 0 ? yMax * 1.12 : 1;
    if (opts.xMax != null && isFinite(Number(opts.xMax)) && Number(opts.xMax) > 0) xMax = Number(opts.xMax);
    if (opts.yMax != null && isFinite(Number(opts.yMax)) && Number(opts.yMax) > 0) yMax = Number(opts.yMax);

    var width = opts.width || 680;
    var height = opts.height || 460;
    var marginLeft = 72, marginRight = 32;
    var marginTop = (opts.subtitle || opts.title) ? 64 : 44;
    var marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    function xCoord(v) { return marginLeft + (Math.max(0, Math.min(xMax, v)) / xMax) * plotWidth; }
    function yCoord(v) { return marginTop + (1 - Math.max(0, Math.min(yMax, v)) / yMax) * plotHeight; }
    function tickDigits(maxVal) {
      if (opts.decimals != null) return decimals;
      if (maxVal < 0.2) return 3;
      if (maxVal < 5) return 2;
      return 1;
    }

    var xTickDec = tickDigits(xMax);
    var yTickDec = tickDigits(yMax);

    var svg = [];
    svg.push('<svg class="smd-baujat-svg rmd-baujat-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .bj-bg { fill: ' + colors.bg + '; }');
    svg.push('    .bj-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .bj-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .bj-point { fill: ' + colors.box + '; stroke: ' + colors.bg + '; stroke-width: 1.2; }');
    svg.push('    .bj-label { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + Math.max(9, fontSize - 2) + 'px; fill: ' + colors.muted + '; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" class="bj-bg" />');

    var title = opts.title || "Baujat plot";
    svg.push('  <text x="' + marginLeft + '" y="22" class="bj-text" font-weight="600" font-size="14">' + esc(title) + '</text>');
    if (opts.subtitle) {
      svg.push('  <text x="' + marginLeft + '" y="42" class="bj-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(opts.subtitle) + '</text>');
    }

    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="bj-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="bj-axis" />');

    for (i = 0; i <= 4; i++) {
      var xv = (xMax / 4) * i, xx = xCoord(xv);
      svg.push('  <line x1="' + xx + '" y1="' + (marginTop + plotHeight) + '" x2="' + xx + '" y2="' + (marginTop + plotHeight + 5) + '" class="bj-axis" />');
      svg.push('  <text x="' + xx + '" y="' + (marginTop + plotHeight + 18) + '" class="bj-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(fmtNum(xv, xTickDec)) + '</text>');
      var yv = (yMax / 4) * i, yy = yCoord(yv);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + yy + '" x2="' + marginLeft + '" y2="' + yy + '" class="bj-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (yy + 4) + '" class="bj-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtNum(yv, yTickDec)) + '</text>');
    }

    for (i = 0; i < data.length; i++) {
      var cx = xCoord(data[i].x), cy = yCoord(data[i].y);
      var tip = data[i].label + " (Q contribution " + fmtNum(data[i].x, decimals) + ", influence " + fmtNum(data[i].y, decimals) + ")";
      svg.push('  <circle cx="' + cx + '" cy="' + cy + '" r="4.5" class="bj-point"><title>' + esc(tip) + '</title></circle>');
      if (showLabels) {
        var nearRight = cx > marginLeft + plotWidth * 0.74;
        var nearTop = cy < marginTop + 16;
        var lx = nearRight ? (cx - 7) : (cx + 7);
        var ly = nearTop ? (cy + 12) : (cy - 5);
        var anchor = nearRight ? "end" : "start";
        svg.push('  <text x="' + lx + '" y="' + ly + '" class="bj-label" text-anchor="' + anchor + '">' + esc(data[i].shortLabel) + '</text>');
      }
    }

    var xLabel = opts.xLabel || "Contribution to overall heterogeneity (Q)";
    var yLabel = opts.yLabel || "Influence on pooled result";
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 16) + '" class="bj-text" font-weight="600" font-size="' + fontSize + '" text-anchor="middle">' + esc(xLabel) + '</text>');
    var rotY = marginTop + plotHeight / 2;
    svg.push('  <text x="18" y="' + rotY + '" class="bj-text" font-weight="600" font-size="' + fontSize + '" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(yLabel) + '</text>');

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 5. RISK OF BIAS: robTrafficLightSvg and robSummarySvg
   * ========================================================================= */

  var ROB_TOOL_DEFS = {
    rob2: {
      id: "rob2",
      name: "RoB 2",
      domains: [
        { key: "d1", label: "Randomisation process", short: "D1" },
        { key: "d2", label: "Deviations from intended interventions", short: "D2" },
        { key: "d3", label: "Missing outcome data", short: "D3" },
        { key: "d4", label: "Measurement of the outcome", short: "D4" },
        { key: "d5", label: "Selection of the reported result", short: "D5" }
      ],
      overallKey: "overall",
      overallLabel: "Overall risk of bias"
    },
    robins_i: {
      id: "robins_i",
      name: "ROBINS-I",
      domains: [
        { key: "d1", label: "Confounding", short: "D1" },
        { key: "d2", label: "Selection of participants", short: "D2" },
        { key: "d3", label: "Classification of interventions", short: "D3" },
        { key: "d4", label: "Deviations from intended interventions", short: "D4" },
        { key: "d5", label: "Missing data", short: "D5" },
        { key: "d6", label: "Measurement of outcomes", short: "D6" },
        { key: "d7", label: "Selection of the reported result", short: "D7" }
      ],
      overallKey: "overall",
      overallLabel: "Overall risk of bias"
    },
    quadas2: {
      id: "quadas2",
      name: "QUADAS-2",
      domains: [
        { key: "patient_selection", label: "Patient selection", short: "D1" },
        { key: "index_test", label: "Index test", short: "D2" },
        { key: "reference_standard", label: "Reference standard", short: "D3" },
        { key: "flow_timing", label: "Flow and timing", short: "D4" }
      ],
      overallKey: "overall",
      overallLabel: "Overall risk of bias"
    }
  };

  /* Colour-blind safe Okabe-Ito / Cochrane palette and distinct symbols */
  var JUDGMENT_MAP = {
    low: { key: "low", label: "Low risk of bias", color: "#009E73", symbol: "+", textColor: "#ffffff" },
    some: { key: "some_concerns", label: "Some concerns", color: "#E69F00", symbol: "?", textColor: "#ffffff" },
    some_concerns: { key: "some_concerns", label: "Some concerns", color: "#E69F00", symbol: "?", textColor: "#ffffff" },
    moderate: { key: "moderate", label: "Moderate", color: "#E69F00", symbol: "?", textColor: "#ffffff" },
    unclear: { key: "unclear", label: "Unclear", color: "#E69F00", symbol: "?", textColor: "#ffffff" },
    high: { key: "high", label: "High risk of bias", color: "#D55E00", symbol: "-", textColor: "#ffffff" },
    serious: { key: "serious", label: "Serious", color: "#D55E00", symbol: "-", textColor: "#ffffff" },
    critical: { key: "critical", label: "Critical", color: "#D55E00", symbol: "-", textColor: "#ffffff" },
    no_information: { key: "no_information", label: "No information", color: "#56B4E9", symbol: "!", textColor: "#ffffff" },
    unknown: { key: "no_information", label: "No information", color: "#56B4E9", symbol: "!", textColor: "#ffffff" }
  };

  function getJudgmentSpec(raw) {
    if (!raw) return JUDGMENT_MAP.no_information;
    var norm = String(raw).toLowerCase().replace(/[\s-]+/g, "_");
    return JUDGMENT_MAP[norm] || JUDGMENT_MAP.no_information;
  }

  function resolveTool(tool) {
    if (typeof tool === "string") {
      return ROB_TOOL_DEFS[tool] || ROB_TOOL_DEFS.rob2;
    }
    if (tool && tool.domains) {
      return tool;
    }
    return ROB_TOOL_DEFS.rob2;
  }

  function normalizeAssessments(assessments, toolDef) {
    var list = [];
    if (!assessments) return list;
    if (Array.isArray(assessments)) {
      list = assessments;
    } else if (assessments.assessments && Array.isArray(assessments.assessments)) {
      list = assessments.assessments;
    } else if (typeof assessments === "object") {
      for (var k in assessments) {
        if (Object.prototype.hasOwnProperty.call(assessments, k)) {
          var item = assessments[k] || {};
          if (!item.id && !item.studyId) item.studyId = k;
          list.push(item);
        }
      }
    }

    var result = [];
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      var studyLabel = a.studyLabel || a.label || a.study || a.studyId || a.id || ("Study " + (i + 1));
      var domainMap = {};

      var dSource = null;
      if (a.consensus && a.consensus.domains) dSource = a.consensus.domains;
      else if (a.self && a.self.domains) dSource = a.self.domains;
      else if (a.domains) dSource = a.domains;

      if (Array.isArray(dSource)) {
        for (var d = 0; d < dSource.length; d++) {
          var entry = dSource[d];
          if (entry && entry.key) {
            domainMap[entry.key] = entry.judgment || entry.value;
          }
        }
      } else if (dSource && typeof dSource === "object") {
        for (var dk in dSource) {
          if (Object.prototype.hasOwnProperty.call(dSource, dk)) {
            domainMap[dk] = dSource[dk];
          }
        }
      }

      var overallVal = (a.consensus && a.consensus.overall) || a.overall || (a.self && a.self.overall);
      if (!overallVal) {
        // Compute overall from domain map if missing
        var highFound = false;
        var concernsCount = 0;
        for (var domIdx = 0; domIdx < toolDef.domains.length; domIdx++) {
          var jKey = domainMap[toolDef.domains[domIdx].key];
          var spec = getJudgmentSpec(jKey);
          if (spec.key === "high" || spec.key === "serious" || spec.key === "critical") highFound = true;
          if (spec.key === "some_concerns" || spec.key === "moderate") concernsCount++;
        }
        if (highFound || concernsCount >= 2) overallVal = "high";
        else if (concernsCount === 1) overallVal = "some_concerns";
        else overallVal = "low";
      }

      result.push({
        studyId: a.studyId || a.id || ("s" + (i + 1)),
        label: studyLabel,
        weight: a.weight != null ? Number(a.weight) : 1,
        domains: domainMap,
        overall: overallVal
      });
    }
    return result;
  }

  /* 3A. Traffic-light grid: robTrafficLightSvg(assessments, tool, opts) */
  function robTrafficLightSvg(assessments, tool, opts) {
    opts = opts || {};
    var toolDef = resolveTool(tool);
    var studies = normalizeAssessments(assessments, toolDef);

    var themeName = opts.theme === "dark" ? "dark" : "light";
    var isDark = themeName === "dark";

    var colors = isDark ? {
      bg: opts.transparentBg ? "none" : "#0f172a",
      text: "#f1f5f9",
      muted: "#94a3b8",
      line: "#334155",
      headerBg: "#1e293b",
      altRow: "#16222f"
    } : {
      bg: opts.transparentBg ? "none" : "#ffffff",
      text: "#12202a",
      muted: "#64748b",
      line: "#e2e8f0",
      headerBg: "#f8fafc",
      altRow: "#fcfdfe"
    };

    var maxStudyChars = 0;
    for (var sIdx = 0; sIdx < studies.length; sIdx++) {
      var sl = String((studies[sIdx] && studies[sIdx].label) || "");
      if (sl.length > maxStudyChars) maxStudyChars = sl.length;
    }
    var colStudyWidth = opts.colStudyWidth || Math.max(190, Math.min(250, Math.round(maxStudyChars * 7.2) + 28));
    var colDomainWidth = opts.colDomainWidth || 42;
    var rowHeight = opts.rowHeight || 34;
    var headerHeight = 50;

    var numCols = toolDef.domains.length + 1; // domains + overall
    var totalWidth = opts.width || Math.max(590, colStudyWidth + (numCols * colDomainWidth) + 30);

    var legendHeight = 118 + (toolDef.domains.length * 16);
    var gridHeight = headerHeight + (studies.length * rowHeight);
    var totalHeight = opts.height || (gridHeight + legendHeight + 25);

    var svg = [];
    svg.push('<svg class="smd-rob-traffic-svg" viewBox="0 0 ' + totalWidth + ' ' + totalHeight + '" width="' + totalWidth + '" height="' + totalHeight + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .rt-bg { fill: ' + colors.bg + '; }');
    svg.push('    .rt-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 12px; fill: ' + colors.text + '; }');
    svg.push('    .rt-hdr { font-weight: 600; font-size: 11.5px; fill: ' + colors.muted + '; }');
    svg.push('    .rt-bold { font-weight: 600; }');
    svg.push('    .rt-line { stroke: ' + colors.line + '; stroke-width: 1; }');
    svg.push('  </style>');

    if (colors.bg !== "none") {
      svg.push('  <rect width="100%" height="100%" class="rt-bg" />');
    }

    // Header Background
    svg.push('  <rect x="15" y="10" width="' + (totalWidth - 30) + '" height="' + (headerHeight - 10) + '" fill="' + colors.headerBg + '" rx="3" />');
    svg.push('  <text x="25" y="34" class="rt-hdr">Study</text>');

    // Domain Column Headers
    var c;
    for (c = 0; c < toolDef.domains.length; c++) {
      var d = toolDef.domains[c];
      var cx = colStudyWidth + (c * colDomainWidth) + (colDomainWidth / 2);
      var shortLabel = d.short || ("D" + (c + 1));
      svg.push('  <text x="' + cx + '" y="34" class="rt-hdr" text-anchor="middle">' + esc(shortLabel) + '</text>');
    }
    // Overall Column Header
    var ovX = colStudyWidth + (toolDef.domains.length * colDomainWidth) + (colDomainWidth / 2);
    svg.push('  <text x="' + ovX + '" y="34" class="rt-hdr" text-anchor="middle">Overall</text>');
    svg.push('  <line x1="15" y1="' + headerHeight + '" x2="' + (totalWidth - 15) + '" y2="' + headerHeight + '" class="rt-line" />');

    // Study Rows
    for (var r = 0; r < studies.length; r++) {
      var study = studies[r];
      var rowY = headerHeight + (r * rowHeight);

      if (r % 2 === 1) {
        svg.push('  <rect x="15" y="' + rowY + '" width="' + (totalWidth - 30) + '" height="' + rowHeight + '" fill="' + colors.altRow + '" />');
      }

      var sLbl = String(study.label || "");
      if (sLbl.length > 32) sLbl = sLbl.slice(0, 29) + "...";
      svg.push('  <text x="25" y="' + (rowY + rowHeight / 2 + 4) + '" class="rt-text rt-bold">' + esc(sLbl) + '</text>');

      // Domain Circles
      for (c = 0; c < toolDef.domains.length; c++) {
        var dKey = toolDef.domains[c].key;
        var rawJ = study.domains[dKey];
        var spec = getJudgmentSpec(rawJ);
        var cellX = colStudyWidth + (c * colDomainWidth) + (colDomainWidth / 2);
        var cellY = rowY + (rowHeight / 2);

        svg.push('  <circle cx="' + cellX + '" cy="' + cellY + '" r="10.5" fill="' + spec.color + '" />');
        svg.push('  <text x="' + cellX + '" y="' + (cellY + 4) + '" text-anchor="middle" font-weight="bold" font-size="12" fill="' + spec.textColor + '">' + esc(spec.symbol) + '</text>');
      }

      // Overall Circle
      var ovSpec = getJudgmentSpec(study.overall);
      var ovCellX = colStudyWidth + (toolDef.domains.length * colDomainWidth) + (colDomainWidth / 2);
      var ovCellY = rowY + (rowHeight / 2);
      svg.push('  <circle cx="' + ovCellX + '" cy="' + ovCellY + '" r="10.5" fill="' + ovSpec.color + '" />');
      svg.push('  <text x="' + ovCellX + '" y="' + (ovCellY + 4) + '" text-anchor="middle" font-weight="bold" font-size="12" fill="' + ovSpec.textColor + '">' + esc(ovSpec.symbol) + '</text>');

      svg.push('  <line x1="15" y1="' + (rowY + rowHeight) + '" x2="' + (totalWidth - 15) + '" y2="' + (rowY + rowHeight) + '" class="rt-line" />');
    }

    // Legend
    var legY = gridHeight + 28;
    svg.push('  <line x1="15" y1="' + (legY - 14) + '" x2="' + (totalWidth - 15) + '" y2="' + (legY - 14) + '" class="rt-line" stroke-width="1.2" />');
    svg.push('  <text x="25" y="' + legY + '" class="rt-text rt-bold">Domains:</text>');

    var domY = legY + 16;
    for (c = 0; c < toolDef.domains.length; c++) {
      var dom = toolDef.domains[c];
      var sLbl = dom.short || ("D" + (c + 1));
      svg.push('  <text x="25" y="' + domY + '" class="rt-text" font-size="11"><tspan font-weight="600">' + esc(sLbl) + ':</tspan> ' + esc(dom.label) + '</text>');
      domY += 16;
    }

    // Judgments Key
    domY += 10;
    svg.push('  <text x="25" y="' + domY + '" class="rt-text rt-bold">Judgments:</text>');
    domY += 16;

    var keyItems = [
      { spec: JUDGMENT_MAP.low, text: "Low risk of bias" },
      { spec: JUDGMENT_MAP.some_concerns, text: "Some concerns" },
      { spec: JUDGMENT_MAP.high, text: "High risk of bias" },
      { spec: JUDGMENT_MAP.no_information, text: "No information" }
    ];

    var itemX = 25;
    for (var k = 0; k < keyItems.length; k++) {
      var item = keyItems[k];
      svg.push('  <circle cx="' + (itemX + 6) + '" cy="' + (domY - 4) + '" r="6.5" fill="' + item.spec.color + '" />');
      svg.push('  <text x="' + (itemX + 6) + '" y="' + (domY - 1) + '" text-anchor="middle" font-weight="bold" font-size="8.5" fill="' + item.spec.textColor + '">' + esc(item.spec.symbol) + '</text>');
      svg.push('  <text x="' + (itemX + 18) + '" y="' + domY + '" class="rt-text" font-size="11">' + esc(item.text) + '</text>');
      itemX += 135;
    }

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* 3B. Summary bars: robSummarySvg(assessments, tool, opts) */
  function robSummarySvg(assessments, tool, opts) {
    opts = opts || {};
    var toolDef = resolveTool(tool);
    var studies = normalizeAssessments(assessments, toolDef);

    var themeName = opts.theme === "dark" ? "dark" : "light";
    var isDark = themeName === "dark";

    var colors = isDark ? {
      bg: opts.transparentBg ? "none" : "#0f172a",
      text: "#f1f5f9",
      muted: "#94a3b8",
      line: "#334155",
      axis: "#64748b"
    } : {
      bg: opts.transparentBg ? "none" : "#ffffff",
      text: "#12202a",
      muted: "#64748b",
      line: "#e2e8f0",
      axis: "#475569"
    };

    var width = opts.width || 720;
    var rowHeight = opts.rowHeight || 38;
    var labelWidth = opts.labelWidth || 220;
    var barWidth = width - labelWidth - 60;
    var topPadding = 45;

    var allDomains = [];
    for (var d = 0; d < toolDef.domains.length; d++) {
      allDomains.push({ key: toolDef.domains[d].key, label: toolDef.domains[d].label });
    }
    allDomains.push({ key: "overall", label: toolDef.overallLabel || "Overall risk of bias" });

    var totalHeight = opts.height || (topPadding + (allDomains.length * rowHeight) + 85);

    var svg = [];
    svg.push('<svg class="smd-rob-summary-svg" viewBox="0 0 ' + width + ' ' + totalHeight + '" width="' + width + '" height="' + totalHeight + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .rs-bg { fill: ' + colors.bg + '; }');
    svg.push('    .rs-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 12px; fill: ' + colors.text + '; }');
    svg.push('    .rs-bold { font-weight: 600; }');
    svg.push('    .rs-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .rs-grid { stroke: ' + colors.line + '; stroke-width: 1; stroke-dasharray: 2,3; }');
    svg.push('  </style>');

    if (colors.bg !== "none") {
      svg.push('  <rect width="100%" height="100%" class="rs-bg" />');
    }

    // Title
    var title = opts.title || "Risk of Bias Summary";
    svg.push('  <text x="' + (width / 2) + '" y="24" class="rs-text rs-bold" font-size="14" text-anchor="middle">' + esc(title) + '</text>');

    var barStartX = labelWidth + 20;

    // Render each domain's stacked bar
    for (var i = 0; i < allDomains.length; i++) {
      var dom = allDomains[i];
      var y = topPadding + (i * rowHeight);

      // Domain label
      svg.push('  <text x="' + (barStartX - 10) + '" y="' + (y + 16) + '" class="rs-text" text-anchor="end" font-size="11.5">' + esc(dom.label) + '</text>');

      // Calculate totals per judgment category
      var wLow = 0, wSome = 0, wHigh = 0, wNoInfo = 0, wTotal = 0;
      for (var s = 0; s < studies.length; s++) {
        var study = studies[s];
        var weight = study.weight || 1;
        var jVal = (dom.key === "overall") ? study.overall : study.domains[dom.key];
        var spec = getJudgmentSpec(jVal);

        if (spec.key === "low") wLow += weight;
        else if (spec.key === "some_concerns" || spec.key === "moderate" || spec.key === "unclear") wSome += weight;
        else if (spec.key === "high" || spec.key === "serious" || spec.key === "critical") wHigh += weight;
        else wNoInfo += weight;
        wTotal += weight;
      }
      if (wTotal <= 0) wTotal = 1;

      var pLow = wLow / wTotal;
      var pSome = wSome / wTotal;
      var pHigh = wHigh / wTotal;
      var pNoInfo = wNoInfo / wTotal;

      var segments = [
        { pct: pLow, color: JUDGMENT_MAP.low.color, textColor: "#ffffff" },
        { pct: pSome, color: JUDGMENT_MAP.some_concerns.color, textColor: "#ffffff" },
        { pct: pHigh, color: JUDGMENT_MAP.high.color, textColor: "#ffffff" },
        { pct: pNoInfo, color: JUDGMENT_MAP.no_information.color, textColor: "#ffffff" }
      ];

      var curX = barStartX;
      var bH = 22;
      for (var segIdx = 0; segIdx < segments.length; segIdx++) {
        var seg = segments[segIdx];
        if (seg.pct > 0) {
          var segW = seg.pct * barWidth;
          svg.push('  <rect x="' + curX + '" y="' + y + '" width="' + segW + '" height="' + bH + '" fill="' + seg.color + '" />');
          if (segW >= 24) {
            var pctText = (seg.pct * 100).toFixed(0) + "%";
            svg.push('  <text x="' + (curX + segW / 2) + '" y="' + (y + 15) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="' + seg.textColor + '">' + pctText + '</text>');
          }
          curX += segW;
        }
      }
    }

    // X-Axis at bottom of bars
    var axisY = topPadding + (allDomains.length * rowHeight) + 4;
    svg.push('  <line x1="' + barStartX + '" y1="' + axisY + '" x2="' + (barStartX + barWidth) + '" y2="' + axisY + '" class="rs-axis" />');

    // Ticks at 0%, 25%, 50%, 75%, 100%
    var pTicks = [0, 0.25, 0.5, 0.75, 1.0];
    for (var ti = 0; ti < pTicks.length; ti++) {
      var ptVal = pTicks[ti];
      var tx = barStartX + ptVal * barWidth;
      svg.push('  <line x1="' + tx + '" y1="' + axisY + '" x2="' + tx + '" y2="' + (axisY + 4) + '" class="rs-axis" />');
      svg.push('  <text x="' + tx + '" y="' + (axisY + 16) + '" class="rs-text" font-size="10.5" text-anchor="middle">' + (ptVal * 100).toFixed(0) + '%</text>');
    }

    // Legend at bottom
    var legY = axisY + 36;
    var keyItems = [
      { color: JUDGMENT_MAP.low.color, text: "Low risk of bias" },
      { color: JUDGMENT_MAP.some_concerns.color, text: "Some concerns" },
      { color: JUDGMENT_MAP.high.color, text: "High risk of bias" },
      { color: JUDGMENT_MAP.no_information.color, text: "No information" }
    ];

    var itemX = barStartX;
    for (var k = 0; k < keyItems.length; k++) {
      var item = keyItems[k];
      svg.push('  <rect x="' + itemX + '" y="' + (legY - 10) + '" width="' + 12 + '" height="' + 12 + '" fill="' + item.color + '" rx="2" />');
      svg.push('  <text x="' + (itemX + 18) + '" y="' + legY + '" class="rs-text" font-size="11">' + esc(item.text) + '</text>');
      itemX += 125;
    }

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 6. CHARACTERISTICS TABLE: characteristicsTable(studies, fields)
   * ========================================================================= */

  /* RFC 4180 CSV cell escaping */
  function escapeCsvCell(val) {
    if (val == null) return "";
    var s = String(val);
    if (s.indexOf('"') !== -1 || s.indexOf(',') !== -1 || s.indexOf('\n') !== -1 || s.indexOf('\r') !== -1) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function characteristicsTable(studies, fields) {
    studies = studies || [];

    // Normalize columns
    var columns = [];
    if (fields && fields.length) {
      for (var f = 0; f < fields.length; f++) {
        var item = fields[f];
        if (typeof item === "string") {
          var lbl = item.charAt(0).toUpperCase() + item.slice(1);
          columns.push({ key: item, label: lbl });
        } else if (item && item.key) {
          columns.push({ key: item.key, label: item.label || item.key });
        }
      }
    } else {
      // Default standard characteristics fields
      columns = [
        { key: "study", label: "Study" },
        { key: "year", label: "Year" },
        { key: "design", label: "Design" },
        { key: "participants", label: "Participants" },
        { key: "intervention", label: "Intervention" },
        { key: "control", label: "Control" },
        { key: "outcome", label: "Outcome" }
      ];
    }

    // Normalize rows
    var rows = [];
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      var row = {};
      for (var c = 0; c < columns.length; c++) {
        var colKey = columns[c].key;
        var val = "";
        if (s[colKey] !== undefined && s[colKey] !== null) {
          val = s[colKey];
        } else if (s.inputs && s.inputs[colKey] !== undefined && s.inputs[colKey] !== null) {
          val = s.inputs[colKey];
        } else if (s.values && s.values[colKey] !== undefined && s.values[colKey] !== null) {
          val = s.values[colKey];
        } else if (colKey === "study") {
          val = s.label || s.name || s.id || ("Study " + (i + 1));
        }
        row[colKey] = val;
      }
      rows.push(row);
    }

    function toCsv() {
      var lines = [];
      // Header line
      var headerRow = [];
      for (var hc = 0; hc < columns.length; hc++) {
        headerRow.push(escapeCsvCell(columns[hc].label));
      }
      lines.push(headerRow.join(","));

      // Data lines
      for (var r = 0; r < rows.length; r++) {
        var dataRow = [];
        for (var dc = 0; dc < columns.length; dc++) {
          var k = columns[dc].key;
          dataRow.push(escapeCsvCell(rows[r][k]));
        }
        lines.push(dataRow.join(","));
      }
      return lines.join("\r\n");
    }

    return {
      columns: columns,
      rows: rows,
      toCsv: toCsv
    };
  }

  /* =========================================================================
   * 7. KAPLAN-MEIER SURVIVAL CURVE WITH NUMBERS AT RISK: kmSvg(km, opts)
   * ========================================================================= */

  function kmRiskAtTime(group, T) {
    var n = Number(group && group.n) || 0;
    var steps = (group && group.steps) || [];
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].t < T) n -= (steps[i].events || 0) + (steps[i].censored || 0);
    }
    return Math.max(0, n);
  }

  function kmSvg(km, opts) {
    km = km || {};
    opts = opts || {};
    var groups = km.groups || [];
    var isDark = opts.theme === "dark";
    var colors = isDark ? {
      bg: opts.transparentBg ? "none" : "#0f172a",
      text: "#f1f5f9",
      muted: "#94a3b8",
      grid: "#1e293b",
      axis: "#64748b",
      series: ["#2dd4bf", "#fbbf24", "#fb7185", "#93c5fd"]
    } : {
      bg: opts.transparentBg ? "none" : "#ffffff",
      text: "#12202a",
      muted: "#64748b",
      grid: "#e2e8f0",
      axis: "#475569",
      series: ["#111c44", "#0f766e", "#b45309", "#be123c"]
    };

    var maxT = 0;
    var i, s;
    for (i = 0; i < groups.length; i++) {
      var steps = groups[i].steps || [];
      for (s = 0; s < steps.length; s++) {
        if (steps[s].t > maxT) maxT = steps[s].t;
      }
    }
    if (!(maxT > 0)) maxT = 1;

    var width = opts.width || 720;
    var marginLeft = 140;
    var marginRight = 34;
    var title = opts.title || "Kaplan-Meier Survival Curve";
    var subtitle = opts.subtitle || "";
    if (!subtitle && opts.logRank && opts.logRank.ok && opts.logRank.p != null) {
      var lrP = Number(opts.logRank.p);
      var pText = isFinite(lrP) ? (lrP < 0.001 ? "p < 0.001" : "p = " + lrP.toFixed(lrP < 0.01 ? 3 : 2)) : "";
      if (pText) {
        subtitle = "Log-rank chi-square = " + fmtNum(opts.logRank.chi2, 2) + ", df = " + (opts.logRank.df || 1) + ", " + pText;
      }
    }
    var marginTop = subtitle ? 64 : 48;
    var plotHeight = 250;
    var plotWidth = width - marginLeft - marginRight;
    var plotBottom = marginTop + plotHeight;
    var riskHeaderY = plotBottom + 56;
    var riskRowHeight = 20;
    var height = riskHeaderY + (Math.max(1, groups.length) * riskRowHeight) + 22;

    function xCoord(t) {
      return marginLeft + Math.max(0, Math.min(1, t / maxT)) * plotWidth;
    }
    function yCoord(surv) {
      return plotBottom - Math.max(0, Math.min(1, surv)) * plotHeight;
    }
    function groupDisplayName(grp, idx) {
      var raw = grp && grp.name != null ? String(grp.name) : ("Group " + (idx + 1));
      if (opts.groupLabels && opts.groupLabels[raw]) return String(opts.groupLabels[raw]);
      return raw;
    }

    var svg = [];
    svg.push('<svg class="smd-km-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .km-bg { fill: ' + colors.bg + '; }');
    svg.push('    .km-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 11.5px; fill: ' + colors.text + '; }');
    svg.push('    .km-muted { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 11px; fill: ' + colors.muted + '; }');
    svg.push('    .km-mono { font-family: ui-monospace, "SF Mono", "Roboto Mono", Menlo, Monaco, Consolas, monospace; font-size: 11px; fill: ' + colors.text + '; }');
    svg.push('    .km-grid { stroke: ' + colors.grid + '; stroke-width: 1; }');
    svg.push('    .km-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('  </style>');

    if (colors.bg !== "none") {
      svg.push('  <rect width="100%" height="100%" class="km-bg" />');
    }

    svg.push('  <text x="' + (width / 2) + '" y="24" class="km-text" font-weight="700" font-size="14" text-anchor="middle">' + esc(title) + '</text>');
    if (subtitle) {
      svg.push('  <text x="' + (width / 2) + '" y="42" class="km-muted" text-anchor="middle">' + esc(subtitle) + '</text>');
    }

    // Horizontal grid & Y-axis ticks
    var yTicks = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
    for (var yi = 0; yi < yTicks.length; yi++) {
      var yv = yTicks[yi];
      var yy = yCoord(yv);
      if (yv > 0) {
        svg.push('  <line x1="' + marginLeft + '" y1="' + yy.toFixed(1) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + yy.toFixed(1) + '" class="km-grid" />');
      }
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + yy.toFixed(1) + '" x2="' + marginLeft + '" y2="' + yy.toFixed(1) + '" class="km-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (yy + 4).toFixed(1) + '" class="km-mono" text-anchor="end">' + yv.toFixed(1) + '</text>');
    }
    var yLabelY = marginTop + plotHeight / 2;
    svg.push('  <text x="' + (marginLeft - 42) + '" y="' + yLabelY.toFixed(1) + '" class="km-text" font-weight="600" text-anchor="middle" transform="rotate(-90 ' + (marginLeft - 42) + ' ' + yLabelY.toFixed(1) + ')">Survival probability</text>');

    // Axes
    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + plotBottom + '" class="km-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + plotBottom + '" x2="' + (marginLeft + plotWidth) + '" y2="' + plotBottom + '" class="km-axis" />');

    // X-axis ticks (5 evenly spaced)
    var fracTicks = [0, 0.25, 0.5, 0.75, 1.0];
    for (var ti = 0; ti < fracTicks.length; ti++) {
      var tVal = fracTicks[ti] * maxT;
      var tx = xCoord(tVal);
      svg.push('  <line x1="' + tx.toFixed(1) + '" y1="' + plotBottom + '" x2="' + tx.toFixed(1) + '" y2="' + (plotBottom + 5) + '" class="km-axis" />');
      svg.push('  <text x="' + tx.toFixed(1) + '" y="' + (plotBottom + 18) + '" class="km-mono" text-anchor="middle">' + Math.round(tVal) + '</text>');
    }
    var timeLabel = opts.timeLabel || "Follow-up time";
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (plotBottom + 36) + '" class="km-text" font-weight="600" text-anchor="middle">' + esc(timeLabel) + '</text>');

    // Survival step curves & censoring ticks
    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      var col = colors.series[g % colors.series.length];
      var gSteps = grp.steps || [];
      var d = "M " + xCoord(0).toFixed(1) + " " + yCoord(1).toFixed(1);
      for (var si = 0; si < gSteps.length; si++) {
        d += " H " + xCoord(gSteps[si].t).toFixed(1) + " V " + yCoord(gSteps[si].survival).toFixed(1);
      }
      svg.push('  <path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2.2" />');
      for (var ci = 0; ci < gSteps.length; ci++) {
        if (gSteps[ci].censored > 0) {
          var cx = xCoord(gSteps[ci].t);
          var cy = yCoord(gSteps[ci].survival);
          svg.push('  <line x1="' + cx.toFixed(1) + '" y1="' + (cy - 4).toFixed(1) + '" x2="' + cx.toFixed(1) + '" y2="' + (cy + 4).toFixed(1) + '" stroke="' + col + '" stroke-width="1.6" />');
        }
      }
    }

    // Place legend in bottom-left when all curves remain high (>= 0.42), otherwise top-right
    if (groups.length) {
      var minSurv = 1;
      for (var ms = 0; ms < groups.length; ms++) {
        var msSteps = groups[ms].steps || [];
        for (var msi = 0; msi < msSteps.length; msi++) {
          if (msSteps[msi].survival < minSurv) minSurv = msSteps[msi].survival;
        }
      }
      var legLines = [];
      var maxLegLen = 0;
      for (var lg = 0; lg < groups.length; lg++) {
        var lName = groupDisplayName(groups[lg], lg);
        var lText = lName + " (n=" + (groups[lg].n || 0) + ", " + (groups[lg].nEvents || 0) + " ev)";
        if (lText.length > 44) lText = lText.slice(0, 41) + "...";
        if (lText.length > maxLegLen) maxLegLen = lText.length;
        legLines.push(lText);
      }
      var legW = Math.min(plotWidth - 16, Math.max(204, Math.round(46 + maxLegLen * 6.2)));
      var legH = groups.length * 18 + 10;
      var placeBottomLeft = minSurv >= 0.42 && (plotHeight - legH - 20) > 40;
      var legX = placeBottomLeft ? (marginLeft + 12) : (marginLeft + plotWidth - legW - 6);
      var legY = placeBottomLeft ? (plotBottom - legH - 10) : (marginTop + 10);
      svg.push('  <rect x="' + legX + '" y="' + legY + '" width="' + legW + '" height="' + legH + '" rx="4" fill="' + (isDark ? "#0f172a" : "#ffffff") + '" fill-opacity="0.92" stroke="' + colors.grid + '" stroke-width="1" />');
      for (var lg2 = 0; lg2 < groups.length; lg2++) {
        var lCol = colors.series[lg2 % colors.series.length];
        var ly = legY + 15 + lg2 * 18;
        svg.push('  <line x1="' + (legX + 10) + '" y1="' + (ly - 4) + '" x2="' + (legX + 28) + '" y2="' + (ly - 4) + '" stroke="' + lCol + '" stroke-width="2.4" />');
        svg.push('  <text x="' + (legX + 34) + '" y="' + ly + '" class="km-text" font-size="10.5">' + esc(legLines[lg2]) + '</text>');
      }
    }

    // Numbers at risk table aligned under X-axis ticks
    svg.push('  <line x1="16" y1="' + (riskHeaderY - 14) + '" x2="' + (width - 16) + '" y2="' + (riskHeaderY - 14) + '" class="km-grid" />');
    svg.push('  <text x="16" y="' + riskHeaderY + '" class="km-text" font-weight="700" font-size="11">Number at risk</text>');
    for (var rg = 0; rg < groups.length; rg++) {
      var rGrp = groups[rg];
      var ry = riskHeaderY + (rg + 1) * riskRowHeight;
      var rLbl = groupDisplayName(rGrp, rg);
      if (rLbl.length > 18) rLbl = rLbl.slice(0, 15) + "...";
      svg.push('  <text x="16" y="' + ry + '" class="km-text" font-weight="600" font-size="11" fill="' + colors.series[rg % colors.series.length] + '">' + esc(rLbl) + '</text>');
      for (var rt = 0; rt < fracTicks.length; rt++) {
        var rtVal = maxT >= 10 ? Math.round(fracTicks[rt] * maxT) : (fracTicks[rt] * maxT);
        var rx = xCoord(fracTicks[rt] * maxT);
        svg.push('  <text x="' + rx.toFixed(1) + '" y="' + ry + '" class="km-mono" text-anchor="middle">' + kmRiskAtTime(rGrp, rtVal) + '</text>');
      }
    }

    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 8. REGRESSION DIAGNOSTICS AND COEFFICIENT FORESTS
   * ========================================================================= */

  /* Acklam inverse standard-normal CDF, same coefficients as the stats engine. */
  function invNorm(p) {
    var a = [-39.69683028665376, 220.9460984245205, -275.9285104469687,
      138.3577518672690, -30.66479806614716, 2.506628277459239];
    var b = [-54.47609879822406, 161.5858368580409, -155.6989798598866,
      66.80131188771972, -13.28068155288572];
    var c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838,
      -2.549732539343734, 4.374664141464968, 2.938163982698783];
    var d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996,
      3.754408661907416];
    if (p <= 0 || p >= 1) return NaN;
    var q, r;
    if (p < 0.02425) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > 1 - 0.02425) {
      q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    q = p - 0.5;
    r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  /* R ppoints() positions used by qqnorm(): (i - a) / (n + 1 - 2a). */
  function qqPosition(i, n) {
    var a = n > 10 ? 0.375 : 0.5;
    return (i + 1 - a) / (n + 1 - 2 * a);
  }

  /* R quantile(type = 7): linear interpolation between order statistics. */
  function quantileSorted(sorted, p) {
    var n = sorted.length;
    if (!n) return NaN;
    if (n === 1) return sorted[0];
    var h = (n - 1) * p;
    var lo = Math.floor(h);
    var frac = h - lo;
    if (lo + 1 >= n) return sorted[n - 1];
    return sorted[lo] + frac * (sorted[lo + 1] - sorted[lo]);
  }

  function residualSvg(model, opts) {
    model = model || {};
    opts = opts || {};
    var fitted = model.fitted || [];
    var residuals = model.residuals || [];
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;

    var pts = [], i;
    for (i = 0; i < fitted.length && i < residuals.length; i++) {
      var fx = Number(fitted[i]), ry = Number(residuals[i]);
      if (isFinite(fx) && isFinite(ry)) pts.push({ x: fx, y: ry });
    }

    var width = opts.width || 640;
    var height = opts.height || 400;
    var marginLeft = 68, marginRight = 28;
    var marginTop = opts.subtitle ? 64 : 46;
    var marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    var xMin = 0, xMax = 1, yMin = 0, yMax = 1;
    if (pts.length) {
      xMin = xMax = pts[0].x;
      yMin = yMax = pts[0].y;
      for (i = 0; i < pts.length; i++) {
        if (pts[i].x < xMin) xMin = pts[i].x;
        if (pts[i].x > xMax) xMax = pts[i].x;
        if (pts[i].y < yMin) yMin = pts[i].y;
        if (pts[i].y > yMax) yMax = pts[i].y;
      }
    }
    if (yMin > 0) yMin = 0;
    if (yMax < 0) yMax = 0;
    var xPad = Math.max((xMax - xMin) * 0.05, Math.abs(xMax - xMin) === 0 ? 0.5 : 0);
    var yPad = Math.max((yMax - yMin) * 0.08, 0.05);
    xMin -= xPad; xMax += xPad;
    yMin -= yPad; yMax += yPad;
    if (!(xMax > xMin)) xMax = xMin + 1;
    if (!(yMax > yMin)) yMax = yMin + 1;

    function xCoord(v) { return marginLeft + ((v - xMin) / (xMax - xMin)) * plotWidth; }
    function yCoord(v) { return marginTop + (1 - (v - yMin) / (yMax - yMin)) * plotHeight; }

    var svg = [];
    svg.push('<svg class="smd-residual-svg rmd-residual-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .rs-bg { fill: ' + colors.bg + '; }');
    svg.push('    .rs-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .rs-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .rs-zero { stroke: ' + colors.nullLine + '; stroke-width: 1.1; stroke-dasharray: 4,3; }');
    svg.push('    .rs-point { fill: ' + (opts.pointColor || colors.box) + '; fill-opacity: 0.62; stroke: none; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" class="rs-bg" />');

    var title = opts.title || "Residuals vs fitted values";
    svg.push('  <text x="' + marginLeft + '" y="22" class="rs-text" font-weight="600" font-size="14">' + esc(title) + '</text>');
    if (opts.subtitle) svg.push('  <text x="' + marginLeft + '" y="42" class="rs-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(opts.subtitle) + '</text>');

    for (i = 0; i <= 4; i++) {
      var xv = xMin + ((xMax - xMin) / 4) * i;
      var xx = xCoord(xv);
      svg.push('  <line x1="' + xx.toFixed(1) + '" y1="' + (marginTop + plotHeight) + '" x2="' + xx.toFixed(1) + '" y2="' + (marginTop + plotHeight + 5) + '" class="rs-axis" />');
      svg.push('  <text x="' + xx.toFixed(1) + '" y="' + (marginTop + plotHeight + 18) + '" class="rs-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(fmtNum(xv, decimals)) + '</text>');
      var yv = yMin + ((yMax - yMin) / 4) * i;
      var yy = yCoord(yv);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + yy.toFixed(1) + '" x2="' + marginLeft + '" y2="' + yy.toFixed(1) + '" class="rs-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (yy + 4).toFixed(1) + '" class="rs-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtNum(yv, decimals)) + '</text>');
    }

    svg.push('  <line x1="' + marginLeft + '" y1="' + yCoord(0).toFixed(1) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + yCoord(0).toFixed(1) + '" class="rs-zero" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="rs-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="rs-axis" />');

    for (i = 0; i < pts.length; i++) {
      svg.push('  <circle cx="' + xCoord(pts[i].x).toFixed(1) + '" cy="' + yCoord(pts[i].y).toFixed(1) + '" r="2.6" class="rs-point" />');
    }

    var xLabel = opts.xLabel || "Fitted value";
    var yLabel = opts.yLabel || "Residual";
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 16) + '" class="rs-text" font-weight="600" text-anchor="middle">' + esc(xLabel) + '</text>');
    var rotY = marginTop + plotHeight / 2;
    svg.push('  <text x="18" y="' + rotY + '" class="rs-text" font-weight="600" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(yLabel) + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  function qqSvg(model, opts) {
    opts = opts || {};
    var residuals = (model && model.residuals) ? model.residuals : (model || []);
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;

    var sorted = [], i;
    for (i = 0; i < residuals.length; i++) {
      var r = Number(residuals[i]);
      if (isFinite(r)) sorted.push(r);
    }
    sorted.sort(function (a, b) { return a - b; });
    var n = sorted.length;
    var zvals = [], qvals = [];
    for (i = 0; i < n; i++) {
      zvals.push(invNorm(qqPosition(i, n)));
      qvals.push(sorted[i]);
    }

    var width = opts.width || 620;
    var height = opts.height || 420;
    var marginLeft = 68, marginRight = 28;
    var marginTop = opts.subtitle ? 64 : 46;
    var marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    var xMin = n ? zvals[0] : -3, xMax = n ? zvals[n - 1] : 3;
    var yMin = n ? qvals[0] : -3, yMax = n ? qvals[n - 1] : 3;
    if (!(xMax > xMin)) { xMin -= 1; xMax += 1; }

    var q1 = n ? quantileSorted(sorted, 0.25) : 0;
    var q3 = n ? quantileSorted(sorted, 0.75) : 1;
    var zRef = 0.6744897501960817;
    var refSlope = (q3 - q1) / (2 * zRef);
    if (!isFinite(refSlope)) refSlope = 0;
    var refIntercept = (q1 + q3) / 2;
    var lineA = refIntercept + refSlope * xMin;
    var lineB = refIntercept + refSlope * xMax;
    yMin = Math.min(yMin, lineA, lineB);
    yMax = Math.max(yMax, lineA, lineB);
    var yPad = Math.max((yMax - yMin) * 0.06, 0.05);
    yMin -= yPad; yMax += yPad;
    if (!(yMax > yMin)) yMax = yMin + 1;

    function xCoord(v) { return marginLeft + ((v - xMin) / (xMax - xMin)) * plotWidth; }
    function yCoord(v) { return marginTop + (1 - (v - yMin) / (yMax - yMin)) * plotHeight; }

    var svg = [];
    svg.push('<svg class="smd-qq-svg rmd-qq-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .qq-bg { fill: ' + colors.bg + '; }');
    svg.push('    .qq-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .qq-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .qq-ref { stroke: ' + colors.poolLine + '; stroke-width: 1.6; stroke-dasharray: 5,4; }');
    svg.push('    .qq-point { fill: ' + (opts.pointColor || colors.box) + '; fill-opacity: 0.62; stroke: none; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" class="qq-bg" />');

    var title = opts.title || "Normal Q-Q plot of residuals";
    svg.push('  <text x="' + marginLeft + '" y="22" class="qq-text" font-weight="600" font-size="14">' + esc(title) + '</text>');
    if (opts.subtitle) svg.push('  <text x="' + marginLeft + '" y="42" class="qq-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(opts.subtitle) + '</text>');

    svg.push('  <line x1="' + marginLeft + '" y1="' + yCoord(lineA).toFixed(1) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + yCoord(lineB).toFixed(1) + '" class="qq-ref" />');
    for (i = 0; i < n; i++) {
      svg.push('  <circle cx="' + xCoord(zvals[i]).toFixed(1) + '" cy="' + yCoord(qvals[i]).toFixed(1) + '" r="2.5" class="qq-point" />');
    }

    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="qq-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="qq-axis" />');

    for (i = 0; i <= 4; i++) {
      var xv = xMin + ((xMax - xMin) / 4) * i;
      var xx = xCoord(xv);
      svg.push('  <line x1="' + xx.toFixed(1) + '" y1="' + (marginTop + plotHeight) + '" x2="' + xx.toFixed(1) + '" y2="' + (marginTop + plotHeight + 5) + '" class="qq-axis" />');
      svg.push('  <text x="' + xx.toFixed(1) + '" y="' + (marginTop + plotHeight + 18) + '" class="qq-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(fmtNum(xv, 1)) + '</text>');
      var yv = yMin + ((yMax - yMin) / 4) * i;
      var yy = yCoord(yv);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + yy.toFixed(1) + '" x2="' + marginLeft + '" y2="' + yy.toFixed(1) + '" class="qq-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (yy + 4).toFixed(1) + '" class="qq-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtNum(yv, decimals)) + '</text>');
    }

    var xLabel = opts.xLabel || "Theoretical normal quantile";
    var yLabel = opts.yLabel || "Residual";
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 16) + '" class="qq-text" font-weight="600" text-anchor="middle">' + esc(xLabel) + '</text>');
    var rotY = marginTop + plotHeight / 2;
    svg.push('  <text x="18" y="' + rotY + '" class="qq-text" font-weight="600" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(yLabel) + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  /* One coefficient/OR/HR row per factor. Ratio rows use a log x axis and a
   * null line at 1; linear coefficients use a linear axis and a null line at 0. */
  function coefficientForestSvg(rows, opts) {
    rows = rows || [];
    opts = opts || {};
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 2;
    var measure = opts.measure || (opts.ratio ? "OR" : "Coefficient");
    var ratio = opts.ratio != null ? !!opts.ratio : !!RATIO_MEASURES[measure];
    var nullValue = opts.nullValue != null && isFinite(Number(opts.nullValue)) ? Number(opts.nullValue) : (ratio ? 1 : 0);
    var showP = opts.showP !== false;

    var data = [], i;
    for (i = 0; i < rows.length; i++) {
      var row = rows[i] || {};
      var est = Number(row.estimate != null ? row.estimate : row.effect);
      var lo = Number(row.lower != null ? row.lower : row.ciLower);
      var hi = Number(row.upper != null ? row.upper : row.ciUpper);
      if (!isFinite(est)) continue;
      if (!isFinite(lo)) lo = est;
      if (!isFinite(hi)) hi = est;
      if (lo > hi) { var tmp = lo; lo = hi; hi = tmp; }
      if (ratio) {
        if (!(est > 0) || !(hi > 0)) continue;
        if (!(lo > 0)) lo = Math.min(est, hi) / 100;
      }
      data.push({
        label: row.label != null ? String(row.label) : ("Factor " + (i + 1)),
        estimate: est, lower: lo, upper: hi,
        p: row.p != null && isFinite(Number(row.p)) ? Number(row.p) : null
      });
    }
    if (opts.sort === "asc" || opts.sort === "desc") {
      data.sort(function (a, b) { return opts.sort === "asc" ? a.estimate - b.estimate : b.estimate - a.estimate; });
    }

    var width = opts.width || 720;
    var labelWidth = opts.labelWidth || Math.round(width * 0.36);
    var valueWidth = 148;
    var pWidth = showP ? 56 : 0;
    var marginLeft = 14 + labelWidth;
    var marginRight = 14 + valueWidth + pWidth;
    var headerH = 22;
    var marginTop = (opts.subtitle ? 64 : 46) + headerH;
    var rowHeight = 22;
    var marginBottom = 46;
    var plotWidth = width - marginLeft - marginRight;
    var height = opts.height || Math.max(200, marginTop + data.length * rowHeight + marginBottom);
    if (opts.height) marginBottom = Math.max(20, height - marginTop - data.length * rowHeight);
    var plotHeight = Math.max(40, height - marginTop - marginBottom);

    function t(v) { return ratio ? Math.log(v) / Math.LN10 : v; }
    var tNull = t(nullValue);
    var tMin = tNull, tMax = tNull;
    for (i = 0; i < data.length; i++) {
      tMin = Math.min(tMin, t(data[i].lower), t(data[i].upper));
      tMax = Math.max(tMax, t(data[i].lower), t(data[i].upper));
    }
    var span = tMax - tMin;
    var pad = span > 0 ? span * 0.06 : (ratio ? 0.2 : 1);
    tMin -= pad; tMax += pad;
    if (!(tMax > tMin)) tMax = tMin + 1;

    function xCoord(v) { return marginLeft + ((t(v) - tMin) / (tMax - tMin)) * plotWidth; }

    var svg = [];
    svg.push('<svg class="smd-coef-forest-svg rmd-coef-forest-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <!-- 300-dpi equivalent publication vector graphic -->');
    svg.push('  <style>');
    svg.push('    .cf-bg { fill: ' + colors.bg + '; }');
    svg.push('    .cf-text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + fontSize + 'px; fill: ' + colors.text + '; }');
    svg.push('    .cf-axis { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .cf-null { stroke: ' + colors.nullLine + '; stroke-width: 1.1; stroke-dasharray: 4,3; }');
    svg.push('    .cf-ci { stroke: ' + colors.ci + '; stroke-width: 1.4; }');
    svg.push('    .cf-point { fill: ' + (opts.pointColor || colors.box) + '; stroke: ' + colors.bg + '; stroke-width: 0.8; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" class="cf-bg" />');

    var title = opts.title || ("Forest plot of " + measure + " values");
    svg.push('  <text x="14" y="22" class="cf-text" font-weight="600" font-size="14">' + esc(title) + '</text>');
    if (opts.subtitle) svg.push('  <text x="14" y="42" class="cf-text" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">' + esc(opts.subtitle) + '</text>');

    var headerY = marginTop - 8;
    svg.push('  <text x="14" y="' + headerY + '" class="cf-text" font-weight="600" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '">Factor</text>');
    svg.push('  <text x="' + (width - 14 - pWidth) + '" y="' + headerY + '" class="cf-text" font-weight="600" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '" text-anchor="end">' + esc(measure) + ' (95% CI)</text>');
    if (showP) svg.push('  <text x="' + (width - 14) + '" y="' + headerY + '" class="cf-text" font-weight="600" font-size="' + (fontSize - 1) + '" fill="' + colors.muted + '" text-anchor="end">p</text>');
    svg.push('  <line x1="14" y1="' + (marginTop - 2) + '" x2="' + (width - 14) + '" y2="' + (marginTop - 2) + '" class="cf-axis" />');

    svg.push('  <line x1="' + xCoord(nullValue).toFixed(1) + '" y1="' + marginTop + '" x2="' + xCoord(nullValue).toFixed(1) + '" y2="' + (marginTop + plotHeight) + '" class="cf-null" />');

    for (i = 0; i < data.length; i++) {
      var cy = marginTop + (i + 0.5) * rowHeight;
      var d = data[i];
      var lbl = d.label;
      if (lbl.length > 38) lbl = lbl.slice(0, 35) + "...";
      svg.push('  <text x="14" y="' + (cy + 4).toFixed(1) + '" class="cf-text">' + esc(lbl) + '</text>');
      var x0 = xCoord(d.lower), x1 = xCoord(d.upper), xp = xCoord(d.estimate);
      svg.push('  <line x1="' + x0.toFixed(1) + '" y1="' + cy.toFixed(1) + '" x2="' + x1.toFixed(1) + '" y2="' + cy.toFixed(1) + '" class="cf-ci" />');
      svg.push('  <rect x="' + (xp - 3).toFixed(1) + '" y="' + (cy - 3).toFixed(1) + '" width="6" height="6" class="cf-point" />');
      var valTxt = fmtNum(d.estimate, decimals) + " (" + fmtNum(d.lower, decimals) + " to " + fmtNum(d.upper, decimals) + ")";
      svg.push('  <text x="' + (width - 14 - pWidth) + '" y="' + (cy + 4).toFixed(1) + '" class="cf-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(valTxt) + '</text>');
      if (showP) svg.push('  <text x="' + (width - 14) + '" y="' + (cy + 4).toFixed(1) + '" class="cf-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtPValue(d.p)) + '</text>');
    }

    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="cf-axis" />');

    var ticks = [];
    if (ratio) {
      var candidates = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
      for (i = 0; i < candidates.length; i++) {
        var tv = candidates[i];
        if (t(tv) >= tMin - 1e-12 && t(tv) <= tMax + 1e-12) ticks.push(tv);
      }
    }
    if (ticks.length < 2) {
      ticks = [];
      for (i = 0; i <= 4; i++) ticks.push(ratio ? Math.pow(10, tMin + ((tMax - tMin) / 4) * i) : (tMin + ((tMax - tMin) / 4) * i));
    }
    for (i = 0; i < ticks.length; i++) {
      var tx = xCoord(ticks[i]);
      svg.push('  <line x1="' + tx.toFixed(1) + '" y1="' + (marginTop + plotHeight) + '" x2="' + tx.toFixed(1) + '" y2="' + (marginTop + plotHeight + 5) + '" class="cf-axis" />');
      svg.push('  <text x="' + tx.toFixed(1) + '" y="' + (marginTop + plotHeight + 18) + '" class="cf-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(ratio ? fmtNum(ticks[i], ticks[i] < 1 ? 2 : 0) : fmtNum(ticks[i], decimals)) + '</text>');
    }

    var xLabel = opts.xLabel || (ratio ? (measure + " (log scale)") : "Coefficient");
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 12) + '" class="cf-text" font-weight="600" text-anchor="middle">' + esc(xLabel) + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  /* =========================================================================
   * 11. DESCRIPTIVE FIGURES: histogramSvg, boxSvg, barSvg, scatterFitSvg
   * All four are pure and take already-stored numbers. Quartiles use R type 7
   * (the same rule as research-stats describe()), so a figure and the table
   * beside it always agree.
   * ========================================================================= */

  function finiteValues(values) {
    var out = [], i, n;
    if (!values || typeof values.length !== "number") return out;
    for (i = 0; i < values.length; i++) {
      if (values[i] == null || values[i] === "") continue;
      n = Number(values[i]);
      if (isFinite(n)) out.push(n);
    }
    return out;
  }

  function sortedValues(values) {
    var out = finiteValues(values);
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* R quantile(type = 7) on an already sorted array. */
  function quantileType7(sorted, p) {
    var n = sorted.length;
    if (!n) return null;
    if (n === 1) return sorted[0];
    var h = (n - 1) * p;
    var lo = Math.floor(h);
    var hi = Math.ceil(h);
    return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
  }

  function niceTicks(min, max, target) {
    if (!(max > min)) return [min];
    target = target || 5;
    var raw = (max - min) / target;
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var norm = raw / mag;
    var step = (norm <= 1 ? 1 : (norm <= 2 ? 2 : (norm <= 5 ? 5 : 10))) * mag;
    var start = Math.ceil(min / step - 1e-9) * step;
    var out = [], v;
    for (v = start; v <= max + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
    return out.length ? out : [min, max];
  }

  function desFont(opts, colors, cls) {
    return '    .' + cls + ' { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: ' + numOpt(opts.fontSize, 12) + 'px; fill: ' + colors.text + '; }';
  }

  function desDecimals(opts) {
    return opts.decimals != null && isFinite(Number(opts.decimals)) ? Math.max(0, Math.min(6, Number(opts.decimals))) : 1;
  }

  function emptyFigureSvg(opts, message) {
    opts = opts || {};
    var width = opts.width || 640;
    var height = opts.height || 160;
    var colors = resolveColors(opts, opts.theme === "dark");
    var svg = ['<svg class="smd-empty-figure rmd-empty-figure" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">'];
    svg.push('  <rect width="100%" height="100%" fill="' + colors.bg + '" />');
    svg.push('  <text x="' + (width / 2) + '" y="' + (height / 2 + 4) + '" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="' + numOpt(opts.fontSize, 12) + '" fill="' + colors.muted + '">' + esc(message) + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  function histogramSvg(values, opts) {
    opts = opts || {};
    var data = finiteValues(values);
    if (!data.length) return emptyFigureSvg(opts, "No values to plot.");
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = desDecimals(opts);
    var width = opts.width || 640;
    var height = opts.height || 360;
    var marginLeft = 64, marginRight = 20, marginTop = opts.title ? 48 : 28, marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    var bins = opts.bins > 0 ? Math.floor(opts.bins) : Math.ceil(Math.log(data.length) / Math.LN2) + 1;
    bins = Math.max(1, Math.min(bins, 60));
    var min = Math.min.apply(null, data), max = Math.max.apply(null, data), i;
    if (min === max) { min -= 0.5; max += 0.5; }
    var binWidth = (max - min) / bins;
    var counts = [];
    for (i = 0; i < bins; i++) counts.push(0);
    for (i = 0; i < data.length; i++) {
      var idx = Math.floor((data[i] - min) / binWidth);
      if (idx >= bins) idx = bins - 1;
      if (idx < 0) idx = 0;
      counts[idx] += 1;
    }
    var maxCount = Math.max.apply(null, counts);
    var yTicks = niceTicks(0, maxCount, 4);
    var yMax = Math.max(maxCount, yTicks[yTicks.length - 1] || maxCount);
    var xTicks = niceTicks(min, max, 5);

    function X(v) { return marginLeft + ((v - min) / (max - min)) * plotWidth; }
    function Y(c) { return marginTop + plotHeight - (yMax > 0 ? (c / yMax) * plotHeight : 0); }

    var svg = [];
    svg.push('<svg class="smd-hist-svg rmd-hist-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <style>');
    svg.push(desFont(opts, colors, "hs-text"));
    svg.push('    .hs-axis { stroke: ' + colors.axis + '; stroke-width: 1.1; }');
    svg.push('    .hs-bar { fill: ' + colors.box + '; stroke: ' + colors.bg + '; stroke-width: 0.8; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" fill="' + colors.bg + '" />');
    if (opts.title) svg.push('  <text x="14" y="24" class="hs-text" font-weight="600" font-size="' + (fontSize + 2) + '">' + esc(opts.title) + '</text>');

    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="hs-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="hs-axis" />');

    for (i = 0; i < bins; i++) {
      if (!counts[i]) continue;
      var bx = X(min + i * binWidth);
      var bw = X(min + (i + 1) * binWidth) - bx;
      var by = Y(counts[i]);
      svg.push('  <rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + Math.max(0.6, bw - 0.6).toFixed(1) + '" height="' + (marginTop + plotHeight - by).toFixed(1) + '" class="hs-bar" />');
    }

    for (i = 0; i < xTicks.length; i++) {
      var tx = X(xTicks[i]);
      svg.push('  <line x1="' + tx.toFixed(1) + '" y1="' + (marginTop + plotHeight) + '" x2="' + tx.toFixed(1) + '" y2="' + (marginTop + plotHeight + 5) + '" class="hs-axis" />');
      svg.push('  <text x="' + tx.toFixed(1) + '" y="' + (marginTop + plotHeight + 18) + '" class="hs-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(fmtNum(xTicks[i], decimals)) + '</text>');
    }
    for (i = 0; i < yTicks.length; i++) {
      var ty = Y(yTicks[i]);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + ty.toFixed(1) + '" x2="' + marginLeft + '" y2="' + ty.toFixed(1) + '" class="hs-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (ty + 4).toFixed(1) + '" class="hs-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(String(Math.round(yTicks[i]))) + '</text>');
    }
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 12) + '" class="hs-text" font-weight="600" text-anchor="middle">' + esc(opts.xLabel || "Value") + '</text>');
    var rotY = marginTop + plotHeight / 2;
    svg.push('  <text x="18" y="' + rotY + '" class="hs-text" font-weight="600" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(opts.yLabel || "Number of patients") + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  function boxSvg(groups, opts) {
    opts = opts || {};
    var raw = groups || [];
    if (raw.length && typeof raw[0] !== "object") raw = [{ label: opts.label || "All values", values: raw }];
    var prepared = [], i, g;
    for (i = 0; i < raw.length; i++) {
      g = raw[i] || {};
      var vals = sortedValues(g.values);
      if (!vals.length) continue;
      var q1 = quantileType7(vals, 0.25);
      var med = quantileType7(vals, 0.5);
      var q3 = quantileType7(vals, 0.75);
      var iqr = q3 - q1;
      var loFence = q1 - 1.5 * iqr, hiFence = q3 + 1.5 * iqr;
      var whislo = vals[0], whishi = vals[vals.length - 1], j;
      for (j = 0; j < vals.length; j++) if (vals[j] >= loFence) { whislo = vals[j]; break; }
      for (j = vals.length - 1; j >= 0; j--) if (vals[j] <= hiFence) { whishi = vals[j]; break; }
      prepared.push({
        label: g.label != null ? String(g.label) : "Group " + (i + 1),
        values: vals, q1: q1, median: med, q3: q3, whislo: whislo, whishi: whishi, iqr: iqr
      });
    }
    if (!prepared.length) return emptyFigureSvg(opts, "No values to plot.");

    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = desDecimals(opts);
    var width = opts.width || 640;
    var height = opts.height || 360;
    var marginLeft = 64, marginRight = 20, marginTop = opts.title ? 48 : 28, marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    var yMin = Infinity, yMax = -Infinity;
    for (i = 0; i < prepared.length; i++) {
      yMin = Math.min(yMin, prepared[i].whislo, prepared[i].q1);
      yMax = Math.max(yMax, prepared[i].whishi, prepared[i].q3);
    }
    var pad = (yMax - yMin) * 0.08 || 1;
    yMin -= pad; yMax += pad;
    var yTicks = niceTicks(yMin, yMax, 5);

    function Y(v) { return marginTop + plotHeight - ((v - yMin) / (yMax - yMin)) * plotHeight; }
    var groupWidth = plotWidth / prepared.length;
    var half = Math.min(groupWidth * 0.26, 46);

    var svg = [];
    svg.push('<svg class="smd-box-svg rmd-box-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <style>');
    svg.push(desFont(opts, colors, "bx-text"));
    svg.push('    .bx-axis { stroke: ' + colors.axis + '; stroke-width: 1.1; }');
    svg.push('    .bx-whisker { stroke: ' + colors.axis + '; stroke-width: 1.2; }');
    svg.push('    .bx-box { fill: ' + colors.box + '; fill-opacity: 0.14; stroke: ' + colors.box + '; stroke-width: 1.4; }');
    svg.push('    .bx-median { stroke: ' + colors.poolLine + '; stroke-width: 2; }');
    svg.push('    .bx-point { fill: ' + colors.box + '; fill-opacity: 0.6; }');
    if (opts.violin) svg.push('    .bx-violin { fill: ' + colors.box + '; fill-opacity: 0.12; stroke: ' + colors.box + '; stroke-width: 0.9; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" fill="' + colors.bg + '" />');
    if (opts.title) svg.push('  <text x="14" y="24" class="bx-text" font-weight="600" font-size="' + (fontSize + 2) + '">' + esc(opts.title) + '</text>');

    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="bx-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="bx-axis" />');
    for (i = 0; i < yTicks.length; i++) {
      var ty = Y(yTicks[i]);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + ty.toFixed(1) + '" x2="' + marginLeft + '" y2="' + ty.toFixed(1) + '" class="bx-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (ty + 4).toFixed(1) + '" class="bx-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtNum(yTicks[i], decimals)) + '</text>');
    }

    for (i = 0; i < prepared.length; i++) {
      var st = prepared[i];
      var center = marginLeft + (i + 0.5) * groupWidth;

      if (opts.violin) {
        var n = st.values.length;
        var sum = 0, jv;
        for (jv = 0; jv < n; jv++) sum += st.values[jv];
        var mean = sum / n;
        var ss = 0;
        for (jv = 0; jv < n; jv++) ss += (st.values[jv] - mean) * (st.values[jv] - mean);
        var sd = n > 1 ? Math.sqrt(ss / (n - 1)) : 0;
        var iqrScale = st.iqr / 1.34;
        var scale = sd > 0 && (!(iqrScale > 0) || sd < iqrScale) ? sd : iqrScale;
        var bw = 0.9 * scale * Math.pow(n, -0.2);
        if (!(bw > 0)) bw = (st.values[n - 1] - st.values[0]) / 10 || 1;
        var gridN = 48, grid = [], dens = [], maxD = 0;
        var gLo = Math.min(st.values[0], st.whislo), gHi = Math.max(st.values[n - 1], st.whishi);
        for (jv = 0; jv < gridN; jv++) grid.push(gLo + (gHi - gLo) * (jv / (gridN - 1)));
        for (jv = 0; jv < gridN; jv++) {
          var d = 0;
          for (var kv = 0; kv < n; kv++) {
            var z = (grid[jv] - st.values[kv]) / bw;
            d += Math.exp(-0.5 * z * z);
          }
          dens.push(d);
          if (d > maxD) maxD = d;
        }
        var vpath = "";
        for (jv = 0; jv < gridN; jv++) {
          var vx = center + (maxD > 0 ? (dens[jv] / maxD) * half * 1.4 : 0);
          vpath += (jv === 0 ? "M " : " L ") + vx.toFixed(1) + " " + Y(grid[jv]).toFixed(1);
        }
        for (jv = gridN - 1; jv >= 0; jv--) {
          var vx2 = center - (maxD > 0 ? (dens[jv] / maxD) * half * 1.4 : 0);
          vpath += " L " + vx2.toFixed(1) + " " + Y(grid[jv]).toFixed(1);
        }
        svg.push('  <path d="' + vpath + ' Z" class="bx-violin" />');
      }

      svg.push('  <line x1="' + center.toFixed(1) + '" y1="' + Y(st.whislo).toFixed(1) + '" x2="' + center.toFixed(1) + '" y2="' + Y(st.whishi).toFixed(1) + '" class="bx-whisker" />');
      svg.push('  <line x1="' + (center - half * 0.5).toFixed(1) + '" y1="' + Y(st.whislo).toFixed(1) + '" x2="' + (center + half * 0.5).toFixed(1) + '" y2="' + Y(st.whislo).toFixed(1) + '" class="bx-whisker" />');
      svg.push('  <line x1="' + (center - half * 0.5).toFixed(1) + '" y1="' + Y(st.whishi).toFixed(1) + '" x2="' + (center + half * 0.5).toFixed(1) + '" y2="' + Y(st.whishi).toFixed(1) + '" class="bx-whisker" />');
      var boxTop = Y(st.q3), boxBottom = Y(st.q1);
      svg.push('  <rect x="' + (center - half).toFixed(1) + '" y="' + boxTop.toFixed(1) + '" width="' + (half * 2).toFixed(1) + '" height="' + (boxBottom - boxTop).toFixed(1) + '" class="bx-box" />');
      svg.push('  <line x1="' + (center - half).toFixed(1) + '" y1="' + Y(st.median).toFixed(1) + '" x2="' + (center + half).toFixed(1) + '" y2="' + Y(st.median).toFixed(1) + '" class="bx-median" />');

      for (var p = 0; p < st.values.length; p++) {
        var jitter = (((p * 37) % 101) / 100 - 0.5) * 2;
        var px = center + jitter * half * 0.85;
        svg.push('  <circle cx="' + px.toFixed(1) + '" cy="' + Y(st.values[p]).toFixed(1) + '" r="1.9" class="bx-point" />');
      }

      var lbl = st.label;
      if (lbl.length > 16) lbl = lbl.slice(0, 14) + "...";
      svg.push('  <text x="' + center.toFixed(1) + '" y="' + (marginTop + plotHeight + 18) + '" class="bx-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(lbl) + '</text>');
    }

    if (opts.yLabel) {
      var rotY = marginTop + plotHeight / 2;
      svg.push('  <text x="18" y="' + rotY + '" class="bx-text" font-weight="600" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(opts.yLabel) + '</text>');
    }
    if (opts.xLabel) svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 12) + '" class="bx-text" font-weight="600" text-anchor="middle">' + esc(opts.xLabel) + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  function wilsonInterval(k, n, z) {
    if (!(n > 0)) return null;
    var p = k / n;
    var denom = 1 + z * z / n;
    var centre = (p + z * z / (2 * n)) / denom;
    var half = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / denom;
    return { p: p, lower: Math.max(0, centre - half), upper: Math.min(1, centre + half) };
  }

  /* Bar chart of stored counts (Wilson 95% interval) or of stored percentages
   * with optional lower/upper. Values are on a 0 to 100 percent axis. */
  function barSvg(rows, opts) {
    opts = opts || {};
    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var level = opts.level != null && opts.level > 0 && opts.level < 1 ? Number(opts.level) : 0.95;
    var z = invNorm(0.5 + level / 2);
    var data = [], i, row;
    for (i = 0; i < (rows || []).length; i++) {
      row = rows[i] || {};
      var value = null, lower = null, upper = null;
      if (row.count != null && row.total != null && Number(row.total) > 0) {
        var ci = wilsonInterval(Number(row.count), Number(row.total), z);
        if (ci) {
          value = ci.p;
          lower = ci.lower;
          upper = ci.upper;
        }
      } else if (row.value != null && isFinite(Number(row.value))) {
        value = Number(row.value) / 100;
        lower = row.lower != null && isFinite(Number(row.lower)) ? Number(row.lower) / 100 : value;
        upper = row.upper != null && isFinite(Number(row.upper)) ? Number(row.upper) / 100 : value;
      }
      if (value == null) continue;
      if (lower == null || !isFinite(lower)) lower = value;
      if (upper == null || !isFinite(upper)) upper = value;
      data.push({ label: row.label != null ? String(row.label) : "Item " + (i + 1), value: value, lower: lower, upper: upper });
    }
    if (!data.length) return emptyFigureSvg(opts, "No groups to plot.");

    var width = opts.width || 640;
    var height = opts.height || 360;
    var marginLeft = 64, marginRight = 20, marginTop = opts.title ? 48 : 28, marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;
    var yMax = 1;
    for (i = 0; i < data.length; i++) yMax = Math.max(yMax, data[i].upper);
    yMax = Math.min(1, yMax * 1.08);
    var yTicks = niceTicks(0, yMax, 4);
    var top = Math.max(yMax, yTicks[yTicks.length - 1] || yMax);

    function Y(v) { return marginTop + plotHeight - (v / top) * plotHeight; }
    var bandWidth = plotWidth / data.length;
    var barWidth = Math.min(bandWidth * 0.56, 72);

    var svg = [];
    svg.push('<svg class="smd-bar-svg rmd-bar-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <style>');
    svg.push(desFont(opts, colors, "br-text"));
    svg.push('    .br-axis { stroke: ' + colors.axis + '; stroke-width: 1.1; }');
    svg.push('    .br-bar { fill: ' + colors.box + '; }');
    svg.push('    .br-err { stroke: ' + colors.text + '; stroke-width: 1.3; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" fill="' + colors.bg + '" />');
    if (opts.title) svg.push('  <text x="14" y="24" class="br-text" font-weight="600" font-size="' + (fontSize + 2) + '">' + esc(opts.title) + '</text>');

    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="br-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="br-axis" />');
    for (i = 0; i < yTicks.length; i++) {
      var ty = Y(yTicks[i]);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + ty.toFixed(1) + '" x2="' + marginLeft + '" y2="' + ty.toFixed(1) + '" class="br-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (ty + 4).toFixed(1) + '" class="br-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtNum(yTicks[i] * 100, 0) + "%") + '</text>');
    }

    for (i = 0; i < data.length; i++) {
      var center = marginLeft + (i + 0.5) * bandWidth;
      var d = data[i];
      var topY = Y(d.value), bottomY = Y(0);
      svg.push('  <rect x="' + (center - barWidth / 2).toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barWidth.toFixed(1) + '" height="' + Math.max(0.5, bottomY - topY).toFixed(1) + '" class="br-bar" />');
      var upperY = Y(d.upper), lowerY = Y(d.lower);
      svg.push('  <line x1="' + center.toFixed(1) + '" y1="' + upperY.toFixed(1) + '" x2="' + center.toFixed(1) + '" y2="' + lowerY.toFixed(1) + '" class="br-err" />');
      var cap = Math.min(barWidth * 0.3, 12);
      svg.push('  <line x1="' + (center - cap).toFixed(1) + '" y1="' + upperY.toFixed(1) + '" x2="' + (center + cap).toFixed(1) + '" y2="' + upperY.toFixed(1) + '" class="br-err" />');
      svg.push('  <line x1="' + (center - cap).toFixed(1) + '" y1="' + lowerY.toFixed(1) + '" x2="' + (center + cap).toFixed(1) + '" y2="' + lowerY.toFixed(1) + '" class="br-err" />');
      if (opts.showValues !== false) {
        svg.push('  <text x="' + center.toFixed(1) + '" y="' + (upperY - 6).toFixed(1) + '" class="br-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(fmtNum(d.value * 100, 0) + "%") + '</text>');
      }
      var lbl = d.label;
      if (lbl.length > 18) lbl = lbl.slice(0, 16) + "...";
      svg.push('  <text x="' + center.toFixed(1) + '" y="' + (marginTop + plotHeight + 18) + '" class="br-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(lbl) + '</text>');
    }
    if (opts.yLabel) {
      var rotY = marginTop + plotHeight / 2;
      svg.push('  <text x="18" y="' + rotY + '" class="br-text" font-weight="600" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(opts.yLabel) + '</text>');
    }
    if (opts.xLabel) svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 12) + '" class="br-text" font-weight="600" text-anchor="middle">' + esc(opts.xLabel) + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  /* Scatter with a least-squares fit line and Pearson r. Callers that already
   * hold the model should pass opts.slope, opts.intercept and opts.r so the
   * figure reuses the stored numbers instead of refitting. */
  function scatterFitSvg(points, opts) {
    opts = opts || {};
    var data = [], i, pt;
    for (i = 0; i < (points || []).length; i++) {
      pt = points[i];
      var x, y;
      if (pt && typeof pt === "object" && Object.prototype.toString.call(pt) !== "[object Array]") {
        x = pt.x; y = pt.y;
      } else {
        x = pt ? pt[0] : null; y = pt ? pt[1] : null;
      }
      x = Number(x);
      y = Number(y);
      if (isFinite(x) && isFinite(y)) data.push({ x: x, y: y });
    }
    if (!data.length) return emptyFigureSvg(opts, "No pairs to plot.");

    var n = data.length;
    var sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (i = 0; i < n; i++) {
      sx += data[i].x; sy += data[i].y;
      sxx += data[i].x * data[i].x; syy += data[i].y * data[i].y;
      sxy += data[i].x * data[i].y;
    }
    var denom = n * sxx - sx * sx;
    var slope = opts.slope != null && isFinite(Number(opts.slope)) ? Number(opts.slope) : (denom !== 0 ? (n * sxy - sx * sy) / denom : 0);
    var intercept = opts.intercept != null && isFinite(Number(opts.intercept)) ? Number(opts.intercept) : (sy - slope * sx) / n;
    var r = opts.r != null && isFinite(Number(opts.r)) ? Number(opts.r) : (denom > 0 && n * syy - sy * sy > 0 ? (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy)) : 0);

    var isDark = opts.theme === "dark";
    var colors = resolveColors(opts, isDark);
    var fontSize = numOpt(opts.fontSize, 12);
    var decimals = desDecimals(opts);
    var width = opts.width || 640;
    var height = opts.height || 360;
    var marginLeft = 64, marginRight = 20, marginTop = opts.title ? 48 : 28, marginBottom = 58;
    var plotWidth = width - marginLeft - marginRight;
    var plotHeight = height - marginTop - marginBottom;

    var xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (i = 0; i < n; i++) {
      xMin = Math.min(xMin, data[i].x); xMax = Math.max(xMax, data[i].x);
      yMin = Math.min(yMin, data[i].y); yMax = Math.max(yMax, data[i].y);
    }
    if (opts.fit !== false) {
      yMin = Math.min(yMin, intercept + slope * xMin, intercept + slope * xMax);
      yMax = Math.max(yMax, intercept + slope * xMin, intercept + slope * xMax);
    }
    if (xMin === xMax) { xMin -= 0.5; xMax += 0.5; }
    if (yMin === yMax) { yMin -= 0.5; yMax += 0.5; }
    var xPad = (xMax - xMin) * 0.05, yPad = (yMax - yMin) * 0.08;
    xMin -= xPad; xMax += xPad; yMin -= yPad; yMax += yPad;
    var xTicks = niceTicks(xMin, xMax, 5);
    var yTicks = niceTicks(yMin, yMax, 5);

    function X(v) { return marginLeft + ((v - xMin) / (xMax - xMin)) * plotWidth; }
    function Y(v) { return marginTop + plotHeight - ((v - yMin) / (yMax - yMin)) * plotHeight; }

    var svg = [];
    svg.push('<svg class="smd-scatter-svg rmd-scatter-svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">');
    svg.push('  <style>');
    svg.push(desFont(opts, colors, "sc-text"));
    svg.push('    .sc-axis { stroke: ' + colors.axis + '; stroke-width: 1.1; }');
    svg.push('    .sc-point { fill: ' + colors.box + '; fill-opacity: 0.55; }');
    svg.push('    .sc-fit { stroke: ' + colors.poolLine + '; stroke-width: 1.8; }');
    svg.push('  </style>');
    if (colors.bg !== "none") svg.push('  <rect width="100%" height="100%" fill="' + colors.bg + '" />');
    if (opts.title) svg.push('  <text x="14" y="24" class="sc-text" font-weight="600" font-size="' + (fontSize + 2) + '">' + esc(opts.title) + '</text>');
    if (opts.rLabel !== false) {
      svg.push('  <text x="' + (width - 16) + '" y="' + (opts.title ? 24 : 18) + '" class="sc-text" font-size="' + fontSize + '" text-anchor="end" fill="' + colors.muted + '">r = ' + esc(fmtNum(r, 2)) + '</text>');
    }

    svg.push('  <line x1="' + marginLeft + '" y1="' + (marginTop + plotHeight) + '" x2="' + (marginLeft + plotWidth) + '" y2="' + (marginTop + plotHeight) + '" class="sc-axis" />');
    svg.push('  <line x1="' + marginLeft + '" y1="' + marginTop + '" x2="' + marginLeft + '" y2="' + (marginTop + plotHeight) + '" class="sc-axis" />');
    for (i = 0; i < xTicks.length; i++) {
      var tx = X(xTicks[i]);
      svg.push('  <line x1="' + tx.toFixed(1) + '" y1="' + (marginTop + plotHeight) + '" x2="' + tx.toFixed(1) + '" y2="' + (marginTop + plotHeight + 5) + '" class="sc-axis" />');
      svg.push('  <text x="' + tx.toFixed(1) + '" y="' + (marginTop + plotHeight + 18) + '" class="sc-text" font-size="' + (fontSize - 1) + '" text-anchor="middle">' + esc(fmtNum(xTicks[i], decimals)) + '</text>');
    }
    for (i = 0; i < yTicks.length; i++) {
      var ty = Y(yTicks[i]);
      svg.push('  <line x1="' + (marginLeft - 5) + '" y1="' + ty.toFixed(1) + '" x2="' + marginLeft + '" y2="' + ty.toFixed(1) + '" class="sc-axis" />');
      svg.push('  <text x="' + (marginLeft - 9) + '" y="' + (ty + 4).toFixed(1) + '" class="sc-text" font-size="' + (fontSize - 1) + '" text-anchor="end">' + esc(fmtNum(yTicks[i], decimals)) + '</text>');
    }

    if (opts.fit !== false) {
      svg.push('  <line x1="' + X(xMin).toFixed(1) + '" y1="' + Y(intercept + slope * xMin).toFixed(1) + '" x2="' + X(xMax).toFixed(1) + '" y2="' + Y(intercept + slope * xMax).toFixed(1) + '" class="sc-fit" />');
    }
    for (i = 0; i < n; i++) {
      svg.push('  <circle cx="' + X(data[i].x).toFixed(1) + '" cy="' + Y(data[i].y).toFixed(1) + '" r="2.6" class="sc-point" />');
    }
    svg.push('  <text x="' + (marginLeft + plotWidth / 2) + '" y="' + (height - 12) + '" class="sc-text" font-weight="600" text-anchor="middle">' + esc(opts.xLabel || "X") + '</text>');
    var rotY = marginTop + plotHeight / 2;
    svg.push('  <text x="18" y="' + rotY + '" class="sc-text" font-weight="600" text-anchor="middle" transform="rotate(-90 18 ' + rotY + ')">' + esc(opts.yLabel || "Y") + '</text>');
    svg.push('</svg>');
    return svg.join("\n");
  }

  function fmtPValue(p) {
    if (p == null || !isFinite(p)) return "";
    if (p < 0.001) return "<0.001";
    return Number(p).toFixed(p < 0.05 ? 3 : 2);
  }

  /* =========================================================================
   * EXPORTS
   * ========================================================================= */

  var PLOTS = {
    forestSvg: forestSvg,
    funnelSvg: funnelSvg,
    leaveOneOutSvg: leaveOneOutSvg,
    galbraithSvg: galbraithSvg,
    baujatSvg: baujatSvg,
    robTrafficLightSvg: robTrafficLightSvg,
    robSummarySvg: robSummarySvg,
    characteristicsTable: characteristicsTable,
    kmSvg: kmSvg,
    residualSvg: residualSvg,
    qqSvg: qqSvg,
    coefficientForestSvg: coefficientForestSvg,
    histogramSvg: histogramSvg,
    boxSvg: boxSvg,
    barSvg: barSvg,
    scatterFitSvg: scatterFitSvg,
    quantileType7: quantileType7,
    wilsonInterval: wilsonInterval
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = PLOTS;
  }
  if (G) {
    G.SMD_RESEARCH_PLOTS = PLOTS;
  }

})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : undefined));
