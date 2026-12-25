/* StewardMD - ResearchMD Study Card (window.SMD_RESEARCH.paperCard).
 * ES5 only, buildless, mobile-first.
 * Renders study card from POST /api/research/v1/projects/{pid}/paper-card.
 * No em or en dashes anywhere.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  var D = G.document;
  var currentCard = null;

  var esc = (SMD.esc) || function (s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  /* Highlight only the numbers this result uses (not the 95 of "95% CI"); with no list, every number. */
  function highlightNumbers(quote, nums) {
    return esc(quote || "").replace(/(\d+(?:\.\d+)?)/g, function (m) {
      if (nums && nums.length) {
        var v = Number(m), hit = false;
        for (var i = 0; i < nums.length; i++) if (nums[i] != null && Math.abs(Number(nums[i])) === v) hit = true;
        if (!hit) return m;
      }
      return '<mark class="rmd-find-num">' + m + '</mark>';
    });
  }

  function injectCSS() {
    if (!D || D.getElementById("rmdPaperCardCss")) return;
    var s = D.createElement("style");
    s.id = "rmdPaperCardCss";
    s.textContent = [
      "/* ResearchMD Study Card & Paste Box */",
      ".rmd-paste-card-box { margin-bottom: 12px; padding: 14px; background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; font-family: var(--rmd-f); width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }",
      ".rmd-paste-row { display: flex; flex-direction: column; gap: 6px; min-width: 0; }",
      ".rmd-paste-title-lbl { font: 600 13px var(--rmd-f); color: var(--rmd-ink); margin: 0; }",
      ".rmd-paste-input-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-width: 0; }",
      ".rmd-paste-input { flex: 1 1 180px; min-width: 0; max-width: 100%; min-height: 44px; box-sizing: border-box; padding: 10px 14px; font: 14.5px var(--rmd-f); border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-bg); color: var(--rmd-ink); }",
      ".rmd-paste-input:focus, .rmd-paste-input:focus-visible { outline: none; box-shadow: none; border-color: color-mix(in srgb, var(--rmd-ink) 32%, var(--rmd-line)); }",
      ".rmd-btn-read { flex-shrink: 0; min-height: 44px; padding: 0 16px; font-weight: 600; cursor: pointer; }",
      ".rmd-paste-hint { font-size: 12px; color: var(--rmd-mut); line-height: 1.4; margin-top: 2px; }",
      ".rmd-papercard-status-target { margin-top: 10px; }",
      ".rmd-papercard-calm-loading { display: flex; align-items: center; gap: 10px; padding: 12px 14px; font: 500 13.5px var(--rmd-f); color: var(--rmd-mut); background: var(--rmd-bg); border: 1px dashed var(--rmd-line); border-radius: 8px; }",
      ".rmd-calm-spinner { animation: rmdSpin 1s linear infinite; flex-shrink: 0; }",
      "@keyframes rmdSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }",
      ".rmd-papercard { max-width: 880px; margin: 12px auto 0; background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 18px 20px; box-sizing: border-box; color: var(--rmd-ink); font-family: var(--rmd-f); text-align: left; }",
      ".rmd-papercard button:focus-visible { outline: 2px solid var(--rmd-acc); outline-offset: 2px; }",
      ".rmd-papercard-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 8px; }",
      ".rmd-papercard-title { margin: 0; font: 700 17px/1.35 var(--rmd-f); color: var(--rmd-ink); word-break: break-word; }",
      ".rmd-papercard-close { border: none; background: transparent; color: var(--rmd-mut); padding: 6px; cursor: pointer; min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; }",
      ".rmd-papercard-close:active { background: var(--rmd-bg); }",
      ".rmd-papercard-meta { font-size: 13px; color: var(--rmd-mut); margin-bottom: 12px; line-height: 1.4; }",
      ".rmd-papercard-badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 16px; }",
      ".rmd-badge-design { background: var(--rmd-acc-soft); color: var(--rmd-acc-dark); font-weight: 600; font-size: 11.5px; padding: 3px 9px; border-radius: 999px; }",
      ".rmd-badge-sample { background: var(--rmd-fill, rgba(0,0,0,0.05)); color: var(--rmd-ink); font-size: 11.5px; padding: 3px 9px; border-radius: 999px; font-variant-numeric: tabular-nums; }",
      ".rmd-badge-free { background: rgba(66, 205, 181, 0.15); color: #086b5c; font-weight: 600; font-size: 11.5px; padding: 3px 9px; border-radius: 999px; }",
      ".rmd-token-chip { font-size: 11.5px; padding: 3px 9px; border-radius: 999px; background: var(--rmd-fill, rgba(0,0,0,0.05)); color: var(--rmd-mut); }",
      ".rmd-token-chip-instant { background: rgba(66, 205, 181, 0.12); color: #086b5c; font-weight: 600; }",
      ".rmd-papercard-columns { display: flex; flex-direction: column; gap: 16px; margin: 16px 0; }",
      "@media (min-width: 768px) {",
      "  .rmd-papercard-columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; }",
      "}",
      ".rmd-papercard-col { display: flex; flex-direction: column; gap: 10px; min-width: 0; }",
      ".rmd-papercard-subheading { margin: 0 0 6px 0; font: 700 13px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.04em; color: var(--rmd-mut); }",
      ".rmd-papercard-findings-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }",
      ".rmd-papercard-finding { padding: 10px 12px; background: var(--rmd-bg); border: 1px solid var(--rmd-line); border-radius: 8px; }",
      ".rmd-finding-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; flex-wrap: wrap; }",
      ".rmd-finding-stat { flex: 1 1 160px; min-width: 0; font: 600 13.5px var(--rmd-f); color: var(--rmd-ink); line-height: 1.45; word-break: break-word; font-variant-numeric: tabular-nums; }",
      ".rmd-finding-source { flex-shrink: 0; font: 600 11px var(--rmd-f); padding: 2px 8px; border-radius: 999px; background: var(--rmd-fill, rgba(17,28,68,0.06)); color: var(--rmd-mut); }",
      ".rmd-finding-source-full { background: rgba(66, 205, 181, 0.15); color: #086b5c; }",
      ".rmd-finding-p { font-size: 12.5px; color: var(--rmd-mut); margin-top: 4px; font-variant-numeric: tabular-nums; }",
      ".rmd-finding-quote { font-size: 12px; color: var(--rmd-mut); margin-top: 6px; padding-top: 6px; border-top: 1px dashed var(--rmd-line); line-height: 1.45; word-break: break-word; }",
      ".rmd-find-num { background: var(--rmd-acc-soft, rgba(27,65,191,0.12)); color: var(--rmd-acc-dark, #122a7f); border-radius: 3px; padding: 0 3px; font-style: normal; font-weight: 600; font-variant-numeric: tabular-nums; }",
      "body.dark #researchMD .rmd-badge-free, body.v3-dark #researchMD .rmd-badge-free, body.dark #researchMD .rmd-token-chip-instant, body.v3-dark #researchMD .rmd-token-chip-instant, body.dark #researchMD .rmd-finding-source-full, body.v3-dark #researchMD .rmd-finding-source-full { color: #42cdb5; }",
      "body.dark #researchMD .rmd-badge-design, body.v3-dark #researchMD .rmd-badge-design, body.dark #researchMD .rmd-find-num, body.v3-dark #researchMD .rmd-find-num { color: var(--rmd-acc); }",
      ".rmd-papercard-sections { display: flex; flex-direction: column; gap: 8px; }",
      ".rmd-papercard-section-item { padding: 8px 10px; background: var(--rmd-bg); border-radius: 8px; }",
      ".rmd-section-label { display: block; font: 700 12.5px var(--rmd-f); color: var(--rmd-ink); margin-bottom: 2px; }",
      ".rmd-collapsed-text { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.45; color: var(--rmd-ink); }",
      ".rmd-expanded-text { display: block; font-size: 13px; line-height: 1.45; color: var(--rmd-ink); }",
      ".rmd-more-btn { background: none; border: none; padding: 4px 0; color: var(--rmd-acc); font: 600 12px var(--rmd-f); cursor: pointer; min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; }",
      ".rmd-papercard-conclusion { padding: 12px 14px; background: var(--rmd-bg); border: 1px solid var(--rmd-line); border-radius: 8px; margin: 12px 0 16px; }",
      ".rmd-papercard-conclusion-text { margin: 4px 0 0 0; font-size: 13.5px; line-height: 1.5; color: var(--rmd-ink); }",
      ".rmd-papercard-explain-box { margin: 14px 0; padding: 12px 14px; background: var(--rmd-bg); border: 1px dashed var(--rmd-line); border-radius: 8px; }",
      ".rmd-papercard-explain-box .rmd-btn { min-height: 44px; padding: 0 14px; display: inline-flex; align-items: center; gap: 6px; }",
      ".rmd-ai-pico-box { display: flex; flex-direction: column; gap: 6px; }",
      ".rmd-pico-line { font-size: 13px; line-height: 1.45; color: var(--rmd-ink); }",
      ".rmd-pico-line strong { color: var(--rmd-ink); font-weight: 700; }",
      ".rmd-papercard-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; padding-top: 14px; border-top: 1px solid var(--rmd-line); margin-top: 14px; }",
      ".rmd-papercard-actions button { min-height: 44px; padding: 0 16px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-weight: 600; cursor: pointer; transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms ease; }",
      ".rmd-papercard-actions button:active { transform: scale(0.98); }",
      ".rmd-papercard-actions button:disabled { opacity: 0.72; cursor: default; transform: none; }",
      ".rmd-papercard-outcome-prompt { margin-top: 12px; padding: 12px; background: var(--rmd-bg); border: 1px solid var(--rmd-line); border-radius: 8px; display: flex; flex-direction: column; gap: 6px; }",
      ".rmd-papercard-outcome-prompt .rmd-btn, .rmd-papercard-add-status .rmd-btn { min-height: 44px; }",
      ".rmd-papercard-add-status { margin-top: 12px; }",
      ".rmd-papercard-add-status:empty { display: none; margin-top: 0; }",
      ".rmd-papercard-outcome-err { font-size: 12.5px; color: var(--rmd-bad); margin: 2px 0 0; }",
      ".rmd-papercard-muted { font-size: 13px; color: var(--rmd-mut); margin: 0; }",
      "/* Enrichment: retraction badge and OpenAlex signals */",
      ".rmd-retraction-badge { display: inline-flex; align-items: center; gap: 5px; background: var(--rmd-bad-soft); color: var(--rmd-bad); border: 1px solid rgba(180, 35, 24, 0.26); font-weight: 700; }",
      ".rmd-retraction-badge-eoc { background: var(--rmd-warn-soft); color: var(--rmd-warn); border-color: rgba(163, 78, 28, 0.28); }",
      ".rmd-enrich-credit { display: block; width: 100%; font-size: 11px; line-height: 1.4; color: var(--rmd-mut); margin-top: 2px; }",
      ".rmd-enrich-link { color: var(--rmd-acc); text-decoration: underline; text-underline-offset: 2px; word-break: break-word; }",
      ".rmd-enrich-block { margin: 0 0 16px; padding: 12px 14px; background: var(--rmd-bg); border: 1px solid var(--rmd-line); border-radius: 10px; display: flex; flex-direction: column; gap: 6px; }",
      ".rmd-enrich-title { font: 700 13px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.04em; color: var(--rmd-mut); }",
      ".rmd-enrich-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; font-size: 13px; line-height: 1.45; color: var(--rmd-ink); }",
      ".rmd-enrich-k { font-weight: 700; color: var(--rmd-ink); }",
      ".rmd-enrich-v { color: var(--rmd-ink); font-variant-numeric: tabular-nums; }",
      ".rmd-enrich-related-wrap { display: flex; flex-direction: column; gap: 4px; }",
      ".rmd-enrich-related { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }",
      ".rmd-enrich-related li { font-size: 12.5px; line-height: 1.45; color: var(--rmd-ink); }",
      ".rmd-enrich-year { color: var(--rmd-mut); font-variant-numeric: tabular-nums; }",
      "body.dark #researchMD .rmd-retraction-badge, body.v3-dark #researchMD .rmd-retraction-badge { background: rgba(180, 35, 24, 0.2); color: #ffb4ab; border-color: rgba(255, 180, 171, 0.26); }",
      "body.dark #researchMD .rmd-retraction-badge-eoc, body.v3-dark #researchMD .rmd-retraction-badge-eoc { background: rgba(163, 78, 28, 0.24); color: #ffc29c; border-color: rgba(255, 194, 156, 0.26); }",
      "@media (prefers-reduced-motion: reduce) {",
      "  .rmd-calm-spinner { animation-duration: 6s; }",
      "  .rmd-papercard-actions button { transition: none; }",
      "  .rmd-papercard-actions button:active { transform: none; }",
      "}"
    ].join("\n");
    D.head.appendChild(s);
  }

  function formatCitationLine(card) {
    var authors = Array.isArray(card.authors) ? card.authors : [];
    var authorStr = "";
    if (authors.length > 3) {
      authorStr = authors.slice(0, 3).join(", ") + ", et al.";
    } else if (authors.length > 0) {
      authorStr = authors.join(", ");
    }
    var parts = [];
    if (authorStr) parts.push(authorStr);
    if (card.year) parts.push("(" + card.year + ")");
    if (card.title) parts.push(card.title);
    if (card.journal) parts.push(card.journal);
    if (card.doi) parts.push("doi:" + card.doi);
    else if (card.url) parts.push(card.url);
    return parts.join(". ");
  }

  function formatFindingP(pRaw) {
    if (pRaw == null || pRaw === "") return "";
    var EX = G.SMD_RESEARCH_EXPLAIN;
    if (typeof pRaw === "number" && isFinite(pRaw)) {
      if (EX && EX.pValue) {
        try { return EX.pValue(pRaw); } catch (e) {}
      }
      return "p = " + pRaw;
    }
    var s = String(pRaw).trim();
    var m = s.match(/^([<=>\u2264\u2265]?)\s*(0?\.\d+|\d+(?:\.\d+)?)$/);
    if (!m) return "p " + s;
    var op = m[1] || "=";
    var val = Number(m[2]);
    if (!isFinite(val)) return "p " + s;
    if (EX && EX.pValue) {
      if (op === "<" && val <= 0.001) {
        try { return EX.pValue(0.0005); } catch (e1) {}
      }
      if (op === "=") {
        try { return EX.pValue(val); } catch (e2) {}
      }
    }
    if (op === "<") {
      if (val <= 0.01) return "p < " + m[2] + " (unlikely to be chance)";
      if (val <= 0.05) return "p < " + m[2] + " (probably not chance, but only just)";
      return "p < " + m[2];
    }
    return "p " + op + " " + m[2];
  }

  function buildPlainTextSummary(card) {
    var lines = [];
    var cit = formatCitationLine(card);
    if (cit) lines.push(cit);
    if (card.design && card.design.label) lines.push("Design: " + card.design.label);
    if (card.sampleSize && card.sampleSize.n != null) {
      lines.push("Sample size: n = " + Number(card.sampleSize.n).toLocaleString() + " (people studied)");
    }
    if (card.findings && card.findings.length > 0) {
      lines.push("Key results:");
      for (var i = 0; i < card.findings.length; i++) {
        var f = card.findings[i];
        var srcTag = f.source ? (" [" + f.source + "]") : "";
        if (f.format === "estimate") {
          var stat = "";
          if (G.SMD_RESEARCH_EXPLAIN && G.SMD_RESEARCH_EXPLAIN.effect) {
            try {
              stat = G.SMD_RESEARCH_EXPLAIN.effect({
                measure: f.measure,
                estimate: f.estimate,
                ciLower: f.ciLower,
                ciUpper: f.ciUpper,
                p: f.p
              });
            } catch (e) {}
          }
          if (!stat) stat = f.measure + " " + f.estimate + " (95% CI " + f.ciLower + " to " + f.ciUpper + ")";
          lines.push("- " + stat + srcTag);
        } else if (f.format === "counts") {
          var m = f.measure || "RR";
          var mName = (m === "RR") ? "Risk ratio (RR)" : (m === "OR" ? "Odds ratio (OR)" : m);
          var cLine = mName + " from counts: " + f.events1 + "/" + f.total1 + " vs " + f.events2 + "/" + f.total2;
          if (G.SMD_RESEARCH_ENGINE && G.SMD_RESEARCH_ENGINE.effectFromRaw) {
            try {
              var r = G.SMD_RESEARCH_ENGINE.effectFromRaw({
                events1: f.events1,
                n1: f.total1,
                events2: f.events2,
                n2: f.total2
              }, m);
              if (r && !r.excluded && G.SMD_RESEARCH_EXPLAIN && G.SMD_RESEARCH_EXPLAIN.effect) {
                var cEff = G.SMD_RESEARCH_EXPLAIN.effect({
                  measure: m,
                  estimate: r.effect,
                  ciLower: r.ciLower,
                  ciUpper: r.ciUpper
                });
                cLine += " (" + cEff + ")";
              }
            } catch (err) {}
          }
          lines.push("- " + cLine + srcTag);
        } else if (f.format === "metric") {
          var mLine = (f.label ? (f.label + ": ") : "") + (f.value || "");
          lines.push("- " + mLine + srcTag);
        }
      }
    }
    if (card.conclusion) lines.push("Conclusion: " + card.conclusion);
    return lines.join("\n\n");
  }

  function copyTextToClipboard(text, cb) {
    if (G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText) {
      G.navigator.clipboard.writeText(text).then(function () {
        try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {}
        cb(true);
      }).catch(function () {
        fallbackCopy(text, cb);
      });
    } else {
      fallbackCopy(text, cb);
    }
  }

  function fallbackCopy(text, cb) {
    try {
      var ta = D.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      D.body.appendChild(ta);
      ta.select();
      var ok = D.execCommand("copy");
      D.body.removeChild(ta);
      if (ok) { try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {} }
      cb(ok);
    } catch (e) {
      cb(false);
    }
  }

  function renderPicoHtml(ai, costMt) {
    if (!ai) return "";
    var h = [];
    h.push('<div class="rmd-ai-pico-box">');
    h.push('  <h4 class="rmd-papercard-subheading">Structured PICO breakdown</h4>');
    if (ai.population) {
      h.push('  <div class="rmd-pico-line"><strong>Population (who was studied):</strong> <span>' + esc(ai.population) + '</span></div>');
    }
    if (ai.intervention) {
      h.push('  <div class="rmd-pico-line"><strong>Intervention (what was tested):</strong> <span>' + esc(ai.intervention) + '</span></div>');
    }
    if (ai.comparison) {
      h.push('  <div class="rmd-pico-line"><strong>Comparison (what it was compared to):</strong> <span>' + esc(ai.comparison) + '</span></div>');
    }
    if (ai.outcome) {
      h.push('  <div class="rmd-pico-line"><strong>Outcome (what was measured):</strong> <span>' + esc(ai.outcome) + '</span></div>');
    }
    if (ai.design) {
      h.push('  <div class="rmd-pico-line"><strong>Study design:</strong> <span>' + esc(ai.design) + '</span></div>');
    }
    if (ai.mainResult) {
      h.push('  <div class="rmd-pico-line"><strong>Main result:</strong> <span>' + esc(ai.mainResult) + '</span></div>');
    }
    if (ai.conclusion) {
      h.push('  <div class="rmd-pico-line"><strong>Conclusion:</strong> <span>' + esc(ai.conclusion) + '</span></div>');
    }
    if (costMt != null && SMD.pricing && SMD.pricing.formatMt) {
      h.push('  <div class="rmd-ai-charged" role="status">Charged: ' + esc(SMD.pricing.formatMt(costMt)) + (costMt === 0 ? " (cached)" : "*") + '</div>');
    }
    h.push('</div>');
    return h.join("\n");
  }

  function enrichFlag(key) {
    try {
      return typeof G.localStorage !== "undefined" && G.localStorage.getItem(key) !== "0";
    } catch (e) {
      return false;
    }
  }

  function fmtEnrichDate(iso) {
    var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return "";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var mi = parseInt(m[2], 10) - 1;
    if (mi < 0 || mi > 11) return "";
    return parseInt(m[3], 10) + " " + months[mi] + " " + m[1];
  }

  function retractionLabel(status) {
    return status === "expression_of_concern" ? "Expression of concern" : "Retracted";
  }

  function retractionBadgeHtml(r, withCredit) {
    if (!r || (r.status !== "retracted" && r.status !== "expression_of_concern")) return "";
    var eoc = r.status === "expression_of_concern";
    var date = fmtEnrichDate(r.date);
    var h = [];
    h.push('<span class="rmd-badge rmd-badge-pill rmd-retraction-badge' + (eoc ? " rmd-retraction-badge-eoc" : "") + '" title="Retraction data: Crossref / Retraction Watch">');
    h.push('<svg aria-hidden="true" focusable="false" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>');
    h.push('<span>' + esc(retractionLabel(r.status)) + (date ? " " + esc(date) : "") + '</span>');
    h.push('</span>');
    if (withCredit) {
      h.push('<span class="rmd-enrich-credit">Retraction data: Crossref / Retraction Watch');
      if (r.noticeDoi) {
        h.push(' &middot; Notice: <a class="rmd-enrich-link" href="https://doi.org/' + esc(encodeURI(r.noticeDoi)) + '" target="_blank" rel="noopener noreferrer">' + esc(r.noticeDoi) + '</a>');
      }
      h.push('</span>');
    }
    return h.join("");
  }

  function oaStatusLabel(status) {
    var s = String(status || "closed");
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function openAlexBlockHtml(work) {
    if (!work) return "";
    var h = [];
    h.push('<div class="rmd-enrich-block">');
    h.push('  <div class="rmd-enrich-title">Citation and open access</div>');
    h.push('  <div class="rmd-enrich-row"><span class="rmd-enrich-k">Cited by</span><span class="rmd-enrich-v">' + esc(Number(work.citedByCount || 0).toLocaleString()) + '</span></div>');
    h.push('  <div class="rmd-enrich-row"><span class="rmd-enrich-k">Open access</span><span class="rmd-enrich-v">' + esc(oaStatusLabel(work.oaStatus)) +
      (work.bestOaUrl ? ' &middot; <a class="rmd-enrich-link" href="' + esc(work.bestOaUrl) + '" target="_blank" rel="noopener noreferrer">Read free copy</a>' : '') + '</span></div>');
    var related = Array.isArray(work.relatedWorks) ? work.relatedWorks.slice(0, 5) : [];
    if (related.length) {
      h.push('  <div class="rmd-enrich-related-wrap">');
      h.push('    <span class="rmd-enrich-k">Related works</span>');
      h.push('    <ul class="rmd-enrich-related" role="list">');
      for (var i = 0; i < related.length; i++) {
        var item = related[i] || {};
        var href = item.doi ? "https://doi.org/" + encodeURIComponent(item.doi) : (item.id ? "https://openalex.org/" + encodeURIComponent(item.id) : "");
        h.push('      <li>');
        if (href) h.push('<a class="rmd-enrich-link" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title || "Untitled work") + '</a>');
        else h.push('<span>' + esc(item.title || "Untitled work") + '</span>');
        if (item.year) h.push(' <span class="rmd-enrich-year">(' + esc(item.year) + ')</span>');
        h.push('      </li>');
      }
      h.push('    </ul>');
      h.push('  </div>');
    }
    h.push('  <div class="rmd-enrich-credit">Data: OpenAlex</div>');
    h.push('</div>');
    return h.join("\n");
  }

  function pickWork(works, doi, pmid) {
    var wantDoi = String(doi || "").toLowerCase();
    var wantPmid = String(pmid || "");
    for (var i = 0; i < works.length; i++) {
      var w = works[i] || {};
      if (wantDoi && String(w.doi || "").toLowerCase() === wantDoi) return w;
      if (wantPmid && String(w.pmid || "") === wantPmid) return w;
    }
    return works.length === 1 ? works[0] : null;
  }

  /* Enrichment is opt-in per device. With the flag off nothing is requested;
   * with it on, a missing key, provider failure or "none" leaves the slots
   * empty so no error banner or empty box appears. */
  function hydrateCardEnrichment(cardEl, card) {
    if (!cardEl || !card || !SMD.api || typeof SMD.api.request !== "function") return;
    var badgeHost = cardEl.querySelector('[data-rmd-enrich-badge]');
    var blockHost = cardEl.querySelector('[data-rmd-enrich]');
    var doi = card.doi ? String(card.doi) : "";
    var pmid = card.pmid ? String(card.pmid) : "";

    if (enrichFlag("smd_research_retraction") && doi) {
      SMD.api.request("POST", "/v1/enrich/retraction", { doi: doi })
        .then(function (data) {
          if (!data || !data.available || !data.retraction) return;
          var html = retractionBadgeHtml(data.retraction, true);
          if (html && badgeHost && badgeHost.parentNode) badgeHost.innerHTML = html;
        })
        .catch(function () {});
    }

    if (enrichFlag("smd_research_openalex") && (doi || pmid)) {
      var req = {};
      if (doi) req.doi = doi;
      if (pmid) req.pmid = pmid;
      SMD.api.request("POST", "/v1/enrich/openalex", req)
        .then(function (data) {
          if (!data || !data.available || !data.works || !data.works.length) return;
          var work = pickWork(data.works, doi, pmid);
          if (work && blockHost && blockHost.parentNode) blockHost.innerHTML = openAlexBlockHtml(work);
        })
        .catch(function () {});
    }
  }

  /* Renders the Study Card into target container */
  function renderCard(container, card, opts) {
    if (!container || !card) return;
    injectCSS();
    currentCard = card;
    opts = opts || {};
    var project = opts.project || (SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null);
    var pid = opts.pid || (project ? (project.serverId || project.id) : "");
    var role = opts.role || (project && project.role) || "owner";
    var isViewer = (role === "viewer");
    var projectTitle = (project && project.title) ? project.title : "";

    var authors = Array.isArray(card.authors) ? card.authors : [];
    var authorStr = "";
    if (authors.length > 3) {
      authorStr = authors.slice(0, 3).join(", ") + ", et al.";
    } else if (authors.length > 0) {
      authorStr = authors.join(", ");
    }

    var metaItems = [];
    if (authorStr) metaItems.push(esc(authorStr));
    if (card.journal) metaItems.push('<em>' + esc(card.journal) + '</em>');
    if (card.year) metaItems.push('(' + esc(card.year) + ')');

    var h = [];
    h.push('<article class="rmd-papercard" data-rmd-papercard="true">');

    // Header: title + close
    h.push('  <div class="rmd-papercard-header">');
    h.push('    <h3 class="rmd-papercard-title">' + esc(card.title || "Untitled paper") + '</h3>');
    h.push('    <button type="button" class="rmd-papercard-close" data-rmd="close-papercard" aria-label="Close study card" title="Close">');
    h.push('      <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>');
    h.push('    </button>');
    h.push('  </div>');

    // Meta line
    if (metaItems.length) {
      h.push('  <div class="rmd-papercard-meta">' + metaItems.join(" &middot; ") + '</div>');
    }

    // Badges row
    h.push('  <div class="rmd-papercard-badges">');
    if (card.design && card.design.label) {
      h.push('    <span class="rmd-badge rmd-badge-pill rmd-badge-design">' + esc(card.design.label) + '</span>');
    }
    if (card.sampleSize && card.sampleSize.n != null) {
      var nStr = "n = " + Number(card.sampleSize.n).toLocaleString() + " (people studied)";
      h.push('    <span class="rmd-badge rmd-badge-pill rmd-badge-sample">' + esc(nStr) + '</span>');
    }
    if (card.freeFullText) {
      h.push('    <span class="rmd-badge rmd-badge-pill rmd-badge-free">Free full text</span>');
    }
    if (card.method === "cache") {
      h.push('    <span class="rmd-badge rmd-badge-pill rmd-token-chip rmd-token-chip-instant">Already read by someone, instant</span>');
      h.push('    <span class="rmd-badge rmd-badge-pill rmd-token-chip">0 MaiK tokens</span>');
    } else {
      h.push('    <span class="rmd-badge rmd-badge-pill rmd-token-chip">0 MaiK tokens</span>');
    }
    h.push('    <span class="rmd-enrich-retraction-slot" data-rmd-enrich-badge></span>');
    h.push('  </div>');

    // Enrichment block (retraction credit, OpenAlex signals); stays empty when hidden
    h.push('  <div class="rmd-enrich-slot" data-rmd-enrich></div>');

    // iPad 2-col / Phone 1-col container
    h.push('  <div class="rmd-papercard-columns">');

    // Left Column: Key results
    h.push('    <div class="rmd-papercard-col rmd-papercard-results">');
    h.push('      <h4 class="rmd-papercard-subheading">Key results</h4>');
    var findings = Array.isArray(card.findings) ? card.findings : [];
    var hasMetaFindings = false;
    if (findings.length > 0) {
      h.push('      <ul class="rmd-papercard-findings-list" role="list">');
      for (var fIdx = 0; fIdx < findings.length; fIdx++) {
        var finding = findings[fIdx];
        if (finding.format === "estimate" || finding.format === "counts") hasMetaFindings = true;
        var srcLabel = finding.source || "Abstract";
        var srcCls = srcLabel === "Full text" ? "rmd-finding-source rmd-finding-source-full" : "rmd-finding-source";
        h.push('      <li class="rmd-papercard-finding">');
        h.push('        <div class="rmd-finding-head">');
        if (finding.format === "estimate") {
          var effText = "";
          if (G.SMD_RESEARCH_EXPLAIN && G.SMD_RESEARCH_EXPLAIN.effect) {
            try {
              effText = G.SMD_RESEARCH_EXPLAIN.effect({
                measure: finding.measure,
                estimate: finding.estimate,
                ciLower: finding.ciLower,
                ciUpper: finding.ciUpper
              });
            } catch (e) {
              effText = finding.measure + " " + finding.estimate + " (95% CI " + finding.ciLower + " to " + finding.ciUpper + ")";
            }
          } else {
            effText = finding.measure + " " + finding.estimate + " (95% CI " + finding.ciLower + " to " + finding.ciUpper + ")";
          }
          h.push('          <div class="rmd-finding-stat">' + esc(effText) + '</div>');
        } else if (finding.format === "counts") {
          var ms = finding.measure || "RR";
          var mLab = (ms === "RR") ? "Risk ratio (RR)" : (ms === "OR" ? "Odds ratio (OR)" : ms);
          var countsText = mLab + " from counts: " + finding.events1 + "/" + finding.total1 + " vs " + finding.events2 + "/" + finding.total2;
          var calcEff = "";
          if (G.SMD_RESEARCH_ENGINE && G.SMD_RESEARCH_ENGINE.effectFromRaw) {
            try {
              var rawRes = G.SMD_RESEARCH_ENGINE.effectFromRaw({
                events1: finding.events1,
                n1: finding.total1,
                events2: finding.events2,
                n2: finding.total2
              }, ms);
              if (rawRes && !rawRes.excluded && G.SMD_RESEARCH_EXPLAIN && G.SMD_RESEARCH_EXPLAIN.effect) {
                calcEff = G.SMD_RESEARCH_EXPLAIN.effect({
                  measure: ms,
                  estimate: rawRes.effect,
                  ciLower: rawRes.ciLower,
                  ciUpper: rawRes.ciUpper
                });
              }
            } catch (err) {}
          }
          h.push('          <div class="rmd-finding-stat">' + esc(countsText) + (calcEff ? ' &middot; ' + esc(calcEff) : '') + '</div>');
        } else if (finding.format === "metric") {
          var metricText = (finding.label ? (finding.label + ": ") : "") + (finding.value || "");
          h.push('          <div class="rmd-finding-stat">' + esc(metricText) + '</div>');
        }
        h.push('          <span class="' + srcCls + '">' + esc(srcLabel) + '</span>');
        h.push('        </div>');
        if (finding.p != null && finding.p !== "" && finding.kind !== "p_value") {
          var pValStr = formatFindingP(finding.p);
          if (pValStr) h.push('        <div class="rmd-finding-p">' + esc(pValStr) + '</div>');
        }
        if (finding.quote) {
          var hlNums = Array.isArray(finding.numbers) ? finding.numbers : [finding.estimate, finding.ciLower, finding.ciUpper, finding.events1, finding.total1, finding.events2, finding.total2];
          h.push('        <div class="rmd-finding-quote smd-books-keep">' + highlightNumbers(finding.quote, hlNums) + '</div>');
        }
        h.push('      </li>');
      }
      h.push('      </ul>');
    } else {
      h.push('      <p class="rmd-papercard-muted">No key quantitative findings extracted directly from abstract.</p>');
    }
    h.push('    </div>');

    // Right Column: Summary
    h.push('    <div class="rmd-papercard-col rmd-papercard-summary">');
    h.push('      <h4 class="rmd-papercard-subheading">Summary</h4>');
    var sections = Array.isArray(card.sections) ? card.sections : [];
    if (sections.length > 0) {
      h.push('      <div class="rmd-papercard-sections">');
      for (var sIdx = 0; sIdx < sections.length; sIdx++) {
        var sec = sections[sIdx];
        h.push('        <div class="rmd-papercard-section-item">');
        h.push('          <strong class="rmd-section-label">' + esc(sec.label) + '</strong>');
        h.push('          <div class="rmd-collapsed-text" data-rmd-sec-text="' + sIdx + '">' + esc(sec.text) + '</div>');
        h.push('          <button type="button" class="rmd-more-btn" data-rmd-sec-toggle="' + sIdx + '">More</button>');
        h.push('        </div>');
      }
      h.push('      </div>');
    } else {
      h.push('      <p class="rmd-papercard-muted">No structured summary sections available.</p>');
    }
    h.push('    </div>');

    h.push('  </div>'); // .rmd-papercard-columns

    // Conclusion
    if (card.conclusion) {
      h.push('  <div class="rmd-papercard-conclusion">');
      h.push('    <h4 class="rmd-papercard-subheading">Conclusion (what the authors concluded)</h4>');
      h.push('    <p class="rmd-papercard-conclusion-text">' + esc(card.conclusion) + '</p>');
      h.push('  </div>');
    }

    // Explain with MaiK affordance
    var needsExplain = (!card.structured || !hasMetaFindings);
    if ((needsExplain && !isViewer) || card.ai) {
      h.push('  <div class="rmd-papercard-explain-box" id="rmdPaperCardExplainBox">');
      if (card.ai) {
        h.push(renderPicoHtml(card.ai, card._explainCostMt));
      } else {
        var explainCostTxt = (SMD.pricing && SMD.pricing.quoteText)
          ? SMD.pricing.quoteText("paper_card_explain", { free: !!(project && project.tutorial) })
          : "Checking live server estimate...";
        h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="explain-study">');
        h.push('      <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>');
        h.push('      <span>Explain with MaiK</span>');
        h.push('    </button>');
        h.push('    <p class="rmd-ai-cost" data-rmd-cost-task="paper_card_explain" data-rmd-cost-free="' + ((project && project.tutorial) ? "1" : "0") + '" style="margin-top:6px;">' + esc(explainCostTxt) + '</p>');
        if (!(project && project.tutorial) && SMD.pricing && SMD.pricing.ensureLoaded) SMD.pricing.ensureLoaded();
      }
      h.push('  </div>');
    }

    h.push('  <div class="rmd-papercard-outcome-prompt" style="display:none;" id="rmdCardOutcomePrompt">');
    h.push('    <label class="rmd-paste-title-lbl" for="rmd_card_outcome_field">What result are you combining?</label>');
    h.push('    <input type="text" id="rmd_card_outcome_field" class="rmd-paste-input" placeholder="e.g. confirmed tuberculosis at any follow-up" />');
    h.push('    <div class="rmd-paste-hint">The outcome you want to pool across studies. We use it to find the right numbers.</div>');
    h.push('    <div class="rmd-papercard-outcome-err" id="rmdCardOutcomeErr" style="display:none;" role="alert"></div>');
    h.push('    <div style="display:flex;gap:8px;margin-top:6px;">');
    h.push('      <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="confirm-outcome-add">Confirm and add</button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="cancel-outcome-add">Cancel</button>');
    h.push('    </div>');
    h.push('  </div>');
    h.push('  <div class="rmd-papercard-add-status" id="rmdCardAddStatus" aria-live="polite"></div>');

    // Buttons
    h.push('  <div class="rmd-papercard-actions">');
    if (card._added) {
      h.push('    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="card-add-study" disabled="disabled">');
      h.push('      <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"></polyline></svg>');
      h.push('      <span>Added to studies</span>');
      h.push('    </button>');
    } else {
      h.push('    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="card-add-study">');
      h.push('      <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>');
      h.push('      <span>Add to my studies</span>');
      h.push('    </button>');
    }
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="card-open-paper">');
    h.push('      <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>');
    h.push('      <span>Open paper</span>');
    h.push('    </button>');
    if (card.doi) {
      h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="card-get-pdf">');
      h.push('      <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>');
      h.push('      <span>Get PDF</span>');
      h.push('    </button>');
    }
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="card-copy-summary">');
    h.push('      <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>');
    h.push('      <span>Copy summary</span>');
    h.push('    </button>');
    h.push('  </div>');

    /* F-20: the card record is fetched through the PubMed, Crossref and Europe
     * PMC lookup chain, so all three required credit lines appear here. OpenAlex
     * and retraction credits render in the enrichment block above. */
    if (SMD.sources && SMD.sources.creditHtml) {
      h.push(SMD.sources.creditHtml(["pubmed", "europe_pmc", "crossref"], null, { attr: 'data-rmd="card-sources-credit"' }));
    }

    h.push('</article>'); // .rmd-papercard

    container.innerHTML = h.join("\n");

    // Bind card events
    var cardEl = container.querySelector('[data-rmd-papercard="true"]');
    if (!cardEl) return;

    // Close button
    var closeBtn = cardEl.querySelector('[data-rmd="close-papercard"]');
    if (closeBtn) {
      closeBtn.onclick = function () {
        currentCard = null;
        container.innerHTML = "";
        if (opts.onClose) opts.onClose();
      };
    }

    // More / Less toggles on sections
    var moreBtns = cardEl.querySelectorAll('[data-rmd-sec-toggle]');
    for (var mb = 0; mb < moreBtns.length; mb++) {
      (function (btn) {
        btn.onclick = function () {
          var idx = btn.getAttribute("data-rmd-sec-toggle");
          var textEl = cardEl.querySelector('[data-rmd-sec-text="' + idx + '"]');
          if (!textEl) return;
          if (textEl.className === "rmd-collapsed-text") {
            textEl.className = "rmd-expanded-text";
            btn.textContent = "Less";
          } else {
            textEl.className = "rmd-collapsed-text";
            btn.textContent = "More";
          }
        };
      })(moreBtns[mb]);
    }

    // Open Paper button
    var openBtn = cardEl.querySelector('[data-rmd="card-open-paper"]');
    if (openBtn) {
      openBtn.onclick = function () {
        var openUrl = card.url || (card.doi ? "https://doi.org/" + encodeURIComponent(card.doi) : (card.pmid ? "https://pubmed.ncbi.nlm.nih.gov/" + encodeURIComponent(card.pmid) + "/" : ""));
        if (openUrl) G.open(openUrl, "_blank", "noopener,noreferrer");
      };
    }

    // Get PDF button - run the DOI -> PDF ladder, then download/open the bytes.
    var pdfBtn = cardEl.querySelector('[data-rmd="card-get-pdf"]');
    if (pdfBtn) {
      pdfBtn.onclick = function () {
        if (!card.doi || pdfBtn.getAttribute("data-busy") === "1") return;
        var label = pdfBtn.querySelector("span");
        var prevHtml = pdfBtn.innerHTML;
        pdfBtn.setAttribute("data-busy", "1");
        pdfBtn.disabled = true;
        pdfBtn.innerHTML = '<svg class="rmd-calm-spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg> <span>Finding PDF...</span>';
        var note = cardEl.querySelector('[data-rmd="card-pdf-note"]');
        if (note) note.remove();

        fetchPdfBinary(pid, card.doi, card.title).then(function (res) {
          saveBlob(res.blob, res.filename || slugFilename(card.title, card.doi), card.title);
          pdfBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"></polyline></svg> <span>' + (res.source === "cache" ? "Opened from cache" : "PDF ready") + '</span>';
          var n = cardEl.querySelector('[data-rmd="card-pdf-note"]');
          if (!n) {
            n = D.createElement("div");
            n.setAttribute("data-rmd", "card-pdf-note");
            n.className = "rmd-paste-hint";
            var actionsRow = pdfBtn.parentNode;
            (actionsRow && actionsRow.appendChild) ? actionsRow.appendChild(n) : null;
          }
          if (n) {
            var srcLabel = ({ cache: "cached copy", unpaywall: "open access (Unpaywall)", epmc: "Europe PMC full text", scibot: "via SCI-Bot", scihub: "Sci-Hub" })[res.source] || res.source;
            n.textContent = srcLabel ? ("Source: " + srcLabel) : "";
          }
          setTimeout(function () { pdfBtn.innerHTML = prevHtml; pdfBtn.disabled = false; pdfBtn.removeAttribute("data-busy"); }, 2500);
        }).catch(function (err) {
          pdfBtn.innerHTML = prevHtml; pdfBtn.disabled = false; pdfBtn.removeAttribute("data-busy");
          var msg = err && err.code === "no_pdf" ? "No PDF found for this DOI yet. It may be too new or behind a mirror that is down." : ((err && err.message) || "Could not fetch the PDF.");
          var n2 = cardEl.querySelector('[data-rmd="card-pdf-note"]');
          if (!n2) {
            n2 = D.createElement("div");
            n2.setAttribute("data-rmd", "card-pdf-note");
            n2.className = "rmd-banner rmd-banner-warn";
            pdfBtn.parentNode && pdfBtn.parentNode.appendChild(n2);
          }
          if (n2) n2.innerHTML = '<span>' + esc(msg) + '</span>';
        });
      };
    }

    // Copy Summary button
    var copyBtn = cardEl.querySelector('[data-rmd="card-copy-summary"]');
    if (copyBtn) {
      copyBtn.onclick = function () {
        var summaryText = buildPlainTextSummary(card);
        copyBtn.innerHTML = '<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"></polyline></svg> <span>Copied</span>';
        copyTextToClipboard(summaryText, function () {});
        setTimeout(function () {
          copyBtn.innerHTML = '<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg> <span>Copy summary</span>';
        }, 2000);
      };
    }

    // Explain with MaiK
    var explainInFlight = false;
    function runExplain() {
      var explainBox = cardEl.querySelector("#rmdPaperCardExplainBox");
      if (!explainBox || explainInFlight) return;
      explainInFlight = true;
      explainBox.innerHTML = '<div class="rmd-papercard-calm-loading" role="status"><svg aria-hidden="true" focusable="false" class="rmd-calm-spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg> <span>Explaining with MaiK</span></div>';

      var body = {};
      if (card.pmid) body.pmid = card.pmid;
      if (card.doi) body.doi = card.doi;
      var explainUrl = pid ? ("/v1/projects/" + encodeURIComponent(pid) + "/paper-card/explain") : "/v1/paper-card/explain";

      var settled = false;
      var safetyTimer = setTimeout(function () {
        if (settled) return;
        settled = true;
        explainInFlight = false;
        explainBox.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>MaiK is taking longer than usual. Try again.</span><button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="explain-study">Try again</button></div>';
        bindExplainBtn();
      }, 95000);

      try {
        if (!SMD.api || typeof SMD.api.request !== "function") {
          throw new Error("Research service is not ready. Try again.");
        }
        SMD.api.request("POST", explainUrl, body)
          .then(function (data) {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            explainInFlight = false;
            var ai = (data && data.card && data.card.ai) || (data && data.ai);
            if (!ai) {
              explainBox.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>MaiK did not return a summary. Try again.</span><button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="explain-study">Try again</button></div>';
              bindExplainBtn();
              return;
            }
            card.ai = ai;
            card._explainCostMt = (SMD.pricing && SMD.pricing.chargeMtFromResponse) ? SMD.pricing.chargeMtFromResponse(data) : null;
            currentCard = card;
            explainBox.innerHTML = renderPicoHtml(ai, card._explainCostMt);
          })
          .catch(function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            explainInFlight = false;
            if (err && (err.status === 402 || err.code === "insufficient_credits")) {
              explainBox.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><strong>You need more MaiK tokens for this step.</strong><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="credits">Add tokens</button></div>';
            } else if (err && (err.status === 400 || err.code === "not_needed")) {
              explainBox.innerHTML = '<div class="rmd-banner rmd-banner-warn" role="status"><span>' + esc(err.message || "An explanation is not needed for this study.") + '</span></div>';
            } else {
              var f = (SMD.p2 && SMD.p2.friendlyError) ? SMD.p2.friendlyError(err) : { message: (err && err.message) || "Explanation failed." };
              explainBox.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>' + esc(f.message) + '</span><button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="explain-study">Try again</button></div>';
              bindExplainBtn();
            }
          });
      } catch (syncErr) {
        if (!settled) {
          settled = true;
          clearTimeout(safetyTimer);
          explainInFlight = false;
          explainBox.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>' + esc((syncErr && syncErr.message) || "Explanation failed.") + '</span><button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="explain-study">Try again</button></div>';
          bindExplainBtn();
        }
      }
    }
    function bindExplainBtn() {
      var btn = cardEl.querySelector('[data-rmd="explain-study"]');
      if (btn) btn.onclick = runExplain;
    }
    bindExplainBtn();

    // Add to my studies
    var addBtn = cardEl.querySelector('[data-rmd="card-add-study"]');
    var outcomePrompt = cardEl.querySelector("#rmdCardOutcomePrompt");
    var outcomeField = cardEl.querySelector("#rmd_card_outcome_field");
    var outcomeErr = cardEl.querySelector("#rmdCardOutcomeErr");
    var addStatus = cardEl.querySelector("#rmdCardAddStatus");
    var confirmAddBtn = cardEl.querySelector('[data-rmd="confirm-outcome-add"]');
    var cancelAddBtn = cardEl.querySelector('[data-rmd="cancel-outcome-add"]');
    var addInFlight = false;

    function restoreAddBtn() {
      if (!addBtn) return;
      addBtn.removeAttribute("disabled");
      addBtn.innerHTML = '<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> <span>Add to my studies</span>';
    }

    function showAddBanner(html) {
      if (addStatus) addStatus.innerHTML = html || "";
    }

    function markAdded(res) {
      card._added = true;
      if (addBtn) {
        addBtn.innerHTML = '<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"></polyline></svg> <span>Added to studies</span>';
        addBtn.setAttribute("disabled", "disabled");
      }
      if (outcomePrompt) outcomePrompt.style.display = "none";
      var dest = projectTitle ? ("Added to " + projectTitle) : "Added to studies";
      showAddBanner('<div class="rmd-banner rmd-banner-info" role="status"><span>' + esc(dest) + '</span></div>');
      if (opts.onAdded) {
        try { opts.onAdded(res); } catch (cbErr) {}
      }
    }

    function showAddError(err, fallbackMsg) {
      restoreAddBtn();
      if (err && (err.status === 402 || err.code === "insufficient_credits")) {
        showAddBanner('<div class="rmd-banner rmd-banner-error" role="alert"><strong>You need more MaiK tokens for this step.</strong><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="credits">Add tokens</button></div>');
        return;
      }
      var f = (SMD.p2 && SMD.p2.friendlyError && err && (err.code || err.status))
        ? SMD.p2.friendlyError(err)
        : { message: (err && err.message) || fallbackMsg || "Could not add study." };
      showAddBanner('<div class="rmd-banner rmd-banner-error" role="alert"><span>' + esc(f.message) + '</span></div>');
    }

    function performAutoAdd(outcomeVal) {
      if (!addBtn || addInFlight || card._added) return;
      showAddBanner("");
      if (outcomeErr) { outcomeErr.style.display = "none"; outcomeErr.textContent = ""; }
      if (outcomePrompt) outcomePrompt.style.display = "none";

      if (!pid && project && project.id) {
        try {
          var localAdded = addLocalStudyFromCard(project, card, outcomeVal);
          if (localAdded) {
            markAdded({ status: "filled", study: localAdded });
            return;
          }
        } catch (localErr) {
          showAddError(localErr, "Could not save study locally.");
          return;
        }
      }
      if (!pid) {
        showAddBanner('<div class="rmd-banner rmd-banner-info" role="status"><span>Open or create a project first to add this study to your project list.</span><button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="projects">Open Projects</button></div>');
        return;
      }
      if (!card.pmid && !card.doi) {
        if (project && project.id) {
          var noIdAdded = addLocalStudyFromCard(project, card, outcomeVal);
          if (noIdAdded) {
            markAdded({ status: "filled", study: noIdAdded });
            return;
          }
        }
        showAddError({ message: "This study has no PubMed ID (PMID) or DOI to add automatically." });
        return;
      }

      addInFlight = true;
      addBtn.setAttribute("disabled", "disabled");
      addBtn.innerHTML = '<svg aria-hidden="true" focusable="false" class="rmd-calm-spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg> <span>Adding...</span>';

      var item = {};
      if (card.pmid) item.pmid = card.pmid;
      if (card.doi) item.doi = card.doi;

      var settled = false;
      var safetyTimer = setTimeout(function () {
        if (settled) return;
        settled = true;
        addInFlight = false;
        showAddError({ code: "timeout", status: 408, message: "MaiK is taking longer than usual. Try again." });
      }, 95000);

      var reqBody = { items: [item], outcome: outcomeVal };
      try {
        if (!SMD.api || typeof SMD.api.request !== "function") {
          throw new Error("Research service is not ready. Try again.");
        }
        SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(pid) + "/studies/auto-add", reqBody)
          .then(function (data) {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            addInFlight = false;
            try {
              var res = (data && data.results && data.results[0]) || null;
              if (res && res.status === "filled" && res.study) {
                if (SMD.store && SMD.store.adoptServerStudy) {
                  SMD.store.adoptServerStudy((project && project.id) || pid, res.study);
                }
                markAdded(res);
              } else {
                var msg = (res && res.message) || "Could not extract the numbers from this paper automatically. Open Studies in your project to add them manually.";
                showAddError({ message: msg });
              }
            } catch (thenErr) {
              showAddError(thenErr, "Could not save study to your project.");
            }
          })
          .catch(function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            addInFlight = false;
            showAddError(err);
          });
      } catch (syncErr) {
        if (!settled) {
          settled = true;
          clearTimeout(safetyTimer);
          addInFlight = false;
          showAddError(syncErr);
        }
      }
    }

    if (addBtn) {
      addBtn.onclick = function () {
        if (addInFlight || card._added) return;
        showAddBanner("");
        var existingOutcome = (project && (project.outcome || project.primaryOutcome || (project.outcomes && project.outcomes.primary))) || "";
        if (existingOutcome) {
          performAutoAdd(existingOutcome);
        } else {
          if (outcomePrompt) outcomePrompt.style.display = "block";
          if (outcomeField) outcomeField.focus();
        }
      };
    }

    if (confirmAddBtn) {
      confirmAddBtn.onclick = function () {
        var typed = outcomeField ? outcomeField.value.trim() : "";
        if (!typed) {
          if (outcomeErr) {
            outcomeErr.textContent = "Enter the outcome you want to combine first.";
            outcomeErr.style.display = "block";
          }
          if (outcomeField) outcomeField.focus();
          return;
        }
        if (outcomeErr) { outcomeErr.style.display = "none"; outcomeErr.textContent = ""; }
        if (project) project.outcome = typed;
        performAutoAdd(typed);
      };
    }

    if (cancelAddBtn) {
      cancelAddBtn.onclick = function () {
        if (outcomeErr) { outcomeErr.style.display = "none"; outcomeErr.textContent = ""; }
        if (outcomePrompt) outcomePrompt.style.display = "none";
      };
    }

    hydrateCardEnrichment(cardEl, card);
  }

  /* Strip invisible characters, duplicated side-by-side pasted URLs, and spaces after "10." in DOIs. */
  function cleanInputLink(raw) {
    var s = String(raw || "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    if (!s) return "";
    var firstProto = s.search(/https?:\/\//i);
    if (firstProto >= 0) {
      var rest = s.slice(firstProto + 8);
      var secondProto = rest.search(/https?:\/\//i);
      if (secondProto >= 0) {
        var prefix = rest.slice(0, secondProto);
        if (prefix.indexOf("?") < 0) s = s.slice(firstProto, firstProto + 8 + secondProto).trim();
      }
    }
    s = s.replace(/\b10\.\s+(\d{4,9})\s*\/\s*(\S+)/gi, "10.$1/$2");
    s = s.replace(/\b10\.(\d{4,9})\s*\/\s+(\S+)/gi, "10.$1/$2");
    return s;
  }

  function addLocalStudyFromCard(project, card, outcomeVal) {
    var addFn = SMD.store && (SMD.store.createStudy || SMD.store.addStudy);
    if (!addFn || !project) return null;
    var authors = Array.isArray(card.authors) ? card.authors : [];
    var firstAuthor = authors[0] ? String(authors[0]).split(/\s+/)[0] : (card.title || "Study").slice(0, 18);
    var label = firstAuthor + (card.year ? " " + card.year : "");
    var findings = Array.isArray(card.findings) ? card.findings : [];
    var f0 = findings[0] || {};
    var measure = f0.measure || "RR";
    var inputs;
    if (f0.format === "counts" && f0.events1 != null && f0.total1 != null) {
      inputs = { events1: f0.events1, n1: f0.total1, events2: f0.events2 || 0, n2: f0.total2 || 0 };
    } else if (f0.format === "estimate" && f0.estimate != null) {
      inputs = { effect: f0.estimate, ciLower: f0.ciLower, ciUpper: f0.ciUpper };
    } else {
      inputs = { effect: 1, ciLower: 0.5, ciUpper: 2 };
    }
    var citation = formatCitationLine(card);
    return addFn(project.id, {
      label: label,
      measure: measure,
      inputs: inputs,
      locator: {
        kind: "manual",
        citation: citation,
        section: f0.source || "Abstract",
        quote: f0.quote || card.conclusion || (card.title || ""),
        doi: card.doi || "",
        pmid: card.pmid || "",
        outcome: outcomeVal || ""
      },
      verified: false
    });
  }

  function resolveServerPid(opts, project) {
    if (project && project.serverId) return project.serverId;
    if (!project && opts && opts.pid) return opts.pid;
    return "";
  }

  /* Mounts the Paste a study link box into container */
  function mountPasteBox(container, opts) {
    if (!container) return;
    injectCSS();
    opts = opts || {};

    var h = [];
    h.push('<div class="rmd-paste-card-box">');
    h.push('  <div class="rmd-paste-row">');
    h.push('    <label class="rmd-paste-title-lbl" for="rmd_paste_link_input">Paste a study link or DOI</label>');
    h.push('    <div class="rmd-paste-input-row">');
    h.push('      <input type="text" id="rmd_paste_link_input" class="rmd-paste-input" data-rmd="paste-link-input" placeholder="Paste a PubMed link, doi.org, bare DOI (10.xxxx), PMC or journal link" autocomplete="off" />');
    h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-read" data-rmd="read-study">Read study</button>');
    h.push('    </div>');
    h.push('    <div class="rmd-paste-hint">Works with or without https://, PubMed, doi.org, bare DOIs (10.xxxx/...), PMID, PMC and Europe PMC. Free: no MaiK tokens.</div>');
    h.push('  </div>');
    h.push('  <div class="rmd-papercard-status-target"></div>');
    h.push('  <div class="rmd-papercard-render-target"></div>');
    h.push('</div>');

    container.innerHTML = h.join("\n");

    var input = container.querySelector('[data-rmd="paste-link-input"]');
    var btn = container.querySelector('[data-rmd="read-study"]');
    var statusTarget = container.querySelector(".rmd-papercard-status-target");
    var renderTarget = container.querySelector(".rmd-papercard-render-target");
    var reqSeq = 0;

    if (opts.initialLink && input) {
      input.value = cleanInputLink(opts.initialLink);
    }
    if (currentCard && !opts.autoRead) {
      renderCard(renderTarget, currentCard, opts);
    }

    function requestCard(pid, link) {
      var endpoint = pid ? ("/v1/projects/" + encodeURIComponent(pid) + "/paper-card") : "/v1/paper-card";
      return SMD.api.request("POST", endpoint, { link: link }).catch(function (err) {
        if (pid && err && (err.code === "project_not_found" || err.status === 404) && err.code !== "paper_not_found") {
          return SMD.api.request("POST", "/v1/paper-card", { link: link });
        }
        throw err;
      });
    }

    function doRead(rawLink) {
      var link = cleanInputLink(rawLink);
      if (!link) return;
      if (input && input.value !== link) input.value = link;
      var mySeq = ++reqSeq;
      statusTarget.innerHTML = '<div class="rmd-papercard-calm-loading" role="status"><svg class="rmd-calm-spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg> <span>Reading the study</span></div>';
      renderTarget.innerHTML = "";

      var project = opts.project || (SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null);
      var pid = resolveServerPid(opts, project);

      requestCard(pid, link)
        .then(function (data) {
          if (mySeq !== reqSeq) return;
          statusTarget.innerHTML = "";
          var card = (data && data.card) || data;
          renderCard(renderTarget, card, {
            project: project,
            pid: pid,
            role: opts.role,
            onAdded: function (res) {
              if (opts.onAdded) opts.onAdded(res);
            },
            onClose: function () {
              if (opts.onClose) opts.onClose();
            }
          });
          if (opts.onCardRendered) opts.onCardRendered(card);
        })
        .catch(function (err) {
          if (mySeq !== reqSeq) return;
          statusTarget.innerHTML = "";
          var e = err || {};
          var code = e.code || "";
          var status = e.status || 0;
          if (code === "link_unrecognised" || status === 400) {
            var msg = e.message || (e.body && e.body.error && e.body.error.message) || "We could not recognise this study link. Check the link and try again.";
            statusTarget.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>' + esc(msg) + '</span></div>';
          } else if (code === "paper_not_found") {
            statusTarget.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>We could not find this study. Check the link or try pasting just the DOI (10.xxxx/...) or PMID.</span></div>';
          } else if (status === 401 || code === "unauthorized") {
            statusTarget.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>Please sign in to look up online studies.</span></div>';
          } else if (status === 404) {
            statusTarget.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>We could not find this study. Check the link.</span></div>';
          } else {
            var f = (SMD.p2 && SMD.p2.friendlyError) ? SMD.p2.friendlyError(err) : { message: e.message || "Something went wrong on our side." };
            statusTarget.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert"><span>' + esc(f.message) + '</span></div>';
          }
        });
    }

    if (input) {
      input.addEventListener("paste", function (ev) {
        var pastedText = "";
        if (ev && ev.clipboardData && ev.clipboardData.getData) {
          try { pastedText = ev.clipboardData.getData("text"); } catch (e) {}
        }
        if (pastedText) {
          if (ev.preventDefault) ev.preventDefault();
          var cleaned = cleanInputLink(pastedText);
          input.value = cleaned;
          if (cleaned) doRead(cleaned);
          return;
        }
        setTimeout(function () {
          var laterVal = cleanInputLink(input.value || "");
          if (laterVal) {
            input.value = laterVal;
            doRead(laterVal);
          }
        }, 0);
      });

      input.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.keyCode === 13) {
          ev.preventDefault();
          doRead(input.value);
        }
      });
    }

    if (btn) {
      btn.onclick = function () {
        if (input) doRead(input.value);
      };
    }

    if (opts.autoRead && opts.initialLink) {
      doRead(opts.initialLink);
    }

    return { read: doRead };
  }

  function renderReadStudyScreen(container, params) {
    if (!container) return;
    injectCSS();
    var p = params || {};
    var project = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    var h = [];
    h.push('<div class="rmd-p2-screen" id="rmdReadStudyScreen">');
    h.push('  <div class="rmd-screen-header">');
    h.push('    <div>');
    h.push('      <h2 class="rmd-screen-title">Read a study</h2>');
    h.push('      <p class="rmd-screen-subtitle">Paste any PubMed URL, doi.org link, bare DOI (10.xxxx/...), PMID, PMC ID, or journal page link to get a structured clinical summary for free.</p>');
    h.push('    </div>');
    h.push('  </div>');
    h.push('  <div class="rmd-readstudy-paste-wrap" id="rmdReadStudyWrap"></div>');
    h.push('</div>');
    container.innerHTML = h.join("\n");

    var wrap = container.querySelector("#rmdReadStudyWrap");
    if (wrap) {
      mountPasteBox(wrap, {
        project: project,
        pid: project && project.serverId ? project.serverId : "",
        initialLink: p.link || "",
        autoRead: !!p.link
      });
    }
  }

  SMD.screens = SMD.screens || {};
  SMD.screens["read-study"] = { render: renderReadStudyScreen };

  function slugFilename(name, doi) {
    var base = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
    if (!base && doi) base = String(doi).replace(/[/]/g, "_");
    return (base || "paper") + ".pdf";
  }

  /* POST /papers/fetch-pdf and read the raw PDF bytes + headers. apiRequest only parses JSON,
   * so we build an authenticated fetch here that mirrors it but keeps the blob. */
  function fetchPdfBinary(pid, doi, title) {
    var tokenP;
    try {
      var u = G.SMD_AUTH && G.SMD_AUTH.currentUser;
      tokenP = (u && u.getIdToken) ? u.getIdToken() : Promise.resolve(null);
    } catch (e) { tokenP = Promise.resolve(null); }
    return Promise.resolve(tokenP).then(function (token) {
      /* Content-Type is load-bearing on the phone: CapacitorHttp's iOS bridge only sets an HTTP body
       * when the request carries a Content-Type, so without it the server sees an empty body and
       * answers 400 invalid_body ("Invalid PDF payload"). */
      var headers = { "Accept": "application/pdf", "Content-Type": "application/json" };
      if (token) headers["Authorization"] = "Bearer " + token;
      return G.fetch("/api/research/v1/projects/" + encodeURIComponent(pid) + "/papers/fetch-pdf", {
        method: "POST",
        headers: headers,
        body: JSON.stringify({ doi: String(doi || "").trim(), title: String(title || "").slice(0, 300) }),
        responseType: "arraybuffer",
        readTimeout: 120000
      });
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (!res.ok) {
        return res.text().then(function (txt) {
          var env = {}; try { env = JSON.parse(txt).error || {}; } catch (e) {}
          var err = new Error(env.message || ("No PDF returned (HTTP " + res.status + ")."));
          err.status = res.status; err.code = env.code || ("http_" + res.status);
          throw err;
        });
      }
      return res.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf);
        if (bytes.byteLength < 5120 || String(bytes[0]) !== "%" || String(bytes[3]) !== "F") {
          throw Object.assign(new Error("The PDF came back unreadable. Try again."), { code: "bad_pdf" });
        }
        var fn = res.headers.get("x-rmd-filename") || "";
        try { fn = decodeURIComponent(fn); } catch (e) {}
        return { blob: new Blob([bytes], { type: "application/pdf" }), filename: fn, source: res.headers.get("x-rmd-source") || "" };
      });
    }).catch(function (e) {
      if (e && e.code) throw e;
      var net = new Error("Cannot reach the research service. Check your connection and retry.");
      net.code = "network"; throw net;
    });
  }

  function saveBlob(blob, filename, title) {
    /* Native: SMD.p2.saveFile writes to the app cache and opens the share sheet (an anchor download
     * is a no-op inside the Capacitor WebView). Web: SMD.p2.saveFile does the anchor itself. */
    if (SMD.p2 && typeof SMD.p2.saveFile === "function") {
      return SMD.p2.saveFile(filename || "paper.pdf", blob, title || filename || "paper");
    }
    try {
      if (G.URL && G.URL.createObjectURL) {
        var url = G.URL.createObjectURL(blob);
        var a = D.createElement("a");
        a.href = url; a.download = filename || "paper.pdf";
        D.body.appendChild(a); a.click();
        setTimeout(function () { try { URL.revokeObjectURL(url); a.remove(); } catch (e) {} }, 1500);
        return true;
      }
    } catch (e) {}
    /* Fallback: open inline (iOS Safari / webview). */
    var fr = new G.FileReader();
    fr.onloadend = function () { try { G.open(fr.result, "_blank"); } catch (e) {} };
    fr.readAsDataURL(blob);
    return true;
  }

  SMD.paperCard = {
    render: renderCard,
    mountPasteBox: mountPasteBox,
    injectCSS: injectCSS,
    enrich: hydrateCardEnrichment,
    normalizeLink: cleanInputLink,
    addLocalStudyFromCard: addLocalStudyFromCard
  };

})(typeof window !== "undefined" ? window : globalThis);
