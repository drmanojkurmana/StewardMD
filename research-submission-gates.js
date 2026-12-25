/* StewardMD - ResearchMD Editorial & Submission Gatekeeper Engine
 * Strict ES5 syntax only; no em/en dashes.
 * Enforces P0 export blockers and P1 submission quality checks across all 5 study types.
 */
(function (G) {
  "use strict";

  var SMD = (G.SMD_RESEARCH = G.SMD_RESEARCH || {});

  /* Standard normal CDF approximation (Abramowitz & Stegun 7.1.26) */
  function normCdf(z) {
    var x = Math.abs(Number(z) || 0) / Math.SQRT2;
    var t = 1 / (1 + 0.3275911 * x);
    var a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429;
    var erf = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
    return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
  }

  function twoSidedPFromZ(z) {
    var az = Math.abs(Number(z) || 0);
    return Math.max(1e-12, Math.min(1, 2 * (1 - normCdf(az))));
  }

  /* 1. CI <-> p <-> SE consistency check (Section 1 P0) */
  function checkCiPConsistency(opts) {
    var o = opts || {};
    var est = Number(o.estimate);
    var ciL = Number(o.ciLower);
    var ciU = Number(o.ciUpper);
    var pVal = Number(o.pValue);
    var isRatio = o.isRatio !== false;
    if (!isFinite(est) || !isFinite(ciL) || !isFinite(ciU) || ciU <= ciL) {
      return { ok: false, severity: "P0", code: "invalid_ci", message: "Confidence interval bounds are missing or invalid." };
    }
    var se, z;
    if (isRatio) {
      if (est <= 0 || ciL <= 0 || ciU <= 0) {
        return { ok: false, severity: "P0", code: "invalid_ratio_ci", message: "Ratio measure and CI bounds must be > 0." };
      }
      se = (Math.log(ciU) - Math.log(ciL)) / (2 * 1.959964);
      z = se > 0 ? Math.abs(Math.log(est) / se) : 0;
    } else {
      se = (ciU - ciL) / (2 * 1.959964);
      z = se > 0 ? Math.abs(est / se) : 0;
    }
    var impliedP = twoSidedPFromZ(z);
    if (isFinite(pVal) && pVal > 0 && pVal <= 1) {
      var crossesNull = isRatio ? (ciL <= 1 && ciU >= 1) : (ciL <= 0 && ciU >= 0);
      if (crossesNull && pVal < 0.05) {
        return {
          ok: false, severity: "P0", code: "ci_p_null_conflict",
          impliedSe: se, impliedP: impliedP,
          message: "CI (" + ciL + " to " + ciU + ") crosses null, yet reported p = " + pVal + " (< 0.05; CI-implied p = " + impliedP.toFixed(3) + ")."
        };
      }
      var relDiff = Math.abs(impliedP - pVal) / Math.max(0.005, pVal);
      if (relDiff > 0.35 && Math.abs(impliedP - pVal) > 0.01) {
        return {
          ok: false, severity: "P0", code: "ci_p_mismatch",
          impliedSe: se, impliedP: impliedP,
          message: "Reported p = " + pVal + " does not match CI-implied p = " + impliedP.toFixed(3) + " (SE = " + se.toFixed(3) + ")."
        };
      }
    }
    return { ok: true, impliedSe: se, impliedP: impliedP };
  }

  /* 2. Event-count SE plausibility check (Section 1 P0) */
  function checkEventPlausibility(opts) {
    var o = opts || {};
    var ciL = Number(o.ciLower);
    var ciU = Number(o.ciUpper);
    var e1 = Number(o.events1);
    var e2 = Number(o.events2);
    if (!isFinite(ciL) || !isFinite(ciU) || ciL <= 0 || ciU <= ciL || !isFinite(e1) || !isFinite(e2) || e1 <= 0 || e2 <= 0) {
      return { ok: true };
    }
    var impliedSe = (Math.log(ciU) - Math.log(ciL)) / (2 * 1.959964);
    var eventSe = Math.sqrt((1 / e1) + (1 / e2));
    if (impliedSe < eventSe * 0.78 && !o.justified) {
      return {
        ok: false, severity: "P0", code: "implausible_narrow_ci",
        impliedSe: impliedSe, eventSe: eventSe,
        message: "CI-implied SE (" + impliedSe.toFixed(3) + ") is materially narrower than event-based SE sqrt(1/" + e1 + " + 1/" + e2 + ") = " + eventSe.toFixed(3) + "."
      };
    }
    return { ok: true, impliedSe: impliedSe, eventSe: eventSe };
  }

  /* 3. Cross-render reconciliation check (Section 1 P0) */
  function checkCrossRenderNumbers(renderedText, resultsObj) {
    var txt = String(renderedText || "");
    var issues = [];
    if (!resultsObj || typeof resultsObj !== "object") return issues;
    var est = resultsObj.estimate;
    var i2 = resultsObj.i2;
    if (est != null && isFinite(Number(est))) {
      var estNum = Number(est);
      var reRatio = /\b(?:RR|OR|HR|pooled\s+(?:RR|OR|HR))\s*(?:=|of|was)?\s*(\d+\.\d+)\b/gi;
      var m;
      while ((m = reRatio.exec(txt)) !== null) {
        var found = Number(m[1]);
        if (isFinite(found) && Math.abs(found - estNum) > 0.04 && (!Array.isArray(resultsObj.allowedEstimates) || resultsObj.allowedEstimates.indexOf(found) < 0)) {
          issues.push({
            severity: "P0", code: "cross_render_estimate_mismatch",
            message: "Rendered estimate " + found + " conflicts with stats engine result " + estNum.toFixed(2) + "."
          });
        }
      }
    }
    if (i2 != null && isFinite(Number(i2))) {
      var i2Num = Number(i2);
      var reI2 = /\bI2\s*(?:=|of|was)?\s*(\d+(?:\.\d+)?)\s*%/gi;
      var m2;
      while ((m2 = reI2.exec(txt)) !== null) {
        var foundI2 = Number(m2[1]);
        if (isFinite(foundI2) && Math.abs(foundI2 - i2Num) > 2.0) {
          issues.push({
            severity: "P0", code: "cross_render_i2_mismatch",
            message: "Rendered I2 (" + foundI2 + "%) conflicts with stats engine I2 (" + i2Num.toFixed(1) + "%)."
          });
        }
      }
    }
    return issues;
  }

  /* 4. Matched design enforcement (Section 1 & 8 P0) */
  function checkMatchedDesign(studyType, text) {
    var stLow = String(studyType || "").toLowerCase();
    var txt = String(text || "");
    var isMatched = /\bmatched\b/i.test(stLow) || /\b1\s*:\s*1\b[^.\n]{0,40}\bmatched\b|\bmatched\s+case[- ]control\b/i.test(txt);
    if (!isMatched) return [];
    var issues = [];
    if (!/\bconditional\s+logistic\b|\bdiscordant\b|\bMcNemar\b/i.test(txt)) {
      issues.push({
        severity: "P0", code: "matched_requires_conditional",
        message: "Matched study design declared, but conditional logistic regression or discordant-pair analysis is missing."
      });
    }
    var mUnmatched = txt.match(/\bcrude\s+OR\s+(\d+\.\d+)/i);
    if (mUnmatched && !/\bdiscordant\s+pairs\b|\bMcNemar\b/i.test(txt)) {
      issues.push({
        severity: "P0", code: "unmatched_crude_or_under_matched_design",
        message: "Matched case-control reports crude OR (" + mUnmatched[1] + ") without discordant-pair / McNemar derivation."
      });
    }
    return issues;
  }

  /* 5. Dates & timeline consistency (Section 1 & 6 P0) */
  function checkTimelineConsistency(studyType, text) {
    var txt = String(text || "");
    var issues = [];
    var mEnrol = txt.match(/between\s+([A-Za-z]+\s+\d{4})\s+and\s+([A-Za-z]+\s+\d{4})/i);
    var mFut = txt.match(/(\d+)[- ]month\s+(?:prospective|follow[- ]?up)/i);
    if (mEnrol && mFut) {
      var months = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
      var p1 = mEnrol[1].trim().split(/\s+/);
      var p2 = mEnrol[2].trim().split(/\s+/);
      var m1 = months[p1[0].toLowerCase()], y1 = Number(p1[1]);
      var m2 = months[p2[0].toLowerCase()], y2 = Number(p2[1]);
      var dur = Number(mFut[1]);
      if (m1 != null && m2 != null && isFinite(y1) && isFinite(y2) && isFinite(dur)) {
        var spanMonths = (y2 - y1) * 12 + (m2 - m1) + 1;
        if (spanMonths <= dur && /completed\s+\d+[- ]month\s+(?:vital|renal|follow)/i.test(txt) && !/through\s+[A-Za-z]+\s+\d{4}/i.test(txt)) {
          issues.push({
            severity: "P0", code: "impossible_followup_timeline",
            message: "Enrolment window (" + mEnrol[1] + " to " + mEnrol[2] + ") cannot complete " + dur + "-month follow-up for late enrollees without an extended follow-up end date."
          });
        }
      }
    }
    if (/\bcase\b/i.test(String(studyType || ""))) {
      var mPres = txt.match(/\bDay\s+(\d+)\s+of\s+therapy,\s+she\s+presented\s+with\s+a\s+(\d+)[- ]day\s+history/i);
      var mStarted = txt.match(/(\d+)\s+days\s+after\s+starting/i);
      if (mPres && mStarted) {
        var presDay = Number(mPres[1]);
        var histDays = Number(mPres[2]);
        var onsetDay = presDay - histDays;
        var absDay = Number(mStarted[1]);
        if (isFinite(onsetDay) && isFinite(absDay) && Math.abs(onsetDay - absDay) > 1 && /\bdeveloped\b[^.\n]{0,40}\b(\d+)\s+days\s+after/i.test(txt)) {
          issues.push({
            severity: "P0", code: "case_onset_day_contradiction",
            message: "Onset day mismatch: Abstract says symptoms started " + absDay + " days after starting therapy, whereas presentation Day " + presDay + " minus " + histDays + "-day history implies Day " + onsetDay + "."
          });
        }
      }
    }
    return issues;
  }

  /* 6. Definition registry conflict check (Section 1 P0) */
  function checkDefinitionRegistry(text) {
    var txt = String(text || "");
    var issues = [];
    var stdrMatches = [];
    var reStdr = /sight[- ]threatening\s+(?:DR|diabetic\s+retinopathy)[^.\n]{0,60}?(\d+(?:\.\d+)?)%/gi;
    var m;
    while ((m = reStdr.exec(txt)) !== null) {
      var val = Number(m[1]);
      if (isFinite(val) && stdrMatches.indexOf(val) < 0) stdrMatches.push(val);
    }
    if (stdrMatches.length > 1) {
      issues.push({
        severity: "P0", code: "definition_conflict_stdr",
        message: "Conflicting prevalence values for 'sight-threatening DR' (" + stdrMatches.join("% vs ") + "%). Define STDR once and use consistently."
      });
    }
    return issues;
  }

  /* 7. Placeholder & identity scanner (Section 2 P0) */
  function scanPlaceholders(text) {
    var txt = String(text || "");
    var patterns = [
      { re: /_{4,}/g, label: "Blank fill line (____)" },
      { re: /\[[^\]]*(?:Ref|University|Name of|Medical College|IEC Ref|Insert|TBD|Author)[^\]]*\]/gi, label: "Bracketed placeholder" },
      { re: /\bTBD\b|\bLorem\s+ipsum\b|\bto\s+be\s+added\b/gi, label: "TBD / draft placeholder" },
      { re: /DrillBit\s*\/\s*Turnitin/i, label: "Unguided plagiarism software slash-list" }
    ];
    var hits = [];
    for (var i = 0; i < patterns.length; i++) {
      var m = txt.match(patterns[i].re);
      if (m && m.length) {
        hits.push({
          severity: "P0", code: "placeholder_detected",
          message: patterns[i].label + " found (" + m[0] + "). Fill or remove before submission export."
        });
      }
    }
    return hits;
  }

  function checkAuthorIdentity(authorsText, meta, submissionMode) {
    var raw = String(authorsText || "").trim();
    var issues = [];
    if (submissionMode && !raw) {
      issues.push({
        severity: "P0", code: "missing_real_authors",
        message: "Enter real author full names and institutional affiliations before exporting Submission PDF."
      });
    } else if (/\bStudent\s+Researcher\b|\bClinical\s+Mentor\b|\bAuthor\s+Name\b|\bStewardMD\s+Academic\s+Research\s+Collaborative\b/i.test(raw)) {
      issues.push({
        severity: "P0", code: "placeholder_author",
        message: "Placeholder author name ('Student Researcher' / 'Clinical Mentor') must be replaced with real full names, affiliations, and corresponding email."
      });
    } else if (/\bAnkit\s+Sharma\b|\b23M04189\b|\[?DEMO\s+(?:CANDIDATE|REG)/i.test(raw)) {
      issues.push({
        severity: "P0", code: "invented_demo_identity",
        message: "Sample/demo candidate identity cannot be exported in a submission package; enter real author names and registration details."
      });
    }
    if (meta && meta.requireAffiliations && !String(meta.affiliations || "").trim()) {
      issues.push({
        severity: "P0", code: "missing_affiliations",
        message: "Institutional affiliation(s) for authors are required before exporting Submission PDF."
      });
    }
    if (meta && meta.requireCorrespondingEmail && !/@/.test(String(meta.email || meta.correspondingEmail || ""))) {
      issues.push({
        severity: "P0", code: "missing_corresponding_email",
        message: "Corresponding author email address is required for submission export."
      });
    }
    return issues;
  }

  function checkArticleType(studyType, articleType) {
    var st = String(studyType || "").toLowerCase();
    var at = String(articleType || "").toLowerCase();
    if (!at) return [];
    if (st.indexOf("case report") >= 0 && at.indexOf("original article") >= 0) {
      return [{ severity: "P0", code: "wrong_article_type", message: "Article type cannot be 'Original Article' for a Case Report." }];
    }
    if ((st.indexOf("systematic review") >= 0 || st.indexOf("meta-analysis") >= 0) && at.indexOf("original article") >= 0) {
      return [{ severity: "P0", code: "wrong_article_type", message: "Article type cannot be 'Original Article' for a Systematic Review / Meta-Analysis." }];
    }
    return [];
  }

  /* 8. Claim-strength linter (Section 3 P0/P1) */
  function checkClaimStrength(studyType, text, resultsObj) {
    var st = String(studyType || "").toLowerCase();
    var txt = String(text || "");
    var issues = [];
    var isRandomised = /\b(?:rct|randomi[sz]ed|clinical\s+trial|meta-analysis|systematic\s+review)\b/i.test(st);
    if (!isRandomised) {
      if (/\bnumber\s+needed\s+to\s+treat\b|\bNNT\s*=\s*\d/i.test(txt)) {
        issues.push({
          severity: "P0", code: "causal_nnt_observational",
          message: "NNT / causal treatment effect wording is blocked for non-randomised observational studies."
        });
      }
      if (/\b(?:pathway|exposure|intervention)\s+(?:lowered|reduced|prevented|preserved)\b/i.test(txt)) {
        issues.push({
          severity: "P1", code: "causal_verb_observational",
          message: "Causal verb ('reduced/lowered/preserved') detected in non-randomised design; qualify as 'was associated with'."
        });
      }
      if (/\bcross[- ]sectional\b/i.test(txt) && /\bindependent\s+predictors?\b/i.test(txt)) {
        issues.push({
          severity: "P1", code: "cross_sectional_predictors",
          message: "Cross-sectional study uses 'predictors'; use 'correlates / associated factors' unless longitudinal."
        });
      }
    }
    var isCase = /\bcase\b/i.test(st);
    if (isCase && /\bRUCAM\b/i.test(txt) && /\|\s*Confirmed\s*\|/i.test(txt)) {
      issues.push({
        severity: "P0", code: "rucam_confirmed_overclaim",
        message: "RUCAM establishes causality probability (Probable / Highly Probable), not a 'Confirmed' table label in a DILI case report."
      });
    }
    if (resultsObj && isFinite(Number(resultsObj.ciLower)) && isFinite(Number(resultsObj.ciUpper))) {
      var isRatio = resultsObj.isRatio !== false;
      var crossesNull = isRatio ? (Number(resultsObj.ciLower) <= 1 && Number(resultsObj.ciUpper) >= 1) : (Number(resultsObj.ciLower) <= 0 && Number(resultsObj.ciUpper) >= 0);
      if (crossesNull && /\bsignificant(?:ly)?\s+(?:lowered|reduced|protective|efficacy|benefit)\b/i.test(txt)) {
        issues.push({
          severity: "P0", code: "significance_claim_crosses_null",
          message: "Text claims statistically significant benefit while the primary confidence interval crosses null."
        });
      }
      if (isFinite(Number(resultsObj.i2)) && Number(resultsObj.i2) > 75 && /(?:\bGRADE\s+certainty\s*(?:is|was|:|\|)\s*(?:rated\s+)?High\b|\+\+\+\+\s*High\b)/i.test(txt)) {
        issues.push({
          severity: "P1", code: "grade_cap_violated",
          message: "GRADE certainty cannot be 'High' when I2 > 75%; downgrade for inconsistency."
        });
      }
    }
    return issues;
  }

  /* 9. Submission PDF branding scanner (Section 2 & 11 P0) */
  function scanSubmissionPdfBranding(pdfText) {
    var txt = String(pdfText || "");
    var issues = [];
    if (/Created\s+using[\s\S]{0,120}ResearchMD|Powered\s+by[\s\S]{0,120}StewardMD/i.test(txt)) {
      issues.push({
        severity: "P0", code: "branding_in_submission_pdf",
        message: "Product branding ('Created using ResearchMD | Powered by StewardMD') must not appear in submission PDF."
      });
    }
    if (/Word\s+count:\s*Main\s+text/i.test(txt)) {
      issues.push({
        severity: "P0", code: "wordcount_header_in_submission_pdf",
        message: "Internal 'Word count:' header must not appear in submission PDF."
      });
    }
    if (/\bStudent\s+Researcher\b|\bClinical\s+Mentor\b/i.test(txt)) {
      issues.push({
        severity: "P0", code: "placeholder_author_in_submission_pdf",
        message: "Placeholder author ('Student Researcher' / 'Clinical Mentor') must not appear in submission PDF."
      });
    }
    return issues;
  }

  /* 10. Master evaluation entry point for Manuscript preflight & export */
  function evaluateManuscript(opts) {
    var o = opts || {};
    var man = o.manuscript || {};
    var proj = o.project || {};
    var secs = Array.isArray(man.sections) ? man.sections : [];
    var fullText = secs.map(function (s) { return (s.heading || "") + "\n" + (s.text || ""); }).join("\n\n");
    var issues = [];
    var isDemo = !!(proj.isTutorial || proj.tutorial || proj.isDemo || o.isDemo);
    var submissionMode = !!o.submissionMode;
    var stRaw = String(proj.study_type || proj.studyType || "");
    var stLow = stRaw.toLowerCase();
    var isCase = stLow.indexOf("case report") >= 0 || stLow.indexOf("case series") >= 0;
    var isSr = stLow.indexOf("systematic review") >= 0 || stLow.indexOf("meta-analysis") >= 0 || stLow.indexOf("meta analysis") >= 0;
    var acMeta = o.academicMeta || {};

    if (submissionMode && isDemo) {
      issues.push({
        severity: "P0", code: "demo_submission_blocked",
        message: "Demo project - start a real project with your own data and ethics approval to export a clean Submission PDF."
      });
    }
    if (submissionMode) {
      issues = issues.concat(scanPlaceholders(fullText));
      var authTxt = o.authorsText || man.authorsText || (Array.isArray(man.authors) ? man.authors.join(", ") : "");
      issues = issues.concat(checkAuthorIdentity(authTxt, o.meta || {}, true));

      if (o.requireConsentCheck || (isCase && o.consentObtained === false)) {
        var hasConsentPhrase = /written\s+informed\s+consent\s+was\s+obtained/i.test(fullText) && !/\[Author:/i.test(fullText);
        if (o.consentObtained === false || (!o.consentObtained && !hasConsentPhrase)) {
          issues.push({
            severity: "P0", code: "missing_patient_consent",
            message: "Document signed written informed patient consent (or complete Publication Consent) before exporting Submission PDF."
          });
        }
      }
      if (o.requireEthicsCheck && !o.iecWaiver) {
        var iecRef = String(acMeta.approvalNo || (o.iec && (o.iec.reference || o.iec.approvalNo)) || (o.meta && o.meta.approvalNo) || "").trim();
        var iecOk = iecRef.length >= 4 && !/\[IEC|\[Author:|Pending|____|TBD/i.test(iecRef);
        if (!iecOk) {
          issues.push({
            severity: "P0", code: "missing_ethics_approval",
            message: "Enter your Institutional Ethics Committee (IEC/IRB) approval number and date before exporting Submission PDF."
          });
        }
      }
      if (o.isThesisMode && acMeta) {
        var plagPct = String(acMeta.plagiarismPercent || "").trim();
        if (!plagPct || /____|TBD|\[/i.test(plagPct)) {
          issues.push({
            severity: "P0", code: "missing_plagiarism_report",
            message: "Enter your verified similarity index (%) from a single selected plagiarism tool before exporting Submission PDF."
          });
        }
        var plagToolVal = String(acMeta.plagiarismTool || "").trim();
        if (/DrillBit\s*\/\s*Turnitin/i.test(plagToolVal)) {
          issues.push({
            severity: "P0", code: "unguided_plagiarism_tool",
            message: "Select the actual single plagiarism tool used (e.g. DrillBit or Turnitin) rather than an unguided slash-list."
          });
        }
        var acIdentStr = [acMeta.candidate, acMeta.regNo, acMeta.guide, acMeta.hodName, acMeta.principalName].join(" ");
        if (/\bAnkit\s+Sharma\b|\b23M04189\b|\[?DEMO\s+(?:CANDIDATE|REG|GUIDE|HOD|DEAN)/i.test(acIdentStr + " " + fullText)) {
          issues.push({
            severity: "P0", code: "invented_demo_identity",
            message: "Sample/demo thesis identity fields must be replaced with your real candidate, registration, guide, and institution details."
          });
        }
      }
      if (o.requireDatasetTraceability && !isDemo) {
        var dsHash = String(o.datasetHash || man.datasetHash || "").trim();
        if (dsHash.length < 16) {
          issues.push({
            severity: "P0", code: "missing_dataset_traceability",
            message: "Upload/bind a CSV dataset or master chart so all numerical results are traced to a SHA-256 dataset hash."
          });
        }
      }
      if (!isDemo) {
        issues = issues.concat(checkDummyAttachments({
          iecLetterName: o.iecLetterName || man.iecLetterName,
          consentFileName: o.consentFileName || man.consentFileName
        }));
        var iecMetaObj = o.iecLetterMeta || man.iecLetterMeta;
        if (iecMetaObj) {
          issues = issues.concat(validateUploadedDocument(iecMetaObj, "iec", {
            iecNumber: acMeta.approvalNo || (o.iec && (o.iec.reference || o.iec.approvalNo)) || "",
            iecWaiver: !!o.iecWaiver,
            studyKeywords: o.studyKeywords || null
          }));
        }
        var conMetaObj = o.consentFileMeta || man.consentFileMeta;
        if (conMetaObj) {
          issues = issues.concat(validateUploadedDocument(conMetaObj, "consent", {
            iecNumber: acMeta.approvalNo || (o.iec && (o.iec.reference || o.iec.approvalNo)) || "",
            iecWaiver: !!o.iecWaiver,
            studyKeywords: o.studyKeywords || null
          }));
        }
        issues = issues.concat(scanManuscriptQaLanguage(fullText, { isThesisMode: !!o.isThesisMode }));
        issues = issues.concat(scanUnresolvedTemplateVariables(Array.isArray(o.pdfPages) ? o.pdfPages : fullText, { docType: "manuscript", pages: Array.isArray(o.pdfPages) ? o.pdfPages : null }));
        if (o.coverLetterText) {
          issues = issues.concat(scanUnresolvedTemplateVariables(o.coverLetterText, { docType: "cover_letter" }));
        }
        if (o.checklistText) {
          issues = issues.concat(scanUnresolvedTemplateVariables(o.checklistText, { docType: "checklist" }));
        }
        if (o.datasetStats && Array.isArray(o.datasetStats.trials) && Array.isArray(o.references) && o.references.length) {
          issues = issues.concat(checkIdentifierConsistency(o.datasetStats.trials, o.references, fullText));
        }
        if (o.datasetStats && Array.isArray(o.datasetStats.trials) && o.datasetStats.trials.length && (o.requireIdentifierVerification || o.identifierVerificationLog !== undefined)) {
          issues = issues.concat(checkIdentifierVerificationLog(o.datasetStats.trials, o.identifierVerificationLog, o.datasetHash || man.datasetHash || ""));
        }
        if (o.requireProsperoVerification || o.prosperoId || o.prosperoVerificationLog !== undefined) {
          var editorDocsConcat = [fullText, o.coverLetterText || "", o.checklistText || ""].filter(Boolean).join("\n\n");
          issues = issues.concat(checkProsperoVerificationLog(o.prosperoId || man.prosperoId || "", o.prosperoVerificationLog || man.prosperoVerificationLog, o.manuscript && o.manuscript.title, o.expectedAuthors || o.authorsText, fullText, editorDocsConcat));
        }
        if (o.requireSearchExportIntegrity || (Array.isArray(o.searchExports) && o.searchExports.length)) {
          issues = issues.concat(checkSearchExportIntegrity(o.searchExports, o.identifierVerificationLog, {
            searchThroughDate: o.searchThroughDate || man.searchThroughDate || "",
            executedAt: o.executedAt || man.executedAt || "",
            sentinelIdentifiers: o.sentinelIdentifiers || (o.srSearchLog && o.srSearchLog.sentinelIdentifiers) || null
          }));
        }
        if (o.requireSearchExportIntegrity || o.sentinelLock !== undefined) {
          issues = issues.concat(checkSentinelLockEvidence(fullText, o.sentinelLock || man.sentinelLock || null, o.executedAt || man.executedAt || ""));
        }
        if (o.requireDocumentDepth || o.enforceDepthGate) {
          issues = issues.concat(checkDocumentDepth(o.studyType || (man && man.studyType) || (o.isThesisMode ? "thesis" : ""), (man && man.sections) || o.sections, Array.isArray(o.references) ? o.references.length : o.refCount));
        }
        if (o.requirePrismaRecordDerivation || o.prismaCounts !== undefined || o.searchExports !== undefined || o.screeningRecords !== undefined) {
          issues = issues.concat(checkPrismaRecordDerivation(o.prismaCounts, o.searchExports, o.screeningRecords));
        }
        if (o.requirePrismaRecordDerivation || !!(o.screeningProvenance || man.screeningProvenance || (Array.isArray(o.screeningRecords || man.screeningRecords) && (o.screeningRecords || man.screeningRecords).length > 0))) {
          var scrRecsArg = o.screeningRecords || man.screeningRecords;
          var scrProvArg = o.screeningProvenance || man.screeningProvenance || null;
          var execAtArg = o.executedAt || man.executedAt || "";
          issues = issues.concat(checkScreeningProvenanceIntegrity(scrRecsArg, scrProvArg, fullText, execAtArg));
          issues = issues.concat(checkScreeningScopeConsistency(fullText, scrProvArg, null));
          issues = issues.concat(checkScreeningCsvEventBinding(scrRecsArg, scrProvArg, execAtArg));
          if (o.intakeProvenance || o.pdfPages) {
            issues = issues.concat(checkGreenCrossArtefactConsistency({
              manuscriptText: fullText,
              screeningProvenance: scrProvArg,
              intakeProvenance: o.intakeProvenance || null,
              pdfPages: o.pdfPages || null,
              isGreen: o.checkGreenCrossArtefacts === true
            }));
          }
        }
        if (o.redBannerCheckPdfText !== undefined) {
          issues = issues.concat(checkRedPreviewBanner(o.redBannerCheckPdfText, o.redBannerExpectBlocked !== false, o.redBannerDocType || "manuscript"));
        }
        if (o.datasetStats || man.datasetStats) {
          issues = issues.concat(checkCohortBalanceConsistency(fullText, o.datasetStats || man.datasetStats));
        }
        if (Array.isArray(o.checklistItems) && Array.isArray(o.pdfPages)) {
          issues = issues.concat(checkChecklistPageRefs(o.checklistItems, o.pdfPages));
        }
        if (Array.isArray(o.presentPackageFiles) && Array.isArray(o.requiredPackageFiles)) {
          issues = issues.concat(checkPackageCompleteness(o.presentPackageFiles, o.requiredPackageFiles));
        }
        if (o.datasetStats || man.datasetStats) {
          issues = issues.concat(checkStatisticalSanity(o.datasetStats || man.datasetStats));
        }
        issues = issues.concat(scanOpenAlexClientKeyLeak({
          manuscriptText: fullText,
          coverLetterText: o.coverLetterText || "",
          checklistText: o.checklistText || "",
          searchExports: o.searchExports || null,
          srSearchLog: o.srSearchLog || null,
          clientFilesText: o.clientFilesText || ""
        }));
      }
    }
    issues = issues.concat(checkArticleType(stRaw, o.articleType || man.articleType));
    issues = issues.concat(checkMatchedDesign(stRaw, fullText));
    issues = issues.concat(checkTimelineConsistency(stRaw, fullText));
    issues = issues.concat(checkDefinitionRegistry(fullText));
    issues = issues.concat(checkClaimStrength(stRaw, fullText, o.resultsObj));
    if (o.tableCount != null && Number(o.tableCount) >= 0) {
      issues = issues.concat(checkTableCrossRefs(fullText, Number(o.tableCount)));
    }
    if (o.resultsObj) {
      issues = issues.concat(checkCrossRenderNumbers(fullText, o.resultsObj));
      if (o.resultsObj.ciLower != null && o.resultsObj.ciUpper != null && o.resultsObj.estimate != null) {
        var cip = checkCiPConsistency(o.resultsObj);
        if (!cip.ok) issues.push({ severity: cip.severity || "P0", code: cip.code, message: cip.message });
      }
      if (o.resultsObj.events1 > 0 && o.resultsObj.events2 > 0 && o.resultsObj.ciLower > 0 && o.resultsObj.ciUpper > 0) {
        var evp = checkEventPlausibility(o.resultsObj);
        if (!evp.ok) issues.push({ severity: evp.severity || "P0", code: evp.code, message: evp.message });
      }
    }

    attachGuidedRecovery(issues, {
      studyType: stRaw,
      title: man.title || proj.title || "",
      authorsText: o.authorsText || man.authorsText || "",
      prosperoId: o.prosperoId || man.prosperoId || "",
      iecNumber: acMeta.approvalNo || (o.iec && (o.iec.reference || o.iec.approvalNo)) || "",
      institution: acMeta.institution || (o.meta && (o.meta.institution || o.meta.affiliations)) || man.affiliations || "",
      pico: o.pico || man.pico || proj.pico || null
    });

    var red = issues.filter(function (x) { return x.severity === "P0"; });
    var amber = issues.filter(function (x) { return x.severity === "P1"; });
    var hasCode = function (codes) {
      for (var ii = 0; ii < issues.length; ii++) {
        if (codes.indexOf(issues[ii].code) >= 0) return true;
      }
      return false;
    };
    var green = [];
    if (!hasCode(["demo_submission_blocked"])) green.push("Real non-demo project");
    if (!hasCode(["placeholder_author", "missing_real_authors", "missing_corresponding_email"])) green.push("Author identity");
    if (!hasCode(["wrong_article_type"])) green.push("Article type match");
    if (!hasCode(["placeholder_detected"])) green.push("Zero unresolved placeholders");
    if (!hasCode(["missing_ethics_approval", "missing_patient_consent", "missing_plagiarism_report"])) green.push("Ethics / consent / declarations");
    if (!hasCode(["cross_render_estimate_mismatch", "cross_render_i2_mismatch", "ci_p_null_conflict", "ci_p_mismatch", "implausible_narrow_ci", "matched_requires_conditional", "unmatched_crude_or_under_matched_design"])) {
      green.push("Numbers, design & CI consistency");
    }
    if (!hasCode(["causal_nnt_observational", "significance_claim_crosses_null", "rucam_confirmed_overclaim"])) {
      green.push("Claim strength matches evidence");
    }
    if (!hasCode(["phantom_table_reference", "raw_ascii_typography_leak", "invented_demo_identity", "unguided_plagiarism_tool"])) {
      green.push("Table cross-references & typography");
    }
    if (!hasCode(["missing_dataset_traceability", "separation_or_implausible_stat", "dummy_attachment_blocked", "pdf_package_stat_mismatch"])) {
      green.push("Dataset SHA-256 traceability");
    }

    return {
      ok: red.length === 0,
      p0Count: red.length,
      p1Count: amber.length,
      light: red.length > 0 ? "RED" : (amber.length > 0 ? "AMBER" : "GREEN"),
      red: red,
      amber: amber,
      green: green,
      issues: issues
    };
  }

  function checkStatisticalSanity(statsObj) {
    var issues = [];
    if (!statsObj || typeof statsObj !== "object") return issues;
    if (statsObj.separationDetected) {
      issues.push({
        severity: "P0",
        code: "separation_or_implausible_stat",
        message: "Complete or quasi-complete separation detected in logistic/survival regression; check predictors and avoid exporting unstable estimates."
      });
    }
    var ratioKeys = ["adjOr", "adjCiHi", "mcnemarOr", "mcnemarCiHi", "hr", "hrCiHi", "durAdjOr", "durAdjCiHi", "hba1cAdjOr", "hba1cAdjCiHi"];
    for (var i = 0; i < ratioKeys.length; i++) {
      var rk = ratioKeys[i];
      if (statsObj[rk] == null) continue;
      var rawVal = String(statsObj[rk]);
      var numVal = Number(rawVal);
      if (/e\+/i.test(rawVal) || (isFinite(numVal) && numVal > 50)) {
        issues.push({
          severity: "P0",
          code: "separation_or_implausible_stat",
          field: rk,
          message: "Implausible regression estimate or upper CI (" + rk + " = " + rawVal + " > 50); model separation or overflow must be resolved before submission."
        });
      }
    }
    var aucKeys = ["aurocCombined", "aurocHba1c", "aurocDuration"];
    for (var j = 0; j < aucKeys.length; j++) {
      var ak = aucKeys[j];
      if (statsObj[ak] == null) continue;
      var aVal = Number(statsObj[ak]);
      if (isFinite(aVal) && aVal >= 0.995) {
        issues.push({
          severity: "P0",
          code: "separation_or_implausible_stat",
          field: ak,
          message: "AUROC (" + ak + " = " + statsObj[ak] + ") indicates perfect separation or data leakage and is blocked for submission."
        });
      }
    }
    return issues;
  }

  function inspectPdfBytes(bytesOrStr, fileName) {
    var raw = "";
    var len = 0;
    if (typeof bytesOrStr === "string") {
      raw = bytesOrStr;
      len = raw.length;
    } else if (bytesOrStr && typeof bytesOrStr.byteLength === "number") {
      var u8 = bytesOrStr instanceof Uint8Array ? bytesOrStr : new Uint8Array(bytesOrStr);
      len = u8.length;
      var parts = [];
      for (var bi = 0; bi < u8.length; bi++) {
        parts.push(String.fromCharCode(u8[bi]));
      }
      raw = parts.join("");
    } else if (Array.isArray(bytesOrStr)) {
      len = bytesOrStr.length;
      var arrParts = [];
      for (var ai = 0; ai < bytesOrStr.length; ai++) arrParts.push(String.fromCharCode(bytesOrStr[ai] & 0xFF));
      raw = arrParts.join("");
    }
    var hasHeader = raw.indexOf("%PDF-") === 0 || /%PDF-1\.\d/.test(raw.slice(0, 32));
    var hasPageObj = /\/Type\s*\/Page\b/.test(raw);
    var textChunks = [];
    var litRx = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
    var lm;
    while ((lm = litRx.exec(raw)) !== null) {
      var clean = lm[1].replace(/\\([()\\])/g, "$1").replace(/\\[0-7]{3}/g, " ").replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
      if (clean) textChunks.push(clean);
    }
    if (!textChunks.length) {
      var fallbackRx = /\/F\d+[^]*?\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      while ((lm = fallbackRx.exec(raw)) !== null) {
        var c2 = lm[1].replace(/\\([()\\])/g, "$1").replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
        if (c2) textChunks.push(c2);
      }
    }
    return {
      fileName: String(fileName || ""),
      bytesLen: len,
      hasPdfHeader: hasHeader,
      hasPageObj: hasPageObj,
      extractedText: textChunks.join(" ").trim()
    };
  }

  function validateUploadedDocument(docMeta, expectedKind, intakeContext) {
    var issues = [];
    if (!docMeta || typeof docMeta !== "object") return issues;
    var fname = String(docMeta.fileName || "uploaded-file.pdf");
    var isPdf = /\.pdf$/i.test(fname) || !!docMeta.hasPdfHeader;
    var bytesLen = Number(docMeta.bytesLen || 0);
    var txt = String(docMeta.extractedText || "").trim();
    var ctx = intakeContext || {};

    if (isPdf) {
      if (bytesLen < 400 || !docMeta.hasPdfHeader || !docMeta.hasPageObj || txt.length < 40) {
        issues.push({
          severity: "P0",
          code: "blank_uploaded_pdf",
          fileName: fname,
          message: "Uploaded " + (expectedKind || "supporting") + " PDF ('" + fname + "') appears blank, corrupted, or lacks extractable page text."
        });
        return issues;
      }
    } else if (bytesLen < 400) {
      issues.push({
        severity: "P0",
        code: "blank_uploaded_pdf",
        fileName: fname,
        message: "Uploaded " + (expectedKind || "supporting") + " file ('" + fname + "') is too small to be a valid document."
      });
      return issues;
    }

    if (txt.length >= 40) {
      if (expectedKind === "iec") {
        if (!/(?:ethics|iec|irb|institutional|approval|clearance|committee|waiver|exempt)/i.test(txt)) {
          issues.push({
            severity: "P0",
            code: "wrong_type_uploaded_pdf",
            fileName: fname,
            message: "Uploaded IEC file ('" + fname + "') does not contain Ethics Committee / IRB approval terminology."
          });
          return issues;
        }
        var iecRefRaw = String(ctx.iecNumber || "").trim();
        var firstTok = iecRefRaw ? iecRefRaw.split(/\s+/)[0] : "";
        if (!ctx.iecWaiver && firstTok && /[\/\-]/.test(firstTok) && firstTok.length >= 5) {
          if (txt.toLowerCase().indexOf(firstTok.toLowerCase()) < 0) {
            issues.push({
              severity: "P0",
              code: "iec_document_mismatch",
              fileName: fname,
              expected: firstTok,
              message: "Uploaded IEC PDF ('" + fname + "') does not contain entered IEC reference '" + firstTok + "'."
            });
          }
        }
        if (ctx.iecWaiver && Array.isArray(ctx.studyKeywords) && ctx.studyKeywords.length) {
          var wLow = txt.toLowerCase();
          var wMatch = false;
          for (var wi = 0; wi < ctx.studyKeywords.length; wi++) {
            if (ctx.studyKeywords[wi] && wLow.indexOf(String(ctx.studyKeywords[wi]).toLowerCase()) >= 0) {
              wMatch = true;
              break;
            }
          }
          if (!wMatch) {
            issues.push({
              severity: "P0",
              code: "waiver_study_mismatch",
              fileName: fname,
              message: "Uploaded IEC exemption/waiver document ('" + fname + "') does not match the study topic (" + ctx.studyKeywords.slice(0, 3).join(", ") + ")."
            });
          }
        }
      } else if (expectedKind === "consent") {
        if (!/(?:consent|participant|patient|voluntary|signed|confidential)/i.test(txt)) {
          issues.push({
            severity: "P0",
            code: "wrong_type_uploaded_pdf",
            fileName: fname,
            message: "Uploaded Consent file ('" + fname + "') does not contain signed patient/participant consent terminology."
          });
          return issues;
        }
        var iecConRef = String(ctx.iecNumber || "").trim();
        var iecConTok = iecConRef ? iecConRef.split(/\s+/)[0] : "";
        var embeddedIecMatch = txt.match(/\bIEC\/[A-Z0-9]+\/\d{4}\/\d+/i);
        if (!ctx.iecWaiver && iecConTok && embeddedIecMatch && embeddedIecMatch[0].toLowerCase() !== iecConTok.toLowerCase()) {
          issues.push({
            severity: "P0",
            code: "consent_study_mismatch",
            fileName: fname,
            expected: iecConTok,
            message: "Uploaded Consent PDF ('" + fname + "') references IEC '" + embeddedIecMatch[0] + "' instead of '" + iecConTok + "'."
          });
        }
        if (Array.isArray(ctx.studyKeywords) && ctx.studyKeywords.length) {
          var txtLow = txt.toLowerCase();
          var matchedKw = false;
          for (var ki = 0; ki < ctx.studyKeywords.length; ki++) {
            if (ctx.studyKeywords[ki] && txtLow.indexOf(String(ctx.studyKeywords[ki]).toLowerCase()) >= 0) {
              matchedKw = true;
              break;
            }
          }
          if (!matchedKw) {
            issues.push({
              severity: "P0",
              code: "consent_study_mismatch",
              fileName: fname,
              message: "Uploaded Consent PDF ('" + fname + "') does not appear to match the study topic or population (" + ctx.studyKeywords.slice(0, 3).join(", ") + ")."
            });
          }
        }
      }
    }
    return issues;
  }

  function scanManuscriptQaLanguage(renderedPdfText, opts) {
    var issues = [];
    var raw = String(renderedPdfText || "");
    if (!raw) return issues;
    var docType = typeof opts === "string" ? opts : ((opts && opts.docType) || "manuscript");
    var docLabelMap = {
      manuscript: "manuscript",
      cover_letter: "cover letter",
      checklist: "checklist",
      caption: "caption",
      declaration: "declaration"
    };
    var docLabel = docLabelMap[docType] || String(docType || "manuscript");
    var scanText = raw;
    if (opts && typeof opts === "object" && opts.isThesisMode) {
      var a3Idx = raw.lastIndexOf("Annexure III.");
      var rIdx = a3Idx >= 0 ? raw.indexOf("References", a3Idx) : -1;
      if (a3Idx >= 0) {
        scanText = raw.slice(0, a3Idx) + "\n" + (rIdx > a3Idx ? raw.slice(rIdx) : "");
      }
    }
    var rules = [
      { rx: /\b[a-z0-9_-]+\.(?:csv|json)\b/i, label: "internal CSV/JSON filename" },
      { rx: /\b(?:sr-search-log|sr-screening-log|sr-rob2|[a-z-]+-iec-approval\.pdf|[a-z-]+-consent\.pdf|[a-z-]+-waiver-letter\.pdf)\b/i, label: "internal supporting filename" },
      { rx: /\b(?:glm|clogit|survdiff|rma)\s*\(|I\s*\(\s*arm\s*==/i, label: "raw R/statistical code" },
      { rx: /\b(?:etdrs_grade|dm_duration_yr|hba1c_pct|uacr_mgg|sbp_mmhg|dr_status|followup_years|egfr_slope|baseline_egfr|dual_therapy_6m|death_censored|case_tfa_pct|ctrl_tfa_pct|case_exposed|ctrl_exposed|pair_id)\b/, label: "raw dataset column name" },
      { rx: /\b(?:bound\s+(?:dataset|master\s*chart|laboratory\s+(?:panel|dataset)|CKD\s+cohort|dissertation\s+dataset|clinical\s+dataset|k\s*=)|regenerate\s+identically|dataset\s+CSV|Verified\s+and\s+pooled|Consent\s+Uploaded|SHA-?256)\b/i, label: "internal QA/engineering phrasing" },
      { rx: /Confirmed\s+on\s+file\s*\([^)]+\.pdf\)/i, label: "internal uploaded filename disclosure" },
      { rx: /\bsingle[- ]source\s+verified\b/i, label: "internal QA verification phrasing" },
      { rx: /\barithmetically\s+verified\b/i, label: "internal QA arithmetic phrasing" },
      { rx: /\bfocused\s+(?:benchmark|confirmatory)\b/i, label: "benchmark/demo search phrasing" },
      { rx: /\bclassical\s+controlled[- ]trial\s+corpus\b/i, label: "benchmark corpus phrasing" },
      { rx: /\bteaching[- ]cohort\b/i, label: "teaching/demo phrasing" },
      { rx: /\bbenchmark\s+search\s+yield\b/i, label: "benchmark search yield phrasing" },
      { rx: /\bverified\s+(?:PubMed|trial)\s+(?:trial\s+)?identifiers?\b/i, label: "internal QA identifier verification phrasing" }
    ];
    for (var ri = 0; ri < rules.length; ri++) {
      var m = scanText.match(rules[ri].rx);
      if (m && m[0]) {
        issues.push({
          severity: "P0",
          code: "qa_language_in_manuscript",
          docType: docType,
          sample: m[0],
          message: "Editor-facing " + docLabel + " contains internal QA/benchmark wording (" + rules[ri].label + ": '" + m[0] + "'); move technical provenance to the Reproducibility Supplement."
        });
      }
    }
    return issues;
  }

  function scanUnresolvedTemplateVariables(textOrPages, opts) {
    var issues = [];
    var docType = typeof opts === "string" ? opts : ((opts && opts.docType) || "manuscript");
    var docLabelMap = {
      manuscript: "manuscript",
      cover_letter: "cover letter",
      checklist: "checklist",
      caption: "caption",
      declaration: "declaration"
    };
    var docLabel = docLabelMap[docType] || String(docType || "manuscript");
    var pagesArr = Array.isArray(textOrPages)
      ? textOrPages
      : (opts && Array.isArray(opts.pages) ? opts.pages : null);
    var blocks = pagesArr ? pagesArr : [String(textOrPages || "")];
    var patList = [
      /\$\{[A-Za-z0-9_.$?()[\]]+\}?/g,
      /\{\{[^}\r\n]{1,160}\}\}/g,
      /\bundefined\b/g,
      /\bNaN\b/g,
      /\[object\s+[A-Za-z]+\]/g
    ];
    for (var pi = 0; pi < blocks.length; pi++) {
      var pageNum = pagesArr ? (pi + 1) : null;
      var lines = String(blocks[pi] || "").split(/\r?\n/);
      for (var li = 0; li < lines.length; li++) {
        var ln = lines[li];
        if (!ln) continue;
        for (var ri = 0; ri < patList.length; ri++) {
          var rx = patList[ri];
          rx.lastIndex = 0;
          var m = rx.exec(ln);
          if (m && m[0]) {
            issues.push({
              severity: "P0",
              code: "unresolved_template_variable",
              docType: docType,
              page: pageNum,
              line: li + 1,
              sample: m[0],
              message: "Unresolved template or code expression ('" + m[0] + "') leaked into editor-facing " + docLabel + (pageNum ? " (page " + pageNum + ", line " + (li + 1) + ")" : " (line " + (li + 1) + ")") + "."
            });
            break;
          }
        }
      }
    }
    return issues;
  }

  function canonicalPrismaSourceGate(dbLabel, isRegister) {
    var s = String(dbLabel || "").trim();
    if (/pubmed|medline/i.test(s)) return "PubMed (MEDLINE)";
    if (/openalex/i.test(s)) return "OpenAlex";
    if (/clinicaltrials\.gov/i.test(s)) return "ClinicalTrials.gov";
    if (/crossref/i.test(s)) return "Crossref";
    if (/europe\s*pmc/i.test(s)) return "Europe PMC";
    return s || (isRegister ? "Trials Register" : "Bibliographic Database");
  }

  function normPrismaTitleGate(t) {
    return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function analyzeIntervalRegularity(vals) {
    if (!vals || vals.length < 4) return null;
    var sum = 0;
    var freq = {};
    var maxFreq = 0;
    var modeKey = "";
    for (var k = 0; k < vals.length; k++) {
      sum += vals[k];
      var rk = String(Math.round(vals[k]));
      freq[rk] = (freq[rk] || 0) + 1;
      if (freq[rk] > maxFreq) { maxFreq = freq[rk]; modeKey = rk; }
    }
    var mu = sum / vals.length;
    var vSum = 0;
    for (var m = 0; m < vals.length; m++) {
      var d = vals[m] - mu;
      vSum += d * d;
    }
    var sd = Math.sqrt(vSum / vals.length);
    var ratio = maxFreq / vals.length;
    var cov = Math.abs(mu) > 0 ? (sd / Math.abs(mu)) : 0;
    if (sd < 0.5 || cov < 0.05 || ratio >= 0.80) {
      return { mu: Number(mu.toFixed(2)), sd: Number(sd.toFixed(3)), modeSec: modeKey, modeRatio: Number(ratio.toFixed(2)) };
    }
    return null;
  }

  function deriveScreeningProvenance(screeningRecords, screeningProvenance, executedAt) {
    var scr = Array.isArray(screeningRecords) ? screeningRecords : [];
    var prov = (screeningProvenance && typeof screeningProvenance === "object") ? screeningProvenance : {};
    var requiredClinicianCount = 0;
    var namedHumanBlankRows = 0;
    var rowT1 = [];
    var rowPairDiffs = [];
    for (var i = 0; i < scr.length; i++) {
      var r = scr[i] || {};
      var stg = String(r.consensus_stage || "").toLowerCase();
      var needsHuman = stg === "included" || stg === "fulltext_excluded" || stg === "excluded_fulltext" || String(r.disagreement || "").toLowerCase() === "yes";
      if (needsHuman) requiredClinicianCount++;
      var ts1 = r.reviewer1_timestamp ? Date.parse(String(r.reviewer1_timestamp)) : NaN;
      var ts2 = r.reviewer2_timestamp ? Date.parse(String(r.reviewer2_timestamp)) : NaN;
      if (isFinite(ts1)) rowT1.push(ts1);
      if (isFinite(ts1) && isFinite(ts2)) rowPairDiffs.push((ts2 - ts1) / 1000);
      var r2Str = String(r.reviewer2_id || "");
      if (r2Str && !/automated|prefilter|triage|rule/i.test(r2Str) && (!isFinite(ts1) || !isFinite(ts2))) {
        namedHumanBlankRows++;
      }
    }
    var wizEvents = Array.isArray(prov.clinicianWizardEvents) ? prov.clinicianWizardEvents : [];
    var evTimes = [];
    var evDiffs = [];
    for (var wi = 0; wi < wizEvents.length; wi++) {
      var ev = wizEvents[wi];
      if (!ev || !ev.timestamp) continue;
      var parsedEv = Date.parse(String(ev.timestamp));
      if (isFinite(parsedEv)) evTimes.push(parsedEv);
    }
    evTimes.sort(function (a, b) { return a - b; });
    var subSecPairs = 0;
    for (var ei = 1; ei < evTimes.length; ei++) {
      var gapMs = evTimes[ei] - evTimes[ei - 1];
      evDiffs.push(gapMs / 1000);
      if (gapMs < 500) subSecPairs++;
    }
    var spanMs = evTimes.length >= 2 ? (evTimes[evTimes.length - 1] - evTimes[0]) : 0;
    var batchTimestampsDetected = (subSecPairs >= 2) || (evTimes.length >= 2 && spanMs < 500) || (evTimes.length >= 5 && spanMs < 10000);

    var rowDts = [];
    for (var j = 1; j < rowT1.length; j++) rowDts.push((rowT1[j] - rowT1[j - 1]) / 1000);
    var regularRow1 = rowDts.length >= 4 ? analyzeIntervalRegularity(rowDts) : null;
    var regularPair = rowPairDiffs.length >= 4 ? analyzeIntervalRegularity(rowPairDiffs) : null;
    var regularEv = evDiffs.length >= 4 ? analyzeIntervalRegularity(evDiffs) : null;
    var regularIntervalsDetected = Boolean(regularRow1 || regularPair || regularEv);

    var execMs = executedAt ? Date.parse(String(executedAt)) : NaN;
    var meanEvGapMs = evTimes.length >= 2 ? (spanMs / (evTimes.length - 1)) : 0;
    var sameRunAsSearch = Boolean(isFinite(execMs) && evTimes.length >= 5 && (evTimes[evTimes.length - 1] - execMs) < 60000 && meanEvGapMs < 5000);

    var isQaSimulated = Boolean(
      prov.isScriptedQaRun === true ||
      /qa_sim/i.test(String(prov.provenanceMode || "")) ||
      /qa_sim/i.test(String(prov.authenticatedSessionId || "")) ||
      /qa_sim/i.test(String(prov.qaSimulatedSessionId || ""))
    );
    var minReqEvents = requiredClinicianCount > 0 ? requiredClinicianCount : (scr.length > 0 ? 1 : 0);
    var missingClinicianEvents = evTimes.length < minReqEvents || namedHumanBlankRows > 0;
    var hasAuthSession = Boolean(!isQaSimulated && prov.authenticatedSessionId && prov.authenticatedUser);
    var isBackfilled = prov.timestampsBackfilled === true;
    var hasQaEvents = Boolean(isQaSimulated && !isBackfilled && !batchTimestampsDetected && !regularIntervalsDetected && !sameRunAsSearch && !missingClinicianEvents && evTimes.length > 0);
    var verifiedHuman = Boolean(!isQaSimulated && prov.isFixtureScreening !== true && !isBackfilled && !batchTimestampsDetected && !regularIntervalsDetected && !sameRunAsSearch && !missingClinicianEvents && hasAuthSession && evTimes.length > 0);
    return {
      derivedMode: verifiedHuman ? "verified_human_wizard_events" : (hasQaEvents ? "qa_simulated_wizard_events" : "fixture_or_unverified_screening"),
      isQaSimulated: isQaSimulated,
      batchTimestampsDetected: batchTimestampsDetected,
      sameRunAsSearch: sameRunAsSearch,
      missingClinicianEvents: missingClinicianEvents,
      regularIntervalsDetected: regularIntervalsDetected,
      regularRow1: regularRow1,
      regularPair: regularPair,
      regularEv: regularEv,
      hasAuthSession: hasAuthSession,
      namedHumanBlankRows: namedHumanBlankRows,
      validEventCount: evTimes.length,
      requiredClinicianCount: requiredClinicianCount
    };
  }

  function checkScreeningProvenanceIntegrity(screeningRecords, screeningProvenance, manuscriptText, executedAt) {
    var issues = [];
    var prov = (screeningProvenance && typeof screeningProvenance === "object") ? screeningProvenance : null;
    var derived = deriveScreeningProvenance(screeningRecords, prov, executedAt);
    if (prov && prov.timestampsBackfilled === true) {
      issues.push({
        severity: "P0",
        code: "synthetic_screening_provenance",
        message: "Screening provenance marks timestampsBackfilled=true; backfilled human screening timestamps are prohibited."
      });
    }
    if (derived.regularRow1) {
      issues.push({
        severity: "P0",
        code: "synthetic_screening_provenance",
        sample: derived.regularRow1,
        message: "Reviewer-1 timestamps show unvarying machine-generated spacing (mean " + derived.regularRow1.mu + "s, SD " + derived.regularRow1.sd + "s, mode " + derived.regularRow1.modeSec + "s across " + Math.round(derived.regularRow1.modeRatio * 100) + "% of decisions); remove synthetic timestamps."
      });
    }
    if (derived.regularPair) {
      issues.push({
        severity: "P0",
        code: "synthetic_screening_provenance",
        sample: derived.regularPair,
        message: "Reviewer-1 vs Reviewer-2 timestamp offsets are mechanically uniform (mean +" + derived.regularPair.mu + "s, SD " + derived.regularPair.sd + "s); remove synthetic dual-reviewer timestamps."
      });
    }
    if (derived.regularEv) {
      issues.push({
        severity: "P0",
        code: "synthetic_screening_provenance",
        sample: derived.regularEv,
        message: "Clinician wizard event timestamps show mechanically uniform intervals (SD " + derived.regularEv.sd + "s); screening provenance cannot rely on machine-spaced timestamps."
      });
    }
    if (derived.batchTimestampsDetected) {
      issues.push({
        severity: "P0",
        code: "batch_timestamp_events",
        validEventCount: derived.validEventCount,
        message: "Clinician wizard events share identical or sub-second batch timestamps (" + derived.validEventCount + " events generated in a single batch); automated/batch events are derived as fixture provenance and cannot ship GREEN."
      });
    }
    var isFixtureFlag = !!(prov && (prov.isFixtureScreening === true || /fixture|demo/i.test(String(prov.provenanceMode || "")) || /fixture|demo/i.test(String(prov.screeningModeUsed || ""))));
    if (isFixtureFlag) {
      issues.push({
        severity: "P0",
        code: "fixture_screening_in_green",
        provenanceMode: String((prov && prov.provenanceMode) || ""),
        screeningModeUsed: String((prov && prov.screeningModeUsed) || ""),
        message: "Automated/fixture triage provenance (" + String((prov && (prov.provenanceMode || prov.screeningModeUsed)) || "fixture") + ") stays RED for journal submission. Complete record-by-record verification in the Screening Wizard with your own authenticated session before exporting GREEN."
      });
    } else if (prov && derived.derivedMode !== "verified_human_wizard_events") {
      issues.push({
        severity: "P0",
        code: "relabel_fixture_as_real",
        validEventCount: derived.validEventCount,
        requiredClinicianCount: derived.requiredClinicianCount,
        hasAuthSession: derived.hasAuthSession,
        sameRunAsSearch: derived.sameRunAsSearch,
        message: "Screening provenance claims real screening without verifiable distinct clinician wizard events (events=" + derived.validEventCount + "/" + Math.max(1, derived.requiredClinicianCount) + ", authSession=" + derived.hasAuthSession + ", sameRun=" + derived.sameRunAsSearch + "); relabelling automated/fixture triage as real human adjudication is blocked."
      });
    }
    var txt = String(manuscriptText || "");
    if (derived.derivedMode !== "verified_human_wizard_events" && txt) {
      var claimsHumanScreen = /screened\s+independently\s+in\s+duplicate|attributed\s+dual[- ]reviewer|timestamped\s+reviewer\s+provenance|with\s+monotonic\s+timestamps|two\s+reviewers\s+independently\s+extracted|adjudicated\s+during\s+the\s+live\s+wizard\s+session|lead\s+clinician\s+verified\s+2x2|clinician\s+extracted\s+2x2/i.test(txt);
      var admitsFixturePending = /pending\s+(?:real|live)\s+clinician\s+(?:screening|confirmation)|automated\s+triage\s+fixture|fixture\s+triage|qa[- ]simulated\s+(?:single|dual)[- ]reviewer/i.test(txt);
      if (claimsHumanScreen || !admitsFixturePending) {
        issues.push({
          severity: "P0",
          code: "synthetic_screening_provenance",
          message: "Event evidence indicates automated/fixture screening, so manuscript wording must not assert completed human adjudication and must be downgraded as pending real clinician verification."
        });
      }
    } else if (prov && /single_reviewer|automated_ta_prefilter/i.test(String(prov.screeningModeUsed || "")) && txt) {
      var claimsDual = /screened\s+independently\s+in\s+duplicate|two\s+reviewers\s+independently\s+extracted/i.test(txt);
      var disclosesSingle = /single[- ]reviewer|automated\s+title\/abstract\s+pre[- ]?filter/i.test(txt);
      if (claimsDual || !disclosesSingle) {
        issues.push({
          severity: "P0",
          code: "synthetic_screening_provenance",
          message: "Single-reviewer wizard workflow must not claim duplicate independent human screening and must disclose automated TA pre-filtering under PRISMA 2020 Item 8."
        });
      }
    }
    return issues;
  }

  function checkRedPreviewBanner(pdfText, isBlocked, docType) {
    var issues = [];
    var firstPage = String(pdfText || "").split("\f")[0] || "";
    var docLabel = String(docType || "manuscript");
    var hasBanner = /PREVIEW\s*[-\u2013\u2014]\s*SUBMISSION\s+BLOCKED\s*:/i.test(firstPage);
    if (isBlocked && !hasBanner) {
      issues.push({
        severity: "P0",
        code: "missing_red_preview_banner",
        docType: docLabel,
        message: "RED preview " + docLabel + " is missing the mandatory first-page 'PREVIEW - SUBMISSION BLOCKED: <reason> - Complete: <guided step>' warning banner."
      });
    } else if (isBlocked === false && hasBanner) {
      issues.push({
        severity: "P0",
        code: "red_banner_in_green_export",
        docType: docLabel,
        message: "GREEN submission " + docLabel + " still retains a 'PREVIEW - SUBMISSION BLOCKED' warning banner."
      });
    }
    return issues;
  }

  function checkScreeningScopeConsistency(manuscriptText, screeningProvenance, guidedRecoveryList) {
    var issues = [];
    var prov = (screeningProvenance && typeof screeningProvenance === "object") ? screeningProvenance : null;
    if (!prov || !prov.taExclusionPolicy) return issues;
    var policy = String(prov.taExclusionPolicy || "");
    var txt = String(manuscriptText || "");
    if (policy === "automated_only_by_design_prisma_item_8" && txt) {
      var claimsTaPendingOrHuman = /pending\s+real\s+clinician\s+screening\s+confirmation\s+across\s+\d+\s+title\/abstract|all\s+\d+\s+title\/abstract\s+exclusions\s+were\s+human[- ]confirmed|every\s+title\/abstract\s+exclusion\s+confirmed\s+by\s+(?:the\s+)?clinician/i.test(txt);
      var disclosesAutoTaByDesign = /automated[- ]only\s+by\s+design|automatically\s+by\s+design|title\/abstract\s+exclusions\s+(?:are|were)\s+automated[- ]only/i.test(txt);
      if (claimsTaPendingOrHuman || !disclosesAutoTaByDesign) {
        issues.push({
          severity: "P0",
          code: "screening_scope_mismatch",
          message: "Screening scope mismatch: provenance sets taExclusionPolicy='automated_only_by_design_prisma_item_8' (clinician scope limited to flagged full-text/borderline decisions), so manuscript text must state TA exclusion is automated-only by design and must not claim TA exclusions are pending or completed human confirmation."
        });
      }
    }
    if (Array.isArray(guidedRecoveryList)) {
      var reqCount = prov.derivedProvenance && typeof prov.derivedProvenance.requiredClinicianCount === "number" ? prov.derivedProvenance.requiredClinicianCount : 21;
      for (var gi = 0; gi < guidedRecoveryList.length; gi++) {
        var gr = guidedRecoveryList[gi];
        if (!gr) continue;
        var combined = String(gr.plainEnglishWhat || "") + " " + String(gr.exactNextStep || "");
        if (/all\s+(?:3[0-9]{2}|[4-9][0-9]{2})\s+title\/abstract/i.test(combined) && reqCount < 100) {
          issues.push({
            severity: "P0",
            code: "screening_scope_mismatch",
            message: "Guided recovery text demands clinician review of all TA exclusions while requiredClinicianCount is " + reqCount + " under automated-only TA policy."
          });
          break;
        }
      }
    }
    return issues;
  }

  function checkScreeningCsvEventBinding(screeningRecords, screeningProvenance, executedAt) {
    var issues = [];
    var scr = Array.isArray(screeningRecords) ? screeningRecords : [];
    var prov = (screeningProvenance && typeof screeningProvenance === "object") ? screeningProvenance : null;
    if (!prov || !scr.length) return issues;
    var derived = deriveScreeningProvenance(scr, prov, executedAt);
    if (derived.derivedMode !== "verified_human_wizard_events" && derived.derivedMode !== "qa_simulated_wizard_events") return issues;

    var wizEvents = Array.isArray(prov.clinicianWizardEvents) ? prov.clinicianWizardEvents : [];
    var evById = {};
    for (var ei = 0; ei < wizEvents.length; ei++) {
      var ev = wizEvents[ei];
      if (ev && ev.record_id) evById[String(ev.record_id)] = ev;
    }

    var revs = Array.isArray(prov.reviewers) ? prov.reviewers : [];
    var normalizePersonToken = function (val) {
      return String(val || "")
        .replace(/^(?:R1|R2|Adj)\s*:\s*/i, "")
        .replace(/\b(?:Single_Reviewer|Clinician|Dr|Prof|Mr|Ms)\.?\s*/gi, "")
        .replace(/<[^>]+>/g, "")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toLowerCase();
    };
    var hasSecondHuman = false;
    for (var rvi = 0; rvi < revs.length; rvi++) {
      var rvId = String((revs[rvi] && revs[rvi].id) || "");
      if (rvId && !/^R1:/i.test(rvId) && !/automated|prefilter|rule/i.test(rvId)) {
        hasSecondHuman = true;
      }
    }

    var missingEventRows = [];
    var stalePendingIds = [];
    var badAutoRows = [];
    var unscopedAdjudicatorIds = [];
    var badConsensusNotes = [];
    var selfAdjudicatedIds = [];
    for (var si = 0; si < scr.length; si++) {
      var r = scr[si] || {};
      var rid = String(r.record_id || "");
      var stg = String(r.consensus_stage || "").toLowerCase();
      var isDisagree = String(r.disagreement || "").toLowerCase() === "yes";
      var isEventRow = stg === "included" || stg === "fulltext_excluded" || stg === "excluded_fulltext" || isDisagree;
      var r1Id = String(r.reviewer1_id || "");
      var r2Id = String(r.reviewer2_id || "");
      var r1Ts = String(r.reviewer1_timestamp || "").trim();
      var r2Ts = String(r.reviewer2_timestamp || "").trim();
      var adjId = String(r.adjudicator_id || "").trim();
      var resNote = String(r.resolution_note || "");

      if (!hasSecondHuman && /\b(?:unanimous|consensus|senior\s+adjudicator)\b/i.test(resNote)) {
        badConsensusNotes.push(rid || ("row_" + si));
      }

      if (isEventRow) {
        var matchedEv = evById[rid];
        if (!matchedEv || !r1Ts || (matchedEv.timestamp && r1Ts !== String(matchedEv.timestamp).trim()) || /Pending/i.test(r1Id)) {
          missingEventRows.push(rid || ("row_" + si));
        }
        if (hasSecondHuman) {
          if (!r2Id || /automated|prefilter|rule/i.test(r2Id) || !r2Ts || (matchedEv && matchedEv.reviewer2_timestamp && r2Ts !== String(matchedEv.reviewer2_timestamp).trim())) {
            missingEventRows.push(rid || ("row_" + si));
          }
          if (isDisagree && adjId) {
            var normAdj = normalizePersonToken(adjId);
            var normR1 = normalizePersonToken(r1Id);
            var normR2 = normalizePersonToken(r2Id);
            if ((normAdj && normR1 && normAdj === normR1) || (normAdj && normR2 && normAdj === normR2) || /single[- ]reviewer\s+clinician\s+adjudication/i.test(resNote)) {
              selfAdjudicatedIds.push(rid || ("row_" + si));
            }
          }
        }
        if (isDisagree && (!adjId || /Pending/i.test(adjId))) {
          missingEventRows.push(rid || ("row_" + si));
        }
        if (!isDisagree && adjId) {
          unscopedAdjudicatorIds.push(rid || ("row_" + si));
        }
        if (/Pending/i.test(r1Id) || /Pending/i.test(adjId)) {
          stalePendingIds.push(rid || ("row_" + si));
        }
      } else {
        if (adjId) unscopedAdjudicatorIds.push(rid || ("row_" + si));
        if (r1Ts || r2Ts || adjId || /Pending/i.test(r1Id) || !/automated|prefilter|rule/i.test(r1Id)) {
          badAutoRows.push(rid || ("row_" + si));
        }
      }
    }

    if (selfAdjudicatedIds.length) {
      issues.push({
        severity: "P0",
        code: "self_adjudication_detected",
        selfAdjudicatedIds: selfAdjudicatedIds.slice(0, 10),
        message: "Disagreement row(s) (" + selfAdjudicatedIds.join(", ") + ") use self-adjudication where adjudicator matches Reviewer 1 or Reviewer 2 instead of a distinct third adjudicator."
      });
    }

    if (missingEventRows.length || stalePendingIds.length || badAutoRows.length || unscopedAdjudicatorIds.length || badConsensusNotes.length) {
      issues.push({
        severity: "P0",
        code: "screening_csv_event_binding_mismatch",
        missingEventRows: missingEventRows.slice(0, 10),
        stalePendingIds: stalePendingIds.slice(0, 10),
        badAutoRows: badAutoRows.slice(0, 10),
        unscopedAdjudicatorIds: unscopedAdjudicatorIds.slice(0, 10),
        badConsensusNotes: badConsensusNotes.slice(0, 10),
        message: "Screening CSV log does not match GREEN provenance events (unbound event rows=" + missingEventRows.length + ", stale 'Pending' IDs=" + stalePendingIds.length + ", unscoped adjudicator_id on non-disagreement rows=" + unscopedAdjudicatorIds.length + ", consensus/unanimous wording in single-reviewer mode=" + badConsensusNotes.length + ", mislabelled automated rows=" + badAutoRows.length + "); re-export screening log from Step 3."
      });
    }
    return issues;
  }

  function checkGreenCrossArtefactConsistency(opts) {
    var issues = [];
    var o = opts && typeof opts === "object" ? opts : {};
    if (!o.isGreen) return issues;
    var txt = String(o.manuscriptText || "");
    var chkTxt = String(o.checklistText || "");
    var sProv = (o.screeningProvenance && typeof o.screeningProvenance === "object") ? o.screeningProvenance : null;
    var iProv = (o.intakeProvenance && typeof o.intakeProvenance === "object") ? o.intakeProvenance : null;
    var scr = Array.isArray(o.screeningRecords) ? o.screeningRecords : [];
    var problems = [];

    if (txt) {
      var badTxtRx = /\bblank\s+reviewer\s+timestamps\b|\bpending\s+real\s+clinician\b|\bautomated\s+triage\s+fixture\b|\bsubmission\s+remains\s+RED\b/i;
      var mTxt = txt.match(badTxtRx);
      if (mTxt) {
        problems.push("manuscript retains stale fixture/RED phrasing ('" + mTxt[0] + "')");
      }
      if (/automated\s+(?:TA\s+)?pre-?filtering[\s\S]{0,60}full-?text\s+exclusion/i.test(txt)) {
        problems.push("GREEN manuscript misattributes full-text exclusions to automated TA pre-filtering (full-text exclusions must be attributed to clinician evaluation)");
      }
    }
    if (sProv) {
      var revs = Array.isArray(sProv.reviewers) ? sProv.reviewers : [];
      for (var ri = 0; ri < revs.length; ri++) {
        var rv = revs[ri] || {};
        if (/Pending/i.test(String(rv.id || "")) || /Pending/i.test(String(rv.role || ""))) {
          problems.push("screening provenance reviewers[" + ri + "] still contains 'Pending' (" + String(rv.role || rv.id || "") + ")");
        }
      }
      var omitReason = String(sProv.bulkRecordTimestampsOmittedReason || "");
      if (/submission\s+remains\s+RED|stays\s+RED|until\s+an\s+authenticated\s+clinician\s+confirms/i.test(omitReason)) {
        problems.push("screening provenance bulkRecordTimestampsOmittedReason retains RED/pending copy");
      }
      if (scr.length) {
        var evList = Array.isArray(sProv.clinicianWizardEvents) ? sProv.clinicianWizardEvents : [];
        var evLookup = {};
        for (var eki = 0; eki < evList.length; eki++) {
          if (evList[eki] && evList[eki].record_id) evLookup[String(evList[eki].record_id)] = true;
        }
        var totalTaExcl = 0;
        var clinTaExcl = 0;
        for (var sci = 0; sci < scr.length; sci++) {
          var row = scr[sci] || {};
          if (String(row.consensus_stage || "").toLowerCase() === "excluded_title_abstract") {
            totalTaExcl++;
            if (evLookup[String(row.record_id || "")] || String(row.disagreement || "").toLowerCase() === "yes") {
              clinTaExcl++;
            }
          }
        }
        var autoTaOnly = totalTaExcl - clinTaExcl;
        if (totalTaExcl > 0 && clinTaExcl > 0 && autoTaOnly !== totalTaExcl) {
          var staleTotalRx = new RegExp(
            "\\b" + totalTaExcl + "\\s+(?:straightforward\\s+)?(?:title\\/abstract|TA)\\s+exclusions\\s+(?:are|were)\\s+(?:filtered\\s+)?automat" +
            "|assigned\\s+" + totalTaExcl + "\\s+(?:straightforward\\s+)?exclusions\\s+automatically" +
            "|\\b" + totalTaExcl + "\\s+(?:TA|title\\/abstract)\\s+exclusions\\s+automated[- ]only" +
            "|\\(" + totalTaExcl + "\\s+exclusions(?:\\s+automated[- ]only)?\\s+by\\s+design\\)" +
            "|\\(" + totalTaExcl + "\\s+exclusions\\)\\s+was\\s+automated[- ]only",
            "i"
          );
          var attrTargets = [
            { label: "manuscript", val: txt },
            { label: "checklist", val: chkTxt },
            { label: "disclosureTemplate", val: String(sProv.singleReviewerDisclosureTemplate || "") },
            { label: "bulkRecordTimestampsOmittedReason", val: omitReason },
            { label: "reviewersRole", val: revs.map(function (rx) { return String((rx && rx.role) || ""); }).join(" | ") }
          ];
          for (var ati = 0; ati < attrTargets.length; ati++) {
            var tgt = attrTargets[ati];
            if (!tgt.val) continue;
            if (staleTotalRx.test(tgt.val)) {
              problems.push(tgt.label + " attributes all " + totalTaExcl + " TA exclusions as automated-only instead of " + autoTaOnly + " automated-only + " + clinTaExcl + " clinician-resolved");
            }
          }
          if (txt && !new RegExp("\\b" + autoTaOnly + "\\b").test(txt)) {
            problems.push("manuscript omits exact recomputed automated-only TA count (" + autoTaOnly + ")");
          }
          if (chkTxt && !new RegExp("\\b" + autoTaOnly + "\\b").test(chkTxt)) {
            problems.push("checklist omits exact recomputed automated-only TA count (" + autoTaOnly + ")");
          }
        }
      }
    }
    if (iProv && iProv.checklistVerification && Array.isArray(iProv.checklistVerification.items) && Array.isArray(o.pdfPages) && o.pdfPages.length) {
      var pgErrs = checkChecklistPageRefs(iProv.checklistVerification.items, o.pdfPages);
      if (pgErrs.length) {
        problems.push("intake checklistVerification page refs mismatch rendered GREEN PDF (" + pgErrs[0].item + " cites p." + pgErrs[0].citedPage + ")");
      }
    }
    if (problems.length) {
      issues.push({
        severity: "P0",
        code: "green_cross_artefact_mismatch",
        problems: problems,
        message: "GREEN cross-artefact mismatch: " + problems.join("; ") + "."
      });
    }
    return issues;
  }

  var INTERNAL_QA_PROVENANCE_RX = /(?:-phase1-guided-completion|-guided-flow|-intake-provenance|-sentinel-lock|-dedup-reconciliation|-query-construction-log|-screening-provenance|-search-log|-identifier-verification|-prospero-verification|-prospero-live-check|gate-tests)\.(?:json|html)$/i;

  function checkEditorPackagePurity(editorFiles) {
    var issues = [];
    var arr = Array.isArray(editorFiles) ? editorFiles : [];
    var leaked = [];
    for (var i = 0; i < arr.length; i++) {
      var fn = String(arr[i] || "");
      if (INTERNAL_QA_PROVENANCE_RX.test(fn)) {
        leaked.push(fn);
      }
    }
    if (leaked.length) {
      issues.push({
        severity: "P0",
        code: "internal_artefact_in_editor_files",
        leakedFiles: leaked,
        message: "Internal ResearchMD QA/provenance file(s) (" + leaked.join(", ") + ") must NOT be listed inside editorSubmissionFiles / editor-facing submissionFiles; move them to internalQaAndProvenanceFiles."
      });
    }
    return issues;
  }

  function checkExportedFolderCompleteness(opts) {
    var issues = [];
    var o = opts && typeof opts === "object" ? opts : {};
    var presentMap = (o.presentFileHashes && typeof o.presentFileHashes === "object") ? o.presentFileHashes : {};
    var editorFiles = Array.isArray(o.editorSubmissionFiles) ? o.editorSubmissionFiles : (Array.isArray(o.submissionFiles) ? o.submissionFiles : []);
    var internalFiles = Array.isArray(o.internalQaAndProvenanceFiles) ? o.internalQaAndProvenanceFiles : [];
    var allDeclared = editorFiles.concat(internalFiles);
    var subSet = {};
    var missingOrBad = [];
    for (var si = 0; si < allDeclared.length; si++) {
      var sf = String(allDeclared[si] || "");
      if (!sf) continue;
      subSet[sf] = true;
      if (!presentMap[sf]) {
        missingOrBad.push(sf + " (listed in package files but missing in folder)");
      }
    }
    var purityErrs = checkEditorPackagePurity(editorFiles);
    for (var pi = 0; pi < purityErrs.length; pi++) {
      issues.push(purityErrs[pi]);
    }
    var fields = Array.isArray(o.intakeFields) ? o.intakeFields : [];
    for (var fi = 0; fi < fields.length; fi++) {
      var f = fields[fi];
      if (!f || !f.fileName) continue;
      var fn = String(f.fileName);
      if (!presentMap[fn]) {
        missingOrBad.push(fn + " (claimed in intake provenance field '" + String(f.field || "") + "' but absent in folder)");
      } else if (f.fileSha256 && String(presentMap[fn]) !== String(f.fileSha256)) {
        missingOrBad.push(fn + " (SHA-256 mismatch vs intake provenance)");
      }
      if (allDeclared.length && !subSet[fn]) {
        missingOrBad.push(fn + " (present in intake provenance but omitted from submissionFiles / internalQaAndProvenanceFiles)");
      }
    }
    var claimTxt = String(o.coverLetterText || "") + "\n" + String(o.manuscriptText || "");
    if (/ethics\s+(?:approval|exemption|waiver)\s+(?:confirmed|approved)|approved\s+under\s+IEC/i.test(claimTxt)) {
      var hasEthicsFile = false;
      for (var pKey in presentMap) {
        if (Object.prototype.hasOwnProperty.call(presentMap, pKey) && /(?:iec|ethics|waiver)[^/]*\.pdf$/i.test(pKey) && (!allDeclared.length || subSet[pKey])) {
          hasEthicsFile = true;
          break;
        }
      }
      if (!hasEthicsFile) {
        missingOrBad.push("ethics/IEC waiver PDF (confirmed in cover letter/manuscript but missing from exported folder or submissionFiles)");
      }
    }
    if (/written\s+informed\s+consent\s+confirmed/i.test(claimTxt) && !/consent\s*:\s*not\s+applicable/i.test(claimTxt)) {
      var hasConsentFile = false;
      for (var cKey in presentMap) {
        if (Object.prototype.hasOwnProperty.call(presentMap, cKey) && /consent[^/]*\.pdf$/i.test(cKey) && (!allDeclared.length || subSet[cKey])) {
          hasConsentFile = true;
          break;
        }
      }
      if (!hasConsentFile) {
        missingOrBad.push("written consent PDF (confirmed in cover letter but missing from exported folder or submissionFiles)");
      }
    }
    if (missingOrBad.length) {
      issues.push({
        severity: "P0",
        code: "exported_folder_incomplete",
        missingOrMismatched: missingOrBad,
        message: "Exported submission folder is incomplete or inconsistent with intake/cover claims: " + missingOrBad.join("; ") + "."
      });
    }
    var enforceOrphans = !!o.enforceNoOrphans || !!o.studyPrefix;
    if (enforceOrphans && allDeclared.length) {
      var prefixRe = o.studyPrefix ? new RegExp("^" + String(o.studyPrefix).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?:\\.|-|_)") : null;
      var orphans = [];
      for (var pKey in presentMap) {
        if (!Object.prototype.hasOwnProperty.call(presentMap, pKey)) continue;
        if (prefixRe && !prefixRe.test(pKey)) continue;
        if (o.studyPrefix === "case" && /^case-control(?:\.|-|_)/.test(pKey)) continue;
        if (!subSet[pKey]) {
          orphans.push(pKey);
        }
      }
      if (orphans.length) {
        issues.push({
          severity: "P0",
          code: "orphan_file_in_package_folder",
          orphanFiles: orphans,
          message: "Package folder contains unaccounted/orphan file(s) not listed in editorSubmissionFiles or internalQaAndProvenanceFiles: " + orphans.join(", ") + "."
        });
      }
    }
    return issues;
  }

  function checkSentinelLockEvidence(manuscriptText, sentinelLock, executedAt) {
    var issues = [];
    var txt = String(manuscriptText || "");
    var claimsLocked = /(?:(?:externally[- ]locked|pre[- ]?locked|locked(?:\s+(?:pre[- ]?query|before\s+query))?)\s+sentinel|sentinel[s]?(?:\s+trials?)?[^.\n]{0,80}\blocked\b)/i.test(txt);
    if (!claimsLocked && !sentinelLock) return issues;
    if (sentinelLock && typeof sentinelLock === "object") {
      if (String(sentinelLock.canonicalSerializationFormat || "") !== "newline_sorted_unique_ids_utf8") {
        issues.push({
          severity: "P0",
          code: "unverified_sentinel_lock",
          message: "sr-sentinel-lock record must declare canonicalSerializationFormat='newline_sorted_unique_ids_utf8' so the SHA-256 digest can be verified independently."
        });
      } else if (Array.isArray(sentinelLock.sentinelList) && sentinelLock.sentinelList.length) {
        var uniqMap = {};
        var idArr = [];
        for (var si = 0; si < sentinelLock.sentinelList.length; si++) {
          var item = sentinelLock.sentinelList[si];
          var rawId = (item && typeof item === "object") ? String(item.pmid || item.doi || item.nct_id || "").trim() : String(item || "").trim();
          if (rawId && !uniqMap[rawId]) {
            uniqMap[rawId] = true;
            idArr.push(rawId);
          }
        }
        idArr.sort();
        var canonPayload = idArr.join("\n") + "\n";
        var shaFn = (SMD.datasetEngine && typeof SMD.datasetEngine.sha256Hex === "function")
          ? SMD.datasetEngine.sha256Hex
          : (typeof require === "function" ? require("./research-dataset-engine.js").sha256Hex : null);
        if (sentinelLock.canonicalPayload != null && String(sentinelLock.canonicalPayload) !== canonPayload) {
          issues.push({
            severity: "P0",
            code: "unverified_sentinel_lock",
            message: "sr-sentinel-lock canonicalPayload does not match sorted unique newline-delimited IDs."
          });
        } else if (shaFn) {
          var expHash = shaFn(canonPayload);
          if (String(sentinelLock.sentinelListSha256 || "") !== expHash) {
            issues.push({
              severity: "P0",
              code: "unverified_sentinel_lock",
              expectedHash: expHash,
              actualHash: String(sentinelLock.sentinelListSha256 || ""),
              message: "sr-sentinel-lock SHA-256 mismatch (expected " + expHash.slice(0, 12) + "..., found " + String(sentinelLock.sentinelListSha256 || "").slice(0, 12) + "...)."
            });
          }
        }
      }
    }
    if (claimsLocked) {
      if (!sentinelLock || typeof sentinelLock !== "object" || !sentinelLock.lockedAt || !sentinelLock.sentinelListSha256 || !Array.isArray(sentinelLock.sentinelList) || !sentinelLock.sentinelList.length) {
        issues.push({
          severity: "P0",
          code: "unverified_sentinel_lock",
          message: "Manuscript claims externally locked sentinels without pre-query sr-sentinel-lock evidence (lockedAt timestamp and SHA-256 hash)."
        });
        return issues;
      }
      var lockMs = Date.parse(String(sentinelLock.lockedAt));
      var execMs = executedAt ? Date.parse(String(executedAt)) : NaN;
      var gapMs = (isFinite(lockMs) && isFinite(execMs)) ? (execMs - lockMs) : NaN;
      if (!isFinite(lockMs) || (isFinite(execMs) && gapMs < 1000) || sentinelLock.distinctWizardEvent !== true) {
        issues.push({
          severity: "P0",
          code: "unverified_sentinel_lock",
          lockedAt: String(sentinelLock.lockedAt || ""),
          executedAt: String(executedAt || ""),
          message: "Pre-query sentinel lock claim requires a distinct pre-execution wizard lock event (>= 1s before search execution, distinctWizardEvent=true); otherwise describe them honestly as 'sentinels from prior systematic reviews'."
        });
      }
    }
    return issues;
  }

  function checkChecklistPageRefs(checklistItems, pdfPages) {
    var issues = [];
    var items = Array.isArray(checklistItems) ? checklistItems : [];
    var pages = Array.isArray(pdfPages) ? pdfPages : [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || typeof it !== "object") continue;
      if (String(it.status || "").toUpperCase() === "N/A" || it.page == null || it.page === "") continue;
      var pg = Number(it.page);
      var itemName = String(it.item || ("Item " + (i + 1)));
      var secName = String(it.section || "");
      if (!isFinite(pg) || pg < 1 || pg > pages.length || Math.floor(pg) !== pg) {
        issues.push({
          severity: "P0",
          code: "checklist_page_mismatch",
          item: itemName,
          section: secName,
          citedPage: it.page,
          totalPages: pages.length,
          message: "Checklist item '" + itemName + "' cites page " + String(it.page) + ", which is outside the exported PDF page range (1-" + pages.length + ")."
        });
        continue;
      }
      var pageTxt = String(pages[pg - 1] || "").toLowerCase().replace(/\s+/g, " ");
      var matched = false;
      if (Array.isArray(it.anchors) && it.anchors.length) {
        for (var ai = 0; ai < it.anchors.length; ai++) {
          var aStr = String(it.anchors[ai] || "").toLowerCase().replace(/\s+/g, " ").trim();
          if (aStr && pageTxt.indexOf(aStr) >= 0) { matched = true; break; }
        }
      } else if (it.anchor) {
        var singleA = String(it.anchor || "").toLowerCase().replace(/\s+/g, " ").trim();
        if (singleA && pageTxt.indexOf(singleA) >= 0) matched = true;
      } else {
        var toks = secName.toLowerCase().split(/[^a-z0-9]+/);
        for (var ti = 0; ti < toks.length; ti++) {
          if (toks[ti] && toks[ti].length >= 4 && pageTxt.indexOf(toks[ti]) >= 0) { matched = true; break; }
        }
      }
      if (!matched) {
        issues.push({
          severity: "P0",
          code: "checklist_page_mismatch",
          item: itemName,
          section: secName,
          citedPage: pg,
          expectedAnchor: String(it.anchor || secName),
          message: "Checklist item '" + itemName + "' cites page " + pg + " (" + secName + "), but expected content ('" + String(it.anchor || secName) + "') was not found on page " + pg + "."
        });
      }
    }
    return issues;
  }

  function checkIdentifierVerificationLog(trials, verificationLog, datasetHash) {
    var issues = [];
    if (!Array.isArray(trials) || !trials.length) return issues;
    if (!verificationLog || typeof verificationLog !== "object") {
      issues.push({
        severity: "P0",
        code: "unverified_identifier",
        study: "All trials",
        pmid: "",
        message: "Identifier verification log with live lookup metadata is missing for included systematic review trials."
      });
      return issues;
    }
    if (datasetHash && String(verificationLog.datasetSha256 || "") !== String(datasetHash)) {
      issues.push({
        severity: "P0",
        code: "unverified_identifier",
        study: "Dataset binding",
        pmid: "",
        message: "Identifier verification log datasetSha256 does not match the bound dataset hash."
      });
    }
    var byPmid = {};
    if (Array.isArray(verificationLog.records)) {
      for (var ri = 0; ri < verificationLog.records.length; ri++) {
        var rec = verificationLog.records[ri];
        if (rec && rec.pmid) byPmid[String(rec.pmid).trim()] = rec;
      }
    } else if (verificationLog.records && typeof verificationLog.records === "object") {
      for (var pk in verificationLog.records) {
        if (Object.prototype.hasOwnProperty.call(verificationLog.records, pk)) {
          byPmid[String(pk).trim()] = verificationLog.records[pk];
        }
      }
    }
    for (var ti = 0; ti < trials.length; ti++) {
      var tr = trials[ti] || {};
      var lbl = String(tr.label || ("Trial " + (ti + 1)));
      var tPmid = tr.pmid ? String(tr.pmid).trim() : "";
      if (!tPmid) {
        issues.push({
          severity: "P0",
          code: "unverified_identifier",
          study: lbl,
          pmid: "",
          message: "Included trial '" + lbl + "' lacks a verified PMID."
        });
        continue;
      }
      var matchRec = byPmid[tPmid];
      if (!matchRec || matchRec.verified !== true || !String(matchRec.source || "").trim() || !String(matchRec.verifiedAt || "").trim()) {
        issues.push({
          severity: "P0",
          code: "unverified_identifier",
          study: lbl,
          pmid: tPmid,
          message: "Included trial '" + lbl + "' (PMID " + tPmid + ") has no verified source lookup record in the identifier verification log."
        });
      }
    }
    return issues;
  }

  function normPrismaDoiGate(d) {
    return String(d || "").trim().toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  }

  function checkPrismaRecordDerivation(prismaCounts, searchExports, screeningRecords) {
    var issues = [];
    if (!prismaCounts || typeof prismaCounts !== "object") {
      issues.push({
        severity: "P0",
        code: "prisma_not_derived",
        message: "PRISMA flow counts are missing and cannot be verified against search exports or screening records."
      });
      return issues;
    }
    var exps = Array.isArray(searchExports) ? searchExports : [];
    var scr = Array.isArray(screeningRecords) ? screeningRecords : [];
    if (!exps.length || !scr.length) {
      issues.push({
        severity: "P0",
        code: "prisma_not_derived",
        message: "PRISMA flow counts are not backed by record-level search exports and deduplicated screening decisions; attach database exports and screening records or switch to Demo mode."
      });
      return issues;
    }
    var rawArmTotal = 0;
    var rawDbArmSum = 0;
    var rawRegArmSum = 0;
    var canonMap = {};
    var canonList = [];
    var hasRecordMetadata = false;
    for (var ei = 0; ei < exps.length; ei++) {
      var ex = exps[ei] || {};
      var recs = Array.isArray(ex.records) ? ex.records : [];
      var dbName = String(ex.database || ex.name || ("Export " + (ei + 1)));
      var isReg = String(ex.sourceType || "").toLowerCase() === "register" || /clinicaltrials\.gov|ctri|isrctn|trials?\s*register/i.test(dbName);
      if (!ex.fileName || !ex.fileSha256 || !recs.length) {
        issues.push({
          severity: "P0",
          code: "prisma_not_derived",
          database: dbName,
          message: "Database search export for " + dbName + " lacks record rows or file SHA-256 hash."
        });
      } else {
        rawArmTotal += recs.length;
        if (isReg) rawRegArmSum += recs.length;
        else rawDbArmSum += recs.length;
        var cSrc = canonicalPrismaSourceGate(dbName, isReg);
        var cKey = (isReg ? "reg::" : "db::") + cSrc;
        if (!canonMap[cKey]) {
          canonMap[cKey] = {
            sourceType: isReg ? "register" : "database",
            seenPmid: {},
            seenDoi: {},
            seenNct: {},
            seenTitle: {},
            uniqueRows: [],
            uniqueCount: 0
          };
          canonList.push(cKey);
        }
        var cb = canonMap[cKey];
        for (var rIdx = 0; rIdx < recs.length; rIdx++) {
          var rec = recs[rIdx] || {};
          var rp = rec.pmid != null ? String(rec.pmid).trim() : "";
          var rd = normPrismaDoiGate(rec.doi);
          var rn = (rec.nct_id != null ? String(rec.nct_id) : (rec.nctId != null ? String(rec.nctId) : "")).trim().toUpperCase();
          var rt = normPrismaTitleGate(rec.title);
          if (rp || rd || rn || rt) hasRecordMetadata = true;
          if ((rp && cb.seenPmid[rp]) || (rd && cb.seenDoi[rd]) || (rn && cb.seenNct[rn])) {
            continue;
          }
          var priorT = rt ? cb.seenTitle[rt] : null;
          if (priorT) {
            var cp = Boolean(rp && priorT.pmid && rp !== priorT.pmid);
            var cd = Boolean(rd && priorT.doi && rd !== priorT.doi);
            var cn = Boolean(rn && priorT.nct_id && rn !== priorT.nct_id);
            if (!cp && !cd && !cn) {
              continue;
            }
          }
          if (rp) cb.seenPmid[rp] = true;
          if (rd) cb.seenDoi[rd] = true;
          if (rn) cb.seenNct[rn] = true;
          if (rt && !cb.seenTitle[rt]) cb.seenTitle[rt] = { pmid: rp, doi: rd, nct_id: rn };
          cb.uniqueCount++;
          cb.uniqueRows.push({
            record_id: String(rec.record_id || ""),
            pmid: rp,
            doi: rd,
            nct_id: rn,
            normTitle: rt
          });
        }
      }
    }
    var gSeenPmid = {};
    var gSeenDoi = {};
    var gSeenNct = {};
    var gSeenTitle = {};
    var derivedCrossSourceDupCount = 0;
    for (var gci = 0; gci < canonList.length; gci++) {
      var gRows = canonMap[canonList[gci]].uniqueRows || [];
      for (var gri = 0; gri < gRows.length; gri++) {
        var gr = gRows[gri];
        if ((gr.pmid && gSeenPmid[gr.pmid]) || (gr.doi && gSeenDoi[gr.doi]) || (gr.nct_id && gSeenNct[gr.nct_id])) {
          derivedCrossSourceDupCount++;
          continue;
        }
        if (gr.normTitle && gSeenTitle[gr.normTitle]) {
          var gpt = gSeenTitle[gr.normTitle];
          var gCp = Boolean(gr.pmid && gpt.pmid && gr.pmid !== gpt.pmid);
          var gCd = Boolean(gr.doi && gpt.doi && gr.doi !== gpt.doi);
          var gCn = Boolean(gr.nct_id && gpt.nct_id && gr.nct_id !== gpt.nct_id);
          if (!gCp && !gCd && !gCn) {
            derivedCrossSourceDupCount++;
            continue;
          }
        }
        if (gr.pmid && !gSeenPmid[gr.pmid]) gSeenPmid[gr.pmid] = true;
        if (gr.doi && !gSeenDoi[gr.doi]) gSeenDoi[gr.doi] = true;
        if (gr.nct_id && !gSeenNct[gr.nct_id]) gSeenNct[gr.nct_id] = true;
        if (gr.normTitle && !gSeenTitle[gr.normTitle]) gSeenTitle[gr.normTitle] = { pmid: gr.pmid, doi: gr.doi, nct_id: gr.nct_id };
      }
    }
    var exportedPmidsMap = {};
    var exportedPmidList = [];
    for (var exi = 0; exi < exps.length; exi++) {
      var exRecs = Array.isArray(exps[exi].records) ? exps[exi].records : [];
      for (var er = 0; er < exRecs.length; er++) {
        var ep = exRecs[er] && exRecs[er].pmid != null ? String(exRecs[er].pmid).trim() : "";
        if (ep && !exportedPmidsMap[ep]) {
          exportedPmidsMap[ep] = true;
          exportedPmidList.push(ep);
        }
      }
    }
    var screenedPmidsMap = {};
    for (var sci = 0; sci < scr.length; sci++) {
      var spm = scr[sci] && scr[sci].pmid != null ? String(scr[sci].pmid).trim() : "";
      if (spm) screenedPmidsMap[spm] = true;
    }
    var missingPmids = [];
    for (var mpi = 0; mpi < exportedPmidList.length; mpi++) {
      if (!screenedPmidsMap[exportedPmidList[mpi]]) missingPmids.push(exportedPmidList[mpi]);
    }
    if (missingPmids.length > 0) {
      issues.push({
        severity: "P0",
        code: "prisma_title_collision_drop",
        droppedPmids: missingPmids,
        message: "Exported distinct PMID(s) (" + missingPmids.slice(0, 5).join(", ") + ") vanished during deduplication and are missing from screening decisions; never merge distinct PMIDs/DOIs by normalized title alone."
      });
    }
    var unionDbTotal = 0;
    var unionRegTotal = 0;
    for (var ci = 0; ci < canonList.length; ci++) {
      var cObj = canonMap[canonList[ci]];
      if (cObj.sourceType === "register") unionRegTotal += cObj.uniqueCount;
      else unionDbTotal += cObj.uniqueCount;
    }
    var unionTotal = unionDbTotal + unionRegTotal;
    if (rawArmTotal > unionTotal && (Number(prismaCounts.recordsIdentified) === rawArmTotal || Number(prismaCounts.recordsFromDatabases) === rawDbArmSum)) {
      issues.push({
        severity: "P0",
        code: "prisma_arm_double_count",
        rawArmTotal: rawArmTotal,
        canonicalUnionTotal: unionTotal,
        rawDbArmSum: rawDbArmSum,
        canonicalDbUnion: unionDbTotal,
        message: "PRISMA identification double-counts overlapping query arms from the same database (" + rawDbArmSum + " summed database hits vs " + unionDbTotal + " unique records in canonical database unions; total " + unionTotal + " including " + unionRegTotal + " register records). Report unique per-database union counts in PRISMA flow and state sibling arm overlap separately."
      });
    }
    var recIdentified = unionTotal;
    var recScreened = scr.length;
    var dupRemoved = recIdentified - recScreened;
    if (dupRemoved < 0) {
      issues.push({
        severity: "P0",
        code: "prisma_not_derived",
        message: "Deduplicated screening record count (" + recScreened + ") exceeds total exported database records (" + recIdentified + ")."
      });
    }
    if (hasRecordMetadata && dupRemoved !== derivedCrossSourceDupCount) {
      issues.push({
        severity: "P0",
        code: "prisma_unverified_duplicate_count",
        claimedDuplicates: dupRemoved,
        derivedCrossSourceDuplicates: derivedCrossSourceDupCount,
        expectedScreened: recIdentified - derivedCrossSourceDupCount,
        actualScreened: recScreened,
        message: "Cross-source duplicates claimed (" + dupRemoved + ") do not match the " + derivedCrossSourceDupCount + " exact identifier/title duplicate pairs derived from the exported CSVs (canonical identified=" + recIdentified + ", true deduplicated union=" + (recIdentified - derivedCrossSourceDupCount) + ", screened=" + recScreened + "). Screen the true deduplicated union or evidence every duplicate pair with matching keys."
      });
    }
    var recExcludedTa = 0;
    var repAssessed = 0;
    var repExcluded = 0;
    var studIncluded = 0;
    for (var si = 0; si < scr.length; si++) {
      var row = scr[si] || {};
      if (!row.record_id && !row.citation && !row.pmid) {
        issues.push({
          severity: "P0",
          code: "prisma_not_derived",
          message: "Screening decision row " + (si + 1) + " is missing record_id/citation/pmid identifier."
        });
        break;
      }
      var stg = String(row.consensus_stage || "").toLowerCase().trim();
      var ftd = String(row.fulltext_decision || "").toLowerCase().trim();
      if (stg === "excluded_title_abstract" || stg === "title_abstract_excluded") {
        recExcludedTa++;
      } else if (stg === "fulltext_excluded" || stg === "excluded_fulltext" || ftd === "exclude" || ftd === "excluded") {
        repAssessed++;
        repExcluded++;
        if (!String(row.exclusion_reason || "").trim()) {
          issues.push({
            severity: "P0",
            code: "prisma_not_derived",
            recordId: String(row.record_id || (si + 1)),
            message: "Full-text excluded record '" + String(row.record_id || (si + 1)) + "' is missing an explicit exclusion reason."
          });
        }
      } else if (stg === "included" || ftd === "include" || ftd === "included") {
        repAssessed++;
        studIncluded++;
      } else {
        issues.push({
          severity: "P0",
          code: "prisma_not_derived",
          recordId: String(row.record_id || (si + 1)),
          message: "Screening record '" + String(row.record_id || (si + 1)) + "' has unrecognized consensus_stage '" + stg + "'."
        });
      }
    }
    var expectedPairs = [
      ["recordsIdentified", recIdentified],
      ["duplicatesRemoved", dupRemoved],
      ["recordsScreened", recScreened],
      ["recordsExcluded", recExcludedTa],
      ["reportsAssessed", repAssessed],
      ["reportsExcluded", repExcluded],
      ["studiesIncluded", studIncluded]
    ];
    for (var pi = 0; pi < expectedPairs.length; pi++) {
      var fld = expectedPairs[pi][0];
      var expVal = expectedPairs[pi][1];
      var actVal = Number(prismaCounts[fld] != null ? prismaCounts[fld] : (fld === "duplicatesRemoved" && prismaCounts.recordsDuplicatesRemoved != null ? prismaCounts.recordsDuplicatesRemoved : NaN));
      if (!isFinite(actVal) || actVal !== expVal) {
        issues.push({
          severity: "P0",
          code: "prisma_not_derived",
          field: fld,
          expected: expVal,
          actual: actVal,
          message: "PRISMA count '" + fld + "' (" + String(actVal) + ") does not match record-derived count (" + String(expVal) + ") from attached search exports and screening decisions."
        });
      }
    }
    return issues;
  }

  function checkProsperoVerificationLog(prosperoId, prosperoLog, expectedTitle, expectedAuthors, manuscriptFullText, editorDocsText) {
    var issues = [];
    var idTrim = String(prosperoId || "").trim();
    if (!idTrim) {
      issues.push({
        severity: "P0",
        code: "unverified_prospero",
        message: "PROSPERO registration ID is required for non-demo systematic review submission."
      });
      return issues;
    }
    if (!prosperoLog || typeof prosperoLog !== "object") {
      issues.push({
        severity: "P0",
        code: "unverified_prospero",
        prosperoId: idTrim,
        message: "PROSPERO verification log (sr-prospero-verification.json) is missing for " + idTrim + "."
      });
      return issues;
    }
    var srcStr = String(prosperoLog.source || "");
    var isUploadOnly = String(prosperoLog.verificationMethod || "").toLowerCase() === "upload_only" || /user[- ]uploaded|uploaded\b/i.test(srcStr);
    var isHonestUnverified = prosperoLog.verified === false && /not independently verified/i.test(String(prosperoLog.verificationStatus || ""));
    if (prosperoLog.verified === true && isUploadOnly) {
      issues.push({
        severity: "P0",
        code: "prospero_upload_only_unverified",
        prosperoId: idTrim,
        source: srcStr,
        message: "Uploaded PROSPERO PDF alone cannot set verified=true for " + idTrim + "; cross-check live crd.york.ac.uk or mark verificationStatus='not independently verified' without claiming prospective registration."
      });
    } else if (String(prosperoLog.prosperoId || "").trim() !== idTrim || (prosperoLog.verified !== true && !isHonestUnverified)) {
      issues.push({
        severity: "P0",
        code: "unverified_prospero",
        prosperoId: idTrim,
        message: "PROSPERO verification log does not confirm verified registration for " + idTrim + "."
      });
    }
    var combinedEditorText = [manuscriptFullText || "", editorDocsText || ""].filter(Boolean).join("\n");
    if (prosperoLog.verified !== true && combinedEditorText) {
      var idLow = idTrim.toLowerCase();
      var edLow = combinedEditorText.toLowerCase();
      if ((idLow && edLow.indexOf(idLow) >= 0) || /\bCRD\d{8,13}\b/i.test(combinedEditorText)) {
        issues.push({
          severity: "P0",
          code: "unverified_prospero_id_in_manuscript",
          prosperoId: idTrim,
          message: "Unverified PROSPERO ID (" + idTrim + ") must not appear in editor-facing manuscript, cover letter, or checklist while verified=false; omit the ID and state 'protocol registration not independently verified' until live registry verification succeeds."
        });
      }
      if (/\bprospectively\b|\bprospective\s+(?:PROSPERO\s+)?regist/i.test(combinedEditorText)) {
        issues.push({
          severity: "P0",
          code: "prospective_claim_unverified",
          prosperoId: idTrim,
          message: "Manuscript claims prospective PROSPERO registration while " + idTrim + " is not independently verified by the live NIHR PROSPERO registry; remove 'prospectively' or supply a verified registry record."
        });
      }
    }
    if (prosperoLog.verified !== true && (prosperoLog.registeredTitle != null && String(prosperoLog.registeredTitle).trim() !== "" || prosperoLog.registeredAuthors != null && String(prosperoLog.registeredAuthors).trim() !== "" || prosperoLog.registeredDate != null && String(prosperoLog.registeredDate).trim() !== "")) {
      issues.push({
        severity: "P0",
        code: "unverified_prospero_metadata_asserted",
        prosperoId: idTrim,
        message: "registeredTitle, registeredAuthors, and registeredDate must be null (with registeredMetadataSource='user-asserted') when PROSPERO live verification is not independently confirmed."
      });
    }
    if (/fixture|test|demo|mock|stub|synthetic/i.test(srcStr)) {
      issues.push({
        severity: "P0",
        code: "fixture_prospero_source",
        prosperoId: idTrim,
        source: String(prosperoLog.source || ""),
        message: "PROSPERO verification source ('" + prosperoLog.source + "') is a fixture/demo source; fetch the live NIHR PROSPERO record or upload the official registration certificate PDF."
      });
    }
    if (!String(prosperoLog.capturedResponseFile || prosperoLog.capturedResponseBody || "").trim()) {
      issues.push({
        severity: "P0",
        code: "unverified_prospero",
        prosperoId: idTrim,
        message: "PROSPERO verification record for " + idTrim + " must reference a captured registry document file (capturedResponseFile) in the submission package so responseSha256 is independently verifiable."
      });
    }
    var missingRegFields = prosperoLog.verified === true && (!String(prosperoLog.registeredTitle || "").trim() || !String(prosperoLog.registeredDate || "").trim());
    if (!String(prosperoLog.registryUrl || "").trim() || missingRegFields || !String(prosperoLog.source || "").trim() || !String(prosperoLog.fetchedAt || prosperoLog.verifiedAt || "").trim() || String(prosperoLog.responseSha256 || "").trim().length < 16) {
      issues.push({
        severity: "P0",
        code: "unverified_prospero",
        prosperoId: idTrim,
        message: "PROSPERO verification record for " + idTrim + " lacks fetched registry URL, response SHA-256 hash, timestamp, or (when verified) title/date."
      });
    }
    if (expectedTitle && prosperoLog.registeredTitle) {
      var expTokens = String(expectedTitle).toLowerCase().split(/[^a-z0-9]+/);
      var regLow = String(prosperoLog.registeredTitle).toLowerCase();
      var stopToks = { review: 1, systematic: 1, analysis: 1, study: 1, controlled: 1, trials: 1, against: 1, across: 1 };
      var overlap = 0, tested = 0;
      for (var ti = 0; ti < expTokens.length; ti++) {
        var tw = expTokens[ti];
        if (tw && tw.length >= 4 && !stopToks[tw]) {
          tested++;
          if (regLow.indexOf(tw) >= 0) overlap++;
        }
      }
      if (tested >= 2 && overlap < 2) {
        issues.push({
          severity: "P0",
          code: "prospero_mismatch",
          prosperoId: idTrim,
          message: "PROSPERO registered title ('" + prosperoLog.registeredTitle + "') does not match this systematic review manuscript title."
        });
      }
    }
    if (expectedAuthors && prosperoLog.registeredAuthors) {
      var firstAuth = String(expectedAuthors).split(",")[0].replace(/\b(?:Dr|Prof)\.?\s*/gi, "").trim();
      var authParts = firstAuth.split(/\s+/);
      var surname = authParts[authParts.length - 1] ? authParts[authParts.length - 1].toLowerCase() : "";
      if (surname && surname.length >= 3 && String(prosperoLog.registeredAuthors).toLowerCase().indexOf(surname) < 0) {
        issues.push({
          severity: "P0",
          code: "prospero_mismatch",
          prosperoId: idTrim,
          message: "PROSPERO registered authors ('" + prosperoLog.registeredAuthors + "') do not match manuscript lead author ('" + firstAuth + "')."
        });
      }
    }
    return issues;
  }

  function checkSearchExportIntegrity(searchExports, identifierLog, opt) {
    var issues = [];
    var o = opt || {};
    var exps = Array.isArray(searchExports) ? searchExports : [];
    if (!exps.length) return issues;
    if (o.searchThroughDate && o.executedAt) {
      var stIso = String(o.searchThroughDate).trim().slice(0, 10);
      var exIso = String(o.executedAt).trim().slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(stIso) && /^\d{4}-\d{2}-\d{2}$/.test(exIso) && stIso !== exIso) {
        issues.push({
          severity: "P0",
          code: "search_date_mismatch",
          searchThroughDate: stIso,
          executedAt: exIso,
          message: "Stated search cutoff date (" + stIso + ") contradicts live database execution date (" + exIso + ")."
        });
      }
    }
    var byPmid = {};
    var byDoi = {};
    var byNct = {};
    var hasLog = !!(identifierLog && typeof identifierLog === "object" && (Array.isArray(identifierLog.records) || typeof identifierLog.records === "object"));
    if (hasLog) {
      var recList = Array.isArray(identifierLog.records) ? identifierLog.records : [];
      for (var li = 0; li < recList.length; li++) {
        var lr = recList[li];
        if (!lr) continue;
        if (lr.pmid) byPmid[String(lr.pmid).trim()] = lr;
        if (lr.doi) byDoi[String(lr.doi).trim().toLowerCase()] = lr;
        if (lr.nct_id) byNct[String(lr.nct_id).trim().toUpperCase()] = lr;
        if (lr.nctId) byNct[String(lr.nctId).trim().toUpperCase()] = lr;
      }
      if (!Array.isArray(identifierLog.records) && identifierLog.records) {
        for (var pk in identifierLog.records) {
          if (Object.prototype.hasOwnProperty.call(identifierLog.records, pk)) {
            byPmid[String(pk).trim()] = identifierLog.records[pk];
          }
        }
      }
    }
      var generalByPmid = {};
      var generalByDoi = {};
      var generalArmsFound = 0;
      for (var ei = 0; ei < exps.length; ei++) {
      var ex = exps[ei] || {};
      var dbName = String(ex.database || ex.fileName || ("Export " + (ei + 1)));
      var recs = Array.isArray(ex.records) ? ex.records : [];
      var isCrossref = /crossref/i.test(dbName);
      var qStr = String(ex.query || "");
      if (ex.isPicoGeneralStrategy === true) {
        if (/"statistically analyzed"|"twenty-year"|"Protective"\[ti\]|"Conference Proceedings"\[Publication Type\]|\[\s*(?:au|author|fau)\s*\]|\b(?:Aronson|Ferguson|Rosenthal|Hart|Madras)\b/i.test(qStr)) {
          issues.push({
            severity: "P0",
            code: "bespoke_search_clause_detected",
            database: dbName,
            message: "PICO-only general search strategy for " + dbName + " contains a bespoke title, publication-type, or author clause targeting known papers; restrict to pure PICO MeSH and tiab concepts and report sentinel sensitivity honestly."
          });
        }
      }
      if (ex.isGeneralStrategy === true) {
        generalArmsFound++;
        if (/\[\s*(?:au|author|fau)\s*\]/i.test(qStr) || /\b(?:Aronson|Ferguson|Rosenthal|Hart|Madras)\b/i.test(qStr)) {
          issues.push({
            severity: "P0",
            code: "sentinel_missed_by_general_search",
            database: dbName,
            message: "General search strategy for " + dbName + " contains hand-written author-name strings; sentinel trials must be retrieved by a general MeSH/abstract strategy."
          });
        }
        for (var gi = 0; gi < recs.length; gi++) {
          var gr = recs[gi] || {};
          if (gr.pmid != null && String(gr.pmid).trim()) generalByPmid[String(gr.pmid).trim()] = true;
          if (gr.doi != null && String(gr.doi).trim()) generalByDoi[String(gr.doi).trim().toLowerCase()] = true;
        }
      }
      var isBroadMesh = /\[MeSH\]/i.test(qStr) && !/\[Title\]/i.test(qStr);
      if ((isBroadMesh && recs.length < 30) || (ex.expectedMinYield && recs.length < Number(ex.expectedMinYield))) {
        issues.push({
          severity: "P0",
          code: "implausible_search_yield",
          database: dbName,
          recordCount: recs.length,
          message: "Search export for " + dbName + " yielded only " + recs.length + " records for an unrestricted MeSH query, which is implausibly low."
        });
      }
      var numPmids = [];
      var seqNums = [];
      var reportedCrossref = false;
      var reportedUnverified = false;
      var reportedPeerReview = false;
      if (ex.totalHits != null && isFinite(Number(ex.totalHits)) && Number(ex.totalHits) > 0 && (recs.length / Number(ex.totalHits)) < 0.95) {
        issues.push({
          severity: "P0",
          code: "truncated_search_export",
          database: dbName,
          totalHits: Number(ex.totalHits),
          retrievedCount: recs.length,
          coverageRatio: Number((recs.length / Number(ex.totalHits)).toFixed(4)),
          message: "Database " + dbName + " retrieved only " + recs.length + " of " + Number(ex.totalHits) + " total hits (" + (100 * recs.length / Number(ex.totalHits)).toFixed(2) + "%); exhaustive retrieval (>= 95% of matching hits) is required regardless of sampling rules."
        });
      }
      if (ex.searchThroughDate && ex.executedAt) {
        var dbSt = String(ex.searchThroughDate).trim().slice(0, 10);
        var dbEx = String(ex.executedAt).trim().slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(dbSt) && /^\d{4}-\d{2}-\d{2}$/.test(dbEx) && dbSt !== dbEx) {
          issues.push({
            severity: "P0",
            code: "search_date_mismatch",
            database: dbName,
            searchThroughDate: dbSt,
            executedAt: dbEx,
            message: "Database " + dbName + " states search-through date " + dbSt + " vs execution date " + dbEx + "."
          });
        }
      }
      for (var ri = 0; ri < recs.length; ri++) {
        var row = recs[ri] || {};
        var rp = row.pmid != null ? String(row.pmid).trim() : "";
        var rd = row.doi != null ? String(row.doi).trim().toLowerCase() : "";
        var rnct = (row.nct_id != null ? String(row.nct_id) : (row.nctId != null ? String(row.nctId) : "")).trim().toUpperCase();
        var ridMatch = String(row.record_id || "").match(/^[A-Z]+-(\d+)$/);
        if (ridMatch) {
          seqNums.push(Number(ridMatch[1]));
        }
        if (!reportedPeerReview && /\bnews in brief\b|\bmedical news\b|\bnews:\b|\bfaculty opinions\b|\bpeer review\b|\bdecision letter\b|\bauthor response\b|\breferee report\b/i.test(String(row.title || ""))) {
          reportedPeerReview = true;
          issues.push({
            severity: "P0",
            code: "peer_review_artefact_in_export",
            database: dbName,
            title: String(row.title || ""),
            message: "Export " + dbName + " includes a peer-review/recommendation artefact ('" + String(row.title || "") + "') instead of an original research article."
          });
        }
        if (isCrossref && rp && !reportedCrossref) {
          reportedCrossref = true;
          issues.push({
            severity: "P0",
            code: "crossref_with_pmid",
            database: dbName,
            pmid: rp,
            message: "Crossref export (" + dbName + ") contains a PMID ('" + rp + "'); Crossref supplies DOIs, not PubMed PMIDs."
          });
        }
        if (rp && /^\d+$/.test(rp)) {
          numPmids.push(Number(rp));
        }
        if (hasLog && !reportedUnverified) {
          var vRec = (rp && byPmid[rp]) || (rd && byDoi[rd]) || (rnct && byNct[rnct]) || null;
          if (!vRec || vRec.verified !== true) {
            reportedUnverified = true;
            issues.push({
              severity: "P0",
              code: "unverified_export_record",
              database: dbName,
              identifier: rp || rd || rnct || String(row.record_id || (ri + 1)),
              message: "Exported record '" + String(row.title || rp || rd || rnct || row.record_id) + "' in " + dbName + " is missing live identifier verification."
            });
          }
        }
      }
      if (numPmids.length >= 3) {
        numPmids.sort(function (a, b) { return a - b; });
        for (var pi = 0; pi <= numPmids.length - 3; pi++) {
          if (numPmids[pi + 1] === numPmids[pi] + 1 && numPmids[pi + 2] === numPmids[pi + 1] + 1) {
            issues.push({
              severity: "P0",
              code: "synthetic_identifier_detected",
              database: dbName,
              sample: String(numPmids[pi]) + "," + String(numPmids[pi + 1]) + "," + String(numPmids[pi + 2]),
              message: "Export " + dbName + " contains consecutive sequential integer PMIDs (" + numPmids[pi] + "-" + numPmids[pi + 2] + "), indicating synthetic fabrication."
            });
            break;
          }
        }
      }
      if (seqNums.length >= 2 && seqNums.length === recs.length) {
        seqNums.sort(function (a, b) { return a - b; });
        for (var si = 0; si < seqNums.length; si++) {
          if (seqNums[si] !== si + 1) {
            issues.push({
              severity: "P0",
              code: "non_contiguous_export_ids",
              database: dbName,
              expectedSeq: si + 1,
              actualSeq: seqNums[si],
              message: "Export " + dbName + " has non-contiguous record_id sequence (expected #" + (si + 1) + ", found #" + seqNums[si] + "), indicating post-hoc curation."
            });
            break;
          }
        }
      }
    }
    if (Array.isArray(o.sentinelIdentifiers) && o.sentinelIdentifiers.length) {
      if (generalArmsFound === 0) {
        issues.push({
          severity: "P0",
          code: "sentinel_missed_by_general_search",
          message: "No general MeSH/abstract or trials-register search strategy export was provided for sentinel sensitivity verification."
        });
      } else {
        for (var sIdx = 0; sIdx < o.sentinelIdentifiers.length; sIdx++) {
          var sid = String(o.sentinelIdentifiers[sIdx] || "").trim();
          var sidLow = sid.toLowerCase();
          if (sid && !generalByPmid[sid] && !generalByDoi[sidLow]) {
            issues.push({
              severity: "P0",
              code: "sentinel_missed_by_general_search",
              identifier: sid,
              message: "Sentinel trial " + sid + " was not retrieved by the general MeSH/abstract or trials-register search strategy."
            });
          }
        }
      }
    }
    return issues;
  }

  function countWordsSimple(text) {
    var s = String(text || "").replace(/\s+/g, " ").trim();
    return s ? s.split(" ").length : 0;
  }

  function checkDocumentDepth(docType, sectionsInput, refCount) {
    var issues = [];
    var dt = String(docType || "").toLowerCase();
    var totalWords = 0;
    var rolWords = 0;
    if (Array.isArray(sectionsInput)) {
      for (var i = 0; i < sectionsInput.length; i++) {
        var sec = sectionsInput[i] || {};
        if (sec.id === "title" || sec.id === "keywords") continue;
        var w = countWordsSimple(sec.text || "");
        totalWords += w;
        if (sec.id === "literature" || /review of literature/i.test(String(sec.heading || ""))) {
          rolWords += w;
        }
      }
    } else if (sectionsInput && typeof sectionsInput === "object") {
      for (var k in sectionsInput) {
        if (!Object.prototype.hasOwnProperty.call(sectionsInput, k) || k === "title" || k === "keywords") continue;
        var wk = countWordsSimple(sectionsInput[k]);
        totalWords += wk;
        if (k === "literature" || /review/i.test(k)) {
          rolWords += wk;
        }
      }
    }
    if (dt === "thesis" || dt.indexOf("thesis") >= 0 || dt.indexOf("dissertation") >= 0) {
      if (rolWords < 1500) {
        issues.push({
          severity: "P0",
          code: "thesis_rol_depth_insufficient",
          rolWords: rolWords,
          requiredWords: 1500,
          message: "Thesis Review of Literature is only " + rolWords + " words (minimum 1,500 words across themed subsections required for postgraduate university submission)."
        });
      }
      if (totalWords < 3400) {
        issues.push({
          severity: "P0",
          code: "thesis_total_depth_insufficient",
          totalWords: totalWords,
          requiredWords: 3400,
          message: "Thesis core chapter prose is only " + totalWords + " words (minimum 3,400 core words / ~6,500 total dissertation words required)."
        });
      }
      if (refCount != null && Number(refCount) < 30) {
        issues.push({
          severity: "P0",
          code: "thesis_ref_count_insufficient",
          refCount: Number(refCount),
          requiredRefs: 30,
          message: "Thesis cites only " + Number(refCount) + " references (minimum 30 peer-reviewed citations required for dissertation Review of Literature and Discussion)."
        });
      }
    } else if (sectionsInput && totalWords > 0 && totalWords < (/case[ -](?:report|series)/.test(dt) ? 500 : 1600)) {
      /* Letters and brief reports run 950 to 1,400 words: warn, do not block. */
      issues.push({
        severity: totalWords < (/case[ -](?:report|series)/.test(dt) ? 500 : 800) ? "P0" : "P1",
        code: "manuscript_depth_insufficient",
        docType: dt,
        totalWords: totalWords,
        requiredWords: 1600,
        message: "Manuscript body depth (" + totalWords + " words) is short for a full " + (/case[ -](?:report|series)/.test(dt) ? "case report (500 words or more)." : "article (1,600 words or more). Check that your journal takes brief reports.")
      });
    }
    return issues;
  }

  function checkCohortBalanceConsistency(renderedText, statsObj) {
    var issues = [];
    var txt = String(renderedText || "");
    if (!txt || !statsObj || typeof statsObj !== "object") return issues;
    var maxSmd = Number(statsObj.maxBaselineSmd);
    if (!isFinite(maxSmd)) {
      var smdKeys = ["ageSmd", "maleSmd", "egfrSmd", "sbpSmd", "dmSmd"];
      maxSmd = 0;
      for (var i = 0; i < smdKeys.length; i++) {
        var v = Number(statsObj[smdKeys[i]]);
        if (isFinite(v) && v > maxSmd) maxSmd = v;
      }
    }
    if (maxSmd > 0.10) {
      var claimRx = /\ball\s+(?:baseline\s+)?SMD\s*(?:<=|\u2264)\s*0\.10\b|\bverified\s+by\s+SMD\s*(?:<=|\u2264)\s*0\.10\b|\bbalanced\s*\(\s*all\s+SMD\s*(?:<=|\u2264)\s*0\.10\s*\)/i;
      var m = txt.match(claimRx);
      if (m && m[0]) {
        issues.push({
          severity: "P0",
          code: "cohort_balance_contradiction",
          maxBaselineSmd: maxSmd.toFixed(2),
          sample: m[0],
          message: "Manuscript claims '" + m[0] + "', contradicting dataset Table 1 maximum baseline SMD = " + maxSmd.toFixed(2) + " (> 0.10)."
        });
      }
    }
    return issues;
  }

  function checkIdentifierConsistency(trials, references, fullText) {
    var issues = [];
    if (!Array.isArray(trials) || !trials.length) return issues;
    var refPmids = {};
    var refSurnames = {};
    var refs = Array.isArray(references) ? references : [];
    for (var ri = 0; ri < refs.length; ri++) {
      var rf = refs[ri];
      var rStr = typeof rf === "string" ? rf : ((rf && (rf.title || rf.citation || "")) + " " + ((rf && rf.pmid) ? ("PMID " + rf.pmid) : ""));
      var pmMatch = rStr.match(/\bPMID[:\s]*(\d{4,9})\b/i) || (rf && rf.pmid ? [null, String(rf.pmid)] : null);
      if (pmMatch && pmMatch[1]) {
        refPmids[String(pmMatch[1])] = rStr;
        var sur = rStr.replace(/^\d+\.\s*/, "").trim().split(/[\s,;]+/)[0].toLowerCase();
        if (sur) refSurnames[sur] = String(pmMatch[1]);
      }
    }
    var txtLow = String(fullText || "").toLowerCase();
    for (var ti = 0; ti < trials.length; ti++) {
      var tr = trials[ti] || {};
      var lbl = String(tr.label || ("Trial " + (ti + 1)));
      var tPmid = tr.pmid ? String(tr.pmid).trim() : "";
      var firstTok = lbl.toLowerCase().split(/[\s,;]+/)[0];
      if (firstTok === "tb" && /madras/i.test(lbl)) firstTok = "madras";
      if (tPmid) {
        if (!refPmids[tPmid]) {
          issues.push({
            severity: "P0",
            code: "identifier_mismatch",
            study: lbl,
            pmid: tPmid,
            message: "Included trial '" + lbl + "' carries PMID " + tPmid + " in dataset/Table 1, which is absent from References."
          });
        }
      }
      if (txtLow && firstTok && txtLow.indexOf(firstTok) < 0) {
        issues.push({
          severity: "P0",
          code: "identifier_mismatch",
          study: lbl,
          pmid: tPmid,
          message: "Included trial '" + lbl + "' is not cited in manuscript text."
        });
      }
    }
    return issues;
  }

  function checkPackageCompleteness(presentFiles, requiredFiles) {
    var issues = [];
    var have = {};
    var pres = Array.isArray(presentFiles) ? presentFiles : [];
    for (var i = 0; i < pres.length; i++) have[String(pres[i])] = true;
    var req = Array.isArray(requiredFiles) ? requiredFiles : [];
    for (var j = 0; j < req.length; j++) {
      var f = String(req[j] || "");
      if (f && !have[f]) {
        issues.push({
          severity: "P0",
          code: "missing_package_file",
          fileName: f,
          message: "Required submission package file '" + f + "' is missing from the exported bundle."
        });
      }
    }
    return issues;
  }

  function checkDummyAttachments(man) {
    var issues = [];
    if (!man || typeof man !== "object") return issues;
    var rx = /dummy|mock|fake|placeholder|sample_temp/i;
    if (man.iecLetterName && rx.test(String(man.iecLetterName))) {
      issues.push({
        severity: "P0",
        code: "dummy_attachment_blocked",
        message: "Dummy IEC attachment filename ('" + man.iecLetterName + "') is blocked from submission export."
      });
    }
    if (man.consentFileName && rx.test(String(man.consentFileName))) {
      issues.push({
        severity: "P0",
        code: "dummy_attachment_blocked",
        message: "Dummy consent attachment filename ('" + man.consentFileName + "') is blocked from submission export."
      });
    }
    return issues;
  }

  function checkPdfVsPackageReconciliation(renderedPdfText, statsObj, studyType) {
    var issues = [];
    var txt = String(renderedPdfText || "");
    if (!txt || !statsObj || typeof statsObj !== "object") return issues;
    var st = String(studyType || "").toLowerCase();
    var required = [];
    if (/case[\s_-]?control/.test(st)) {
      if (statsObj.mcnemarOr) required.push({ key: "mcnemarOr", val: String(statsObj.mcnemarOr) });
      if (statsObj.adjOr) required.push({ key: "adjOr", val: String(statsObj.adjOr) });
    } else if (/cohort/.test(st)) {
      if (statsObj.hr) required.push({ key: "hr", val: String(statsObj.hr) });
      if (statsObj.totalPy) required.push({ key: "totalPy", val: String(statsObj.totalPy) });
    } else if (/thesis|dissertation|cross/.test(st)) {
      if (statsObj.prevalencePct) required.push({ key: "prevalencePct", val: String(statsObj.prevalencePct) });
      if (statsObj.aurocCombined) required.push({ key: "aurocCombined", val: String(statsObj.aurocCombined) });
      if (statsObj.durAdjOr) required.push({ key: "durAdjOr", val: String(statsObj.durAdjOr) });
      if (statsObj.hba1cAdjOr) required.push({ key: "hba1cAdjOr", val: String(statsObj.hba1cAdjOr) });
    } else if (/case/.test(st)) {
      if (statsObj.rRatio) required.push({ key: "rRatio", val: String(statsObj.rRatio) });
      if (statsObj.peakAlt) required.push({ key: "peakAlt", val: String(statsObj.peakAlt) });
    } else {
      if (statsObj.pooledRr) required.push({ key: "pooledRr", val: String(statsObj.pooledRr) });
      if (statsObj.i2) required.push({ key: "i2", val: String(statsObj.i2).replace(/%$/, "") });
    }
    for (var i = 0; i < required.length; i++) {
      var item = required[i];
      if (txt.indexOf(item.val) < 0) {
        issues.push({
          severity: "P0",
          code: "pdf_package_stat_mismatch",
          field: item.key,
          expected: item.val,
          message: "Submission PDF text does not match dataset-recomputed supplement stat " + item.key + " = " + item.val + "."
        });
      }
    }
    return issues;
  }

  function checkTableCrossRefs(text, tableCount) {
    var issues = [];
    var nTables = Number(tableCount || 0);
    if (!text || nTables < 0) return issues;
    var rx = /\bTable\s+(\d+)\b/g;
    var m;
    var bad = {};
    while ((m = rx.exec(String(text))) !== null) {
      var num = parseInt(m[1], 10);
      if (num > nTables && !bad[num]) {
        bad[num] = true;
        issues.push({
          severity: "P0",
          code: "phantom_table_reference",
          tableNumber: num,
          tableCount: nTables,
          message: "Manuscript cites Table " + num + ", but only " + nTables + " tables exist in the exported document."
        });
      }
    }
    return issues;
  }

  function checkTypographyLint(renderedPdfText) {
    var issues = [];
    var s = String(renderedPdfText || "");
    if (!s) return issues;
    var checks = [
      { rx: />=/g, label: "raw ASCII '>=' instead of typographic '>='" },
      { rx: /<=/g, label: "raw ASCII '<=' instead of typographic '<='" },
      { rx: /\bI2\b/g, label: "unformatted 'I2' instead of superscript 'I2'" },
      { rx: /\bm\^2\b/g, label: "unformatted 'm^2' instead of superscript 'm2'" },
      { rx: /\d+(?:\.\d+)?\s*x\s*ULN\b/gi, label: "ASCII 'x ULN' instead of multiplication sign" },
      { rx: /\*\*/g, label: "raw markdown '**' bold delimiter" }
    ];
    for (var i = 0; i < checks.length; i++) {
      var matches = s.match(checks[i].rx);
      if (matches && matches.length) {
        issues.push({
          severity: "P0",
          code: "raw_ascii_typography_leak",
          count: matches.length,
          sample: matches[0],
          message: "PDF text contains " + matches.length + " instance(s) of " + checks[i].label + " (sample: '" + matches[0] + "')."
        });
      }
    }
    return issues;
  }

  var VERIFIED_WALKTHROUGH_VIDEOS = {
    prospero: {
      url: "https://www.youtube.com/watch?v=DDKRoxA5dJ8",
      title: "Steps to register a protocol for systematic review at PROSPERO (Dr Deep Dutta Endocrinologist)",
      channel: "Deep Dutta",
      oembedVerified: true
    },
    orcid: {
      url: "https://www.youtube.com/watch?v=77cJic21JSU",
      title: "ORCID iD Explained! How to Register, Create & Manage Your ORCID Profile | Research Methodology",
      channel: "SPM & Research with Dr Rock Britto",
      oembedVerified: true
    },
    ctri: {
      url: "https://www.youtube.com/watch?v=5bBJJEakklU",
      title: "Learn How to Fill CTRI Form Step by Step | Complete Online Guide | Clinical Trial Registry India",
      channel: "Physiovigyan",
      oembedVerified: true
    },
    iec: {
      url: "https://www.youtube.com/watch?v=gLMsDWzJYR0",
      title: "Institutional Review Board (IRB) Institutional Ethics Committee (IEC) - as per ICH",
      channel: "MSM VGL",
      oembedVerified: true
    },
    consent: {
      url: "https://www.youtube.com/watch?v=A1aDecT7ONE",
      title: "Informed Consent in Clinical Practice | Ethics, Communication & Patient Autonomy",
      channel: "Edusurg Clinics",
      oembedVerified: true
    },
    dataset: {
      url: "https://www.youtube.com/watch?v=2KatvaeCCOA",
      title: "How to Import CSV Files into SPSS for Statistical Analysis",
      channel: "Learning A-Z",
      oembedVerified: true
    },
    declarations: {
      url: "https://www.youtube.com/watch?v=r_KltaMwFHk",
      title: "How to Write a Conflicts of Interest Statement for a Manuscript",
      channel: "Crystal Herron",
      oembedVerified: true
    }
  };

  function buildGuidedRecovery(issue, context) {
    var it = issue || {};
    var ctx = context || {};
    var code = String(it.code || "submission_blocked");
    var titleTxt = String(ctx.title || "").trim();
    var authorsTxt = String(ctx.authorsText || "").trim();
    var instTxt = String(ctx.institution || ctx.affiliations || "").trim();
    var picoObj = (ctx.pico && typeof ctx.pico === "object") ? ctx.pico : null;
    var prefillCommon = {
      studyType: String(ctx.studyType || "").trim()
    };
    if (titleTxt) prefillCommon.studyTitle = titleTxt;
    if (authorsTxt) prefillCommon.authors = authorsTxt;
    if (instTxt) prefillCommon.institution = instTxt;
    if (picoObj) prefillCommon.pico = picoObj;
    if (ctx.prosperoId) prefillCommon.prosperoId = String(ctx.prosperoId);
    if (ctx.iecNumber) prefillCommon.iecNumber = String(ctx.iecNumber);

    var rawMsg = String(it.message || "Submission readiness check flagged item '" + code + "'.");
    var g = {
      code: code,
      plainEnglishWhat: "Check '" + code + "' flagged: " + rawMsg,
      plainEnglishWhy: "Editors and peer reviewers require every item in the readiness checklist to be verified and internally consistent before acceptance.",
      exactNextStep: "Review the message for '" + code + "', update the matching ResearchMD field, and re-run Readiness.",
      inAppHelp: "Open ResearchMD -> Readiness Drawer -> Tap 'Fix " + code + "' for step-by-step fields pre-filled from your project.",
      prefilledFields: prefillCommon,
      walkthroughVideo: null,
      walkthroughVideoNote: "In-app step-by-step fix card used (no external video needed)."
    };

    var codeMap = {
      demo_submission_blocked: {
        what: "You are trying to export a Practice / Demo Project instead of your own original research manuscript.",
        why: "Practice projects contain example data and unverified sample identities; submitting demo records to a journal risks immediate ethical rejection.",
        next: "Tap 'Make a copy for me' or start a new Real Project, fill in your own authors/institution/email, upload real ethics and consent PDFs, and bind your CSV dataset.",
        help: "Open ResearchMD -> Projects -> Start Real Project (or Copy Tutorial to My Project) -> Follow Steps 1 to 5.",
        tpl: "Demo-to-Real Guided Conversion Checklist",
        ex: "Replace [DEMO AUTHOR] with your real author block, upload signed IEC + Consent PDFs, and attach your own CSV dataset."
      },
      unverified_prospero: {
        what: "Your PROSPERO systematic review ID is missing or lacks a live registry verification log.",
        why: "PRISMA 2020 and medical journals check whether systematic review protocols were registered and independently verifiable.",
        next: "Enter your CRD420... ID and run Live PROSPERO Verification, or use 'I don't have one' below to register or mark protocol registration as not independently verified.",
        help: "Open ResearchMD -> Protocol & Registration -> Enter CRD420... or select Unverified Protocol Status.",
        recheck: "Confirm your 14-character PROSPERO ID (CRD420YYYYNNNNNN) in crd.york.ac.uk -> My Records.",
        where: "https://www.crd.york.ac.uk/PROSPERO -> My Records -> Header ID starting with CRD420...",
        video: VERIFIED_WALKTHROUGH_VIDEOS.prospero
      },
      unverified_prospero_id_in_manuscript: {
        what: "An unverified PROSPERO ID (" + String(it.prosperoId || "CRD...") + ") appears in your editor-facing manuscript, cover letter, or checklist while live verification returned unverified.",
        why: "Printing an unverified CRD number in submission documents misleads editors if crd.york.ac.uk does not display a public record.",
        next: "Keep the unverified ID in your internal ResearchMD log only, and export editor-facing files stating 'protocol registration not independently verified' until live verification succeeds.",
        help: "Open ResearchMD -> Protocol & Registration -> Toggle 'Omit unverified ID from editor-facing files'.",
        recheck: "Re-run live PROSPERO lookup or remove the unverified CRD ID from Abstract, Methods, Cover Letter, and Checklist.",
        where: "https://www.crd.york.ac.uk/PROSPERO -> My Records -> Public status must read 'Registered / Published'.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.prospero
      },
      unverified_prospero_metadata_asserted: {
        what: "Your PROSPERO verification file lists registeredTitle, registeredAuthors, or registeredDate while verified is false and no public record body was captured.",
        why: "Asserting registry metadata that does not appear in a captured registry response fabricates provenance.",
        next: "Set registeredTitle, registeredAuthors, and registeredDate to null with registeredMetadataSource='user-asserted' until the live API returns the published record.",
        help: "Open ResearchMD -> Protocol & Registration -> Clear unconfirmed registry metadata fields.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.prospero
      },
      prospero_upload_only_unverified: {
        what: "PROSPERO verification was marked verified=true solely from an uploaded file without checking the live crd.york.ac.uk record.",
        why: "Self-uploaded PDFs alone can be outdated or draft printouts; independent lookup on NIHR PROSPERO is required before claiming verified status.",
        next: "Run Live PROSPERO Lookup inside ResearchMD, or switch to honest unverified status and omit 'prospectively registered' claims.",
        help: "Open ResearchMD -> Protocol & Registration -> Click 'Verify Live on crd.york.ac.uk'.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.prospero
      },
      prospective_claim_unverified: {
        what: "Your manuscript claims the review was 'prospectively registered', but live PROSPERO verification is not confirmed.",
        why: "Claiming prospective registration without an independently verifiable registry record is a common peer-review integrity flag.",
        next: "Remove 'prospectively' from Abstract and Methods (or complete live NIHR PROSPERO verification first).",
        help: "Open ResearchMD -> Abstract & Methods -> Apply honest wording 'protocol registration not independently verified'.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.prospero
      },
      prospero_mismatch: {
        what: "The title or lead author recorded on PROSPERO differs from your submitted manuscript.",
        why: "Title or guarantor discrepancies raise protocol-switching concerns during editorial screening.",
        next: "Verify you entered the right CRD number for THIS review and align title/author details.",
        help: "Open ResearchMD -> Protocol & Registration -> Compare registered vs manuscript title.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.prospero
      },
      fixture_prospero_source: {
        what: "The PROSPERO log references a test/fixture source rather than the real NIHR crd.york.ac.uk registry.",
        why: "Test-fixture registry stubs cannot be exported in a real journal submission package.",
        next: "Run live crd.york.ac.uk API verification or upload your genuine NIHR PROSPERO confirmation.",
        help: "Open ResearchMD -> Protocol & Registration -> Run Live Verification.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.prospero
      },
      missing_orcid: {
        what: "Corresponding or co-author 16-digit ORCID iD is missing or invalid.",
        why: "Indexed journals require a valid ORCID iD to authenticate author identity.",
        next: "Enter your 16-digit ORCID (0000-000X-XXXX-XXXX) or create a free ORCID in 2 minutes.",
        help: "Open ResearchMD -> Authors & Affiliations -> ORCID iD field.",
        recheck: "Confirm your 16 digits with hyphens at https://orcid.org/my-orcid.",
        where: "https://orcid.org/my-orcid -> Top-left panel below your name.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.orcid
      },
      missing_ctri: {
        what: "Clinical Trials Registry - India (CTRI) registration number is missing or unverified.",
        why: "NMC, DNB, and Indian medical journals require prospective CTRI registration prior to first enrolment.",
        next: "Enter CTRI/YYYY/MM/NNNNNN or open the pre-filled CTRI Registration Wizard.",
        help: "Open ResearchMD -> Trial Registration -> Enter CTRI ID or download pre-filled CTRI sheet.",
        recheck: "Check ctri.nic.in -> Registered Trials for your allotted CTRI number.",
        where: "https://ctri.nic.in -> Applicant Dashboard -> Registration No.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.ctri
      },
      missing_ethics_approval: {
        what: "Institutional Ethics Committee (IEC/IRB) approval number or waiver is missing.",
        why: "Human research cannot be published without verified IEC clearance or a signed exemption/waiver letter.",
        next: "Enter your IEC approval reference + date and upload the signed multi-page IEC PDF (or formal waiver letter).",
        help: "Open ResearchMD -> Ethics & Consent -> Enter IEC Ref No. & upload signed PDF.",
        recheck: "Check the top-right header of your institutional ethics letter for the Ref No.",
        where: "Subject/Header line of your signed IEC Clearance Certificate.",
        tpl: "IEC Submission Cover Letter & Retrospective Waiver Request Template",
        ex: "Approved by the Institutional Ethics Committee of " + (instTxt || "your institution") + " (Ref: IEC/INST/YEAR/NUM, dated DD/MM/YYYY).",
        video: VERIFIED_WALKTHROUGH_VIDEOS.iec
      },
      iec_document_mismatch: {
        what: "Your uploaded IEC approval PDF lists a different protocol number or institution than the one you entered.",
        why: "Uploading an ethics letter from another project causes immediate ethics-desk rejection.",
        next: "Upload the correct signed IEC PDF matching '" + String(it.expected || ctx.iecNumber || "your entered IEC Ref") + "'.",
        help: "Open ResearchMD -> Ethics & Consent -> Replace IEC PDF with matching approval document.",
        recheck: "Compare the Ref No. printed inside the PDF against the ResearchMD Ethics field.",
        where: "First page of your signed IEC Approval Letter.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.iec
      },
      waiver_study_mismatch: {
        what: "Your uploaded IRB exemption/waiver letter describes a different disease or study scope.",
        why: "An unrelated exemption letter fails editorial ethics verification.",
        next: "Upload the IRB exemption notice written specifically for '" + (titleTxt || "this study") + "'.",
        help: "Open ResearchMD -> Ethics & Consent -> Upload matching IRB Waiver PDF.",
        tpl: "Secondary Analysis / Case Report IRB Exemption Notice Template",
        video: VERIFIED_WALKTHROUGH_VIDEOS.iec
      },
      missing_patient_consent: {
        what: "Written informed patient consent confirmation or signed Consent PDF is missing.",
        why: "COPE and ICMJE guidelines require documented informed consent before publishing clinical data.",
        next: "Check 'Written Consent Obtained' and upload the de-identified signed Consent PDF.",
        help: "Open ResearchMD -> Ethics & Consent -> Generate De-identified Consent Form & Upload Signed Scan.",
        recheck: "Ensure patient name, MRN, and Aadhaar/identifiers are redacted before uploading.",
        where: "Departmental clinical consent folder or ResearchMD Consent Form generator.",
        tpl: "De-Identified Patient Publication Consent Form (English + Local Language)",
        ex: "Written informed consent for anonymized clinical publication was obtained on DD/MM/YYYY.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.consent
      },
      consent_study_mismatch: {
        what: "The uploaded Consent PDF references a different condition, dates, or IEC number than this study.",
        why: "Using a consent form from an unrelated clinical episode violates publication ethics.",
        next: "Generate a fresh consent form pre-filled for '" + (titleTxt || "this study") + "', collect signature, and re-upload.",
        help: "Open ResearchMD -> Ethics & Consent -> Replace Consent PDF with study-matched scan.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.consent
      },
      dummy_attachment_blocked: {
        what: "A placeholder/stub filename was attached (" + String(it.message || "stub file") + ") instead of a real document.",
        why: "Dummy or empty filenames in declarations expose unfinished test files to editors.",
        next: "Remove the dummy file and upload a genuine multi-line signed PDF.",
        help: "Open ResearchMD -> Ethics & Consent -> Replace stub file with scanned PDF."
      },
      invalid_upload_document: {
        what: "The uploaded PDF (" + String(it.fileName || "file") + ") is blank, corrupted, or unrelated (e.g. a non-study document).",
        why: "Upload gates verify that every attached compliance PDF contains real readable pages relevant to ethics or consent.",
        next: "Export a clean, text-readable or clearly scanned PDF of your genuine IEC or Consent document and upload it again.",
        help: "Open ResearchMD -> Ethics & Consent -> Preview PDF pages after upload."
      },
      missing_dataset_traceability: {
        what: "Your manuscript is missing a bound CSV dataset or SHA-256 dataset hash.",
        why: "Real submissions must derive all reported numbers directly from an uploaded dataset rather than hand-typed figures.",
        next: "Upload your de-identified CSV dataset in Step 4 so ResearchMD computes and locks all statistics automatically.",
        help: "Open ResearchMD -> Data & Stats -> Upload CSV File -> Verify Green SHA-256 Lock.",
        tpl: "Tidy Medical Research CSV Schema Template (snake_case headers, numeric-only value cells)",
        ex: "id,arm,age,sex,event (Row 1 headers; no commas or unit text inside numeric columns)."
      },
      separation_or_implausible_stat: {
        what: "A regression model produced an extreme/separated estimate (" + String(it.field || "OR/AUROC") + "), indicating zero-cell separation or data leakage.",
        why: "Sending OR > 50, scientific-notation CIs, or AUROC >= 0.995 causes immediate statistical peer-review rejection.",
        next: "Check your CSV predictors for sparse zero-count cells or outcome leakage, remove/collapse collinear variables, or apply penalized regression.",
        help: "Open ResearchMD -> Data & Stats -> Inspect Predictor Cross-Tabulation & Separation Alert."
      },
      pdf_package_stat_mismatch: {
        what: "A headline number in the PDF (" + String(it.field || "statistic") + ") disagrees with the dataset-recomputed value (" + String(it.expected || "") + ").",
        why: "Even small discrepancies between manuscript text and statistical tables/supplements look like copy-paste errors or fabrication.",
        next: "Replace manual digits with ResearchMD's live bound statistic tokens and regenerate the PDF.",
        help: "Open ResearchMD -> Manuscript -> Click 'Sync Numbers from Bound Dataset'."
      },
      cohort_balance_contradiction: {
        what: "Manuscript text claims baseline covariates are balanced ('all SMD <= 0.10'), contradicting Table 1 (max SMD = " + String(it.maxBaselineSmd || "> 0.10") + ").",
        why: "Statistical reviewers check Table 1 standardized mean differences directly against narrative claims.",
        next: "Update the text to state the exact maximum baseline SMD accurately (e.g., naming imbalanced covariates and confirming multivariable adjustment).",
        help: "Open ResearchMD -> Results -> Auto-insert computed Table 1 SMD summary."
      },
      matched_requires_conditional: {
        what: "Manuscript declares a 1:1 matched case-control design but omits conditional logistic regression or McNemar discordant-pair results.",
        why: "Using unmatched tests on individually matched pairs biases odds ratios toward the null and violates STROBE.",
        next: "Report both McNemar discordant-pair OR and multivariable conditional logistic regression adjusted OR from your matched dataset.",
        help: "Open ResearchMD -> Data & Stats -> Select '1:1 Matched Conditional Model' & re-sync Results."
      },
      unmatched_crude_or_under_matched_design: {
        what: "Matched case-control text reports an unmatched crude OR without discordant-pair / McNemar derivation.",
        why: "Reviewers reject matched studies that compute crude ORs ignoring pair matching.",
        next: "Use ResearchMD's bound McNemar discordant-pair counts and conditional logistic aOR.",
        help: "Open ResearchMD -> Results -> Replace crude OR sentence with McNemar discordant-pair output."
      },
      bespoke_search_clause_detected: {
        what: "The PICO-only general search query for " + String(it.database || "PubMed") + " includes a bespoke title, publication-type, or author clause tailored to known trials.",
        why: "Hand-tuning a supposedly general strategy around known trials creates circular sensitivity and cannot generalize to a clinician's new topic.",
        next: "Restrict the general PICO arm strictly to PICO MeSH + tiab synonyms, measure sensitivity honestly (e.g., 2/5), and place historical citation-chasing in a separate supplementary arm.",
        help: "Open ResearchMD -> Search Strategy -> Separate 'PICO-Only General Arm' from 'Historical Supplementary Arm'."
      },
      sentinel_missed_by_general_search: {
        what: "General search strategy missed sentinel trial '" + String(it.identifier || "included study") + "' or used hand-written author-name strings.",
        why: "If your general search relies on author names or silently drops key known trials, sensitivity claims are unreliable.",
        next: "Remove author [au] strings, check which PICO synonym/publication-type filter excluded old records, broaden the search terms, and document supplementary citation chasing transparently.",
        help: "Open ResearchMD -> Search Sensitivity Diagnostics -> Inspect Missed Sentinels & Broaden Query."
      },
      truncated_search_export: {
        what: "Search export for " + String(it.database || "database") + " captured only " + String(it.retrievedCount || "a subset") + " of " + String(it.totalHits || "total") + " hits (< 95%).",
        why: "Top-N relevance-ranked downloads are non-reproducible and violate PRISMA 2020 complete-retrieval rules.",
        next: "Download 100% of matching hits via API pagination (or refine your query filter transparently) so coverageRatio >= 0.95.",
        help: "Open ResearchMD -> Search Execution -> Click 'Fetch All Pages (100% Retrieval)'."
      },
      search_date_mismatch: {
        what: "Stated search cutoff date (" + String(it.searchThroughDate || "") + ") contradicts live search execution date (" + String(it.executedAt || "") + ").",
        why: "PRISMA 2020 requires the exact date each database was searched to match the actual query execution log.",
        next: "Synchronize manuscript Methods/Abstract search-through date with the live execution date in sr-search-log.json.",
        help: "Open ResearchMD -> Search Log -> Click 'Sync Search Date to Manuscript'."
      },
      crossref_with_pmid: {
        what: "A Crossref export row contains a PubMed PMID (" + String(it.pmid || "") + "), whereas Crossref only provides DOIs.",
        why: "Mixed/invented identifiers across incompatible database schemas indicate fabricated search CSVs.",
        next: "Re-export raw Crossref results natively with DOIs only, or remove mixed rows.",
        help: "Open ResearchMD -> Search Import -> Re-import native Crossref export (DOI column)."
      },
      synthetic_identifier_detected: {
        what: "Export " + String(it.database || "") + " contains consecutive sequential PMIDs (" + String(it.sample || "") + "), a strong sign of synthetic IDs.",
        why: "Sequential PMIDs do not occur for topically related trials across real bibliographic exports.",
        next: "Replace the CSV with a genuine live API or PubMed/OpenAlex/ClinicalTrials.gov export.",
        help: "Open ResearchMD -> Search Import -> Fetch Live Verified Records."
      },
      unverified_export_record: {
        what: "Exported record '" + String(it.identifier || "") + "' in " + String(it.database || "database") + " failed live identifier verification.",
        why: "Every record cited in PRISMA counts must resolve cleanly to a real PMID, DOI, or NCT ID.",
        next: "Run Live Identifier Verification so every exported record has a verified title/journal lookup.",
        help: "Open ResearchMD -> Identifiers -> Click 'Verify All Exported Records Live'."
      },
      peer_review_artefact_in_export: {
        what: "Search export for " + String(it.database || "") + " contains a news brief or peer-review recommendation artefact ('" + String(it.title || "") + "').",
        why: "Filtering out news notices and peer-review decision letters before PRISMA screening keeps trial counts valid.",
        next: "Apply document-type filter (Journal Article / Clinical Study) and re-export without news/peer-review artefacts.",
        help: "Open ResearchMD -> Search Filter -> Exclude news/commentary/peer-review artefacts."
      },
      non_contiguous_export_ids: {
        what: "Record IDs in " + String(it.database || "") + " skip sequence numbers (expected #" + String(it.expectedSeq || "") + ", found #" + String(it.actualSeq || "") + ").",
        why: "Gaps in export numbering suggest manual row deletion after export rather than reproducible API capture.",
        next: "Re-export contiguously from the live search endpoint and perform exclusions solely inside the screening log.",
        help: "Open ResearchMD -> Search Export -> Re-capture Contiguous Export."
      },
      implausible_search_yield: {
        what: "Search export for " + String(it.database || "") + " returned only " + String(it.recordCount || "") + " hits for an unrestricted MeSH query.",
        why: "Unusually tiny yields on broad MeSH searches indicate broken syntax or cherry-picked records.",
        next: "Test the query string live on PubMed and inspect total hit counts before saving the export.",
        help: "Open ResearchMD -> Search Builder -> Test Query Live."
      },
      prisma_not_derived: {
        what: "PRISMA flow counts do not match mathematical derivation from the raw search exports and screening decisions CSV.",
        why: "Hand-edited PRISMA numbers that fail arithmetic checks trigger immediate methods critique.",
        next: "Recompute PRISMA totals automatically from your attached raw exports and screening decisions CSV.",
        help: "Open ResearchMD -> PRISMA Flow -> Click 'Derive Counts from Screening Log'."
      },
      identifier_mismatch: {
        what: "Included study identifier '" + String(it.study || "") + "' (PMID " + String(it.pmid || "") + ") conflicts between dataset/Table 1 and References, or is uncited.",
        why: "Wrong PMIDs or uncited included trials in a systematic review risk misconduct inquiries.",
        next: "Cite every included study in text and synchronize exact PMIDs across dataset, Table 1, and References.",
        help: "Open ResearchMD -> References -> Click 'Sync Table 1 & Reference PMIDs'."
      },
      unverified_identifier: {
        what: "One or more included study PMIDs lack a matching dataset-hash-bound live lookup verification log.",
        why: "Verifying every included study PMID against PubMed prevents AI-hallucinated citations.",
        next: "Run Live PubMed Citation Check to generate a fresh sr-identifier-verification.json bound to your current dataset hash.",
        help: "Open ResearchMD -> References -> Click 'Verify Included PMIDs via PubMed'."
      },
      manuscript_depth_insufficient: {
        what: "Manuscript word count is below minimum publication depth for this study type.",
        why: "Very thin skeletons are desk-rejected by editors for insufficient Methods and Discussion rigor.",
        next: "Expand Methods, Results, and Discussion paragraphs using ResearchMD's structured section prompts without inventing uncollected variables.",
        help: "Open ResearchMD -> Manuscript Sections -> Expand Flagged Thin Sections."
      },
      thesis_rol_depth_insufficient: {
        what: "Thesis Review of Literature is below university depth requirements (flagged: " + rawMsg + ").",
        why: "Postgraduate medical boards (RGUHS/NBE/WBUHS/MUHS) return dissertations whose Review of Literature is a brief stub.",
        next: "Use ResearchMD's themed Review of Literature scaffold to expand across >= 1,500 words and cite >= 30 verified PMIDs.",
        help: "Open ResearchMD -> Thesis RoL Scaffold -> Add Landmark Trials & Indian Studies."
      },
      thesis_total_depth_insufficient: {
        what: "Overall dissertation word count is below university submission standards.",
        why: "Postgraduate thesis examiners expect complete chapters across Introduction, RoL, Methods, Results, Discussion, and Conclusion.",
        next: "Flesh out each dissertation chapter using your bound Master Chart and clinical proforma.",
        help: "Open ResearchMD -> Thesis Chapters -> Review Word-Count Targets."
      },
      thesis_ref_count_insufficient: {
        what: "Thesis reference count is below minimum institutional expectation.",
        why: "Postgraduate dissertations generally require >= 30 verified Vancouver citations across classical and recent literature.",
        next: "Search PubMed inside ResearchMD and insert verified citations into Review of Literature and Discussion.",
        help: "Open ResearchMD -> References -> Add Verified PubMed Citations."
      },
      qa_language_in_manuscript: {
        what: "Editor-facing " + String(it.docType || "document") + " contains internal QA or technical text ('" + String(it.sample || "") + "').",
        why: "Phrases like '.csv', 'bound dataset', 'glm(...)', or SHA-256 hashes inside a journal cover letter or manuscript look embarrassing and machine-generated.",
        next: "Move technical hashes and scripts to the Reproducibility Supplement and keep clean prose in editor-facing files.",
        help: "Open ResearchMD -> Readiness -> Click 'Clean Internal QA Terms'."
      },
      branding_leak_detected: {
        what: "Clean Submission PDF still contains app branding/watermark text ('ResearchMD' / 'StewardMD' / 'DEMO').",
        why: "Journal manuscripts must be completely unbranded to avoid instant automated desk rejection.",
        next: "Export from Clean Submission Package mode (never Demo Draft mode) and verify brandingScanPass is true.",
        help: "Open ResearchMD -> Export -> Select 'Clean Unbranded Submission Package'."
      },
      checklist_page_mismatch: {
        what: "Reporting checklist item '" + String(it.item || "") + "' cites PDF page " + String(it.citedPage || "") + ", which does not match where '" + String(it.expectedAnchor || it.section || "content") + "' appears.",
        why: "Wrong page numbers on PRISMA/STROBE/CARE checklists frustrate journal editorial staff.",
        next: "Click 'Auto-Derive Checklist Page Numbers' from your final rendered PDF before downloading the checklist.",
        help: "Open ResearchMD -> Checklist -> Click 'Re-index Page Numbers from Final PDF'.",
        tpl: "PDF-Indexed Reporting Checklist Page Reference Map",
        ex: "Re-index checklist items against actual final PDF text coordinates so every cited page p.N matches the rendered PDF."
      },
      missing_package_file: {
        what: "Submission bundle is missing declared file '" + String(it.fileName || "package file") + "'.",
        why: "Declarations claim that the manuscript, cover letter, checklist, dataset CSV, and analysis script are packaged together.",
        next: "Re-run Package Export so all declared artefacts are written cleanly to your submission folder.",
        help: "Open ResearchMD -> Package Export -> Generate Complete Zip Bundle.",
        tpl: "Complete Journal Submission Package File Manifest",
        ex: "Include manuscript PDF, cover-letter PDF, checklist PDF, bound dataset CSV, and analysis.R script together."
      },
      placeholder_author: {
        what: "Author field still contains a placeholder name such as 'Student Researcher' or 'Demo Author'.",
        why: "Submitting with default placeholder authorship causes immediate administrative rejection.",
        next: "Enter all real author full names, credentials, and affiliations in Step 1.",
        help: "Open ResearchMD -> Authors -> Replace Placeholder Names."
      },
      missing_real_authors: {
        what: "Lead/co-author names are empty.",
        why: "Every manuscript and cover letter requires at least one named responsible author.",
        next: "Type author full names (e.g. 'Dr. First Last, MD') in Step 1.",
        help: "Open ResearchMD -> Authors -> Enter Author Names."
      },
      missing_corresponding_email: {
        what: "Corresponding author institutional email address is missing or invalid.",
        why: "Journals communicate editorial decisions exclusively via the corresponding author's verified email.",
        next: "Enter a valid institutional email address (name@institution.edu / .ac.in) in Step 1.",
        help: "Open ResearchMD -> Authors -> Corresponding Email."
      },
      case_onset_day_contradiction: {
        what: "Case timeline states contradictory symptom-onset days between presentation history and therapy start day.",
        why: "Case-report reviewers audit Day 0 -> onset -> peak -> recovery arithmetic tightly (CARE criteria).",
        next: "Align presentation Day, symptom duration, and onset Day so presentation - duration equals onset Day.",
        help: "Open ResearchMD -> Case Timeline -> Verify Day Arithmetic."
      },
      impossible_followup_timeline: {
        what: "Stated enrolment dates cannot accommodate the claimed follow-up duration without an extended follow-up end date.",
        why: "STROBE reviewers immediately catch follow-up windows that exceed enrolment close minus start.",
        next: "Specify the extended end-of-follow-up date (e.g., 'followed through Month YYYY') clearly in Methods.",
        help: "Open ResearchMD -> Methods Timeline -> Add Extended Follow-Up Close Date."
      },
      definition_conflict_stdr: {
        what: "Manuscript cites conflicting percentages for sight-threatening diabetic retinopathy.",
        why: "Inconsistent prevalence numbers across Abstract, Results, and Discussion undermine data credibility.",
        next: "Use the single prevalence computed directly from your ETDRS grading column across all sections.",
        help: "Open ResearchMD -> Definitions & Stats -> Lock STDR Prevalence Token."
      },
      missing_plagiarism_report: {
        what: "Similarity tool name (e.g., DrillBit or Turnitin) or verified similarity percentage is missing.",
        why: "Indian medical universities require an attested plagiarism check report certificate with exact percentage.",
        next: "Select the exact tool used by your library (DrillBit or Turnitin) and enter your certificate percentage.",
        help: "Open ResearchMD -> Plagiarism Certificate -> Select Tool & Enter %."
      },
      invented_demo_identity: {
        what: "Thesis frontmatter still contains a sample candidate/registration ID without demo labelling or real user entry.",
        why: "Submitting another candidate's or sample registration ID violates university examination rules.",
        next: "Enter your own candidate name, university registration number, guide, co-guide, HOD, and Dean.",
        help: "Open ResearchMD -> Thesis Cover Setup -> Replace Sample Candidate Fields."
      },
      missing_coi_statement: {
        what: "Conflicts of Interest / Funding declaration is missing from Declarations.",
        why: "ICMJE journals require an explicit Conflicts of Interest disclosure on every submission.",
        next: "Declare any financial/non-financial competing interests or confirm 'The authors declare no competing interests.'",
        help: "Open ResearchMD -> Declarations -> Conflicts of Interest Statement.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.declarations
      },
      unresolved_template_variable: {
        what: "Unresolved code/template expression ('" + String(it.sample || "${...}") + "') appeared in editor-facing " + String(it.docType || "manuscript") + (it.page ? " (page " + it.page + ", line " + it.line + ")" : " (line " + String(it.line || "?") + ")") + ".",
        why: "Submitting raw template strings like ${...}, {{stat:...}}, undefined, or NaN causes immediate editorial embarrassment and rejection.",
        next: "Fix template string interpolation on " + (it.page ? "page " + it.page + " " : "") + "line " + String(it.line || "?") + " so real bound values render cleanly before export.",
        help: "Open ResearchMD -> Readiness -> Tap 'Inspect Unresolved Template Expression' to jump to the flagged line."
      },
      synthetic_screening_provenance: {
        what: "Screening provenance contains machine-regular intervals or unlabelled fixture screening presented as independent duplicate human screening.",
        why: "Equally spaced timestamps or unlabelled fixture screening misrepresented as independent dual human screening constitute fabricated provenance.",
        next: "Record genuine real-time screening timestamps from separate reviewers, OR use ResearchMD's disclosed single-reviewer + automated triage workflow with zero backfilled timestamps.",
        help: "Open ResearchMD -> Screening Provenance -> Switch to Real Event Logging or Disclosed Single-Reviewer Triage."
      },
      prisma_arm_double_count: {
        what: "PRISMA recordsIdentified double-counts multiple overlapping query arms from the same bibliographic database.",
        why: "PRISMA 2020 counts unique records retrieved per database, not raw sums across overlapping sibling query strategies on the same database.",
        next: "Use ResearchMD's canonical per-database unique union count for PRISMA identification and report sibling query arms as supplementary overlap strategies.",
        help: "Open ResearchMD -> PRISMA Flow -> Apply Canonical Per-Database Union Counts."
      },
      unverified_sentinel_lock: {
        what: "Sentinel metadata is missing a recomputable newline_sorted_unique_ids_utf8 SHA-256 hash or asserts a same-run/post-query lock.",
        why: "Claiming sentinels were locked pre-query requires an earlier distinct wizard event and verifiable SHA-256 payload; otherwise describe them as sentinels from prior SRs.",
        next: "Compute sentinelListSha256 from canonical sorted newline-delimited IDs in sr-sentinel-lock.json and use honest 'sentinels from prior systematic reviews' wording unless locked earlier.",
        help: "Open ResearchMD -> Sentinel Validation -> Verify Sentinel SHA-256 Digest & Wording."
      },
      prisma_title_collision_drop: {
        what: "Distinct exported PMID(s) (" + (Array.isArray(it.droppedPmids) ? it.droppedPmids.join(", ") : "see log") + ") were silently dropped during deduplication (title-collision bug).",
        why: "Different studies with identical short titles (such as 'BCG vaccination') share titles but have distinct PMIDs; dropping them breaks PRISMA flow accounting.",
        next: "Re-run ID-aware non-conflicting deduplication so distinct PMIDs/DOIs never merge on title alone, and review sr-dedup-reconciliation.json.",
        help: "Open ResearchMD -> PRISMA Deduplication -> Recompute Non-Conflicting Database Union."
      },
      fixture_screening_in_green: {
        what: "Automated/fixture screening triage cannot be exported as a GREEN journal submission.",
        why: "Presenting pre-filtered fixture triage decisions as completed clinician work risks accidental publication misconduct.",
        next: "Open the Step 3 Screening Wizard and individually confirm or override all 21 flagged decisions (19 full-text candidates and 2 borderline TA discrepancies) with live progress; straightforward automated TA exclusions remain automated-only by design under PRISMA 2020 Item 8, with adjudicator attribution scoped strictly to the 5 disagreement rows.",
        help: "Open ResearchMD -> Step 3 Screening Wizard -> 21-Record Confirm/Override Queue (automated-only + 2 clinician-resolved TA exclusions).",
        tpl: "PRISMA 2020 Item 8 Single-Reviewer + Automated-Only TA Filter Disclosure Template",
        ex: "Automated pre-filtering assigned straightforward TA exclusions by design under PRISMA 2020 Item 8; the clinician resolved 2 borderline TA exclusions and evaluated all 19 full-text candidates (21 total clinician decisions; 5 disagreements adjudicated)."
      },
      batch_timestamp_events: {
        what: "Screening wizard events share identical or sub-second batch timestamps rather than plausible human review times.",
        why: "Batch-generated events stamped at the same millisecond do not represent real record-by-record human screening of the 21 flagged decisions.",
        next: "Review and adjudicate the 21 flagged decisions (19 full-text candidates and 2 borderline TA discrepancies) one by one inside the Step 3 Screening Wizard (straightforward TA exclusions remain automated-only by design; adjudicator_id applies strictly to the 5 disagreements).",
        help: "Open ResearchMD -> Step 3 Screening Wizard -> Resume 21-Record Individual Confirmation Queue.",
        tpl: "PRISMA 2020 Item 8 Single-Reviewer + Automated-Only TA Filter Disclosure Template",
        ex: "While straightforward TA exclusions were automated-only by design, each of the 21 flagged decisions received an individual session timestamp with adjudicator attribution scoped to the 5 disagreements."
      },
      relabel_fixture_as_real: {
        what: "Screening provenance claims real clinician screening without verifiable authenticated human wizard events.",
        why: "Relabelling automated or same-run fixture decisions as verified human screening creates fabricated audit trails.",
        next: "Run an authenticated Step 3 Screening Wizard session to record individual human timestamps for all 21 flagged decisions (19 full-text + 2 TA discrepancies; straightforward TA exclusions remain automated-only by design), or keep the package in RED preview mode.",
        help: "Open ResearchMD -> Step 3 Screening Wizard -> Start Authenticated 21-Record Screening Session.",
        tpl: "PRISMA 2020 Item 8 Single-Reviewer + Automated-Only TA Filter Disclosure Template",
        ex: "Automated pre-filtering completed straightforward TA exclusions by design while 21 clinician decisions (19 full-text + 2 TA; 5 disagreements adjudicated) carry verified session timestamps."
      },
      missing_red_preview_banner: {
        what: "A RED / submission-blocked preview file (" + String(it.docType || "manuscript") + ") is missing its visible first-page 'PREVIEW - SUBMISSION BLOCKED' warning banner.",
        why: "Without an unmistakable page-1 warning banner on the PDF and checklist themselves, an unsuspecting clinician could upload a blocked preview directly to a journal portal.",
        next: "Re-export the RED preview via ResearchMD Package Export so the page-1 'PREVIEW - SUBMISSION BLOCKED' banner is stamped automatically onto the manuscript, cover letter, declarations, and checklist until all RED blockers clear.",
        help: "Open ResearchMD -> Readiness Gates -> Preview Banner Enforcer."
      },
      red_banner_in_green_export: {
        what: "A GREEN submission-ready file (" + String(it.docType || "manuscript") + ") still contains a 'PREVIEW - SUBMISSION BLOCKED' banner.",
        why: "Journal submissions that passed every readiness gate must never carry leftover preview/blocked warning banners.",
        next: "Re-run Clean Submission Package Export after resolving all RED gates so the preview banner is removed automatically.",
        help: "Open ResearchMD -> Export -> Export Clean Unbranded Submission Package."
      },
      screening_scope_mismatch: {
        what: "Manuscript text, provenance policy (taExclusionPolicy), and guided recovery disagree on whether title/abstract exclusions are automated-only by design or pending human confirmation.",
        why: "Contradicting screening scope between methods/abstract and wizard guidance confuses authors and desk-rejects PRISMA 2020 Item 8 reporting.",
        next: "Synchronize manuscript text, sr-screening-provenance.json, and wizard guidance to state explicitly the derived count of automated-only TA exclusions + 2 clinician-resolved TA exclusions alongside 19 full-text decisions (21 clinician decisions total).",
        help: "Open ResearchMD -> Step 3 Screening Scope -> Reconcile Automated TA Policy & 21-Record Clinician Queue.",
        tpl: "PRISMA 2020 Item 8 Automated-Only TA Filter (Auto + 2 Clinician TA) Disclosure",
        ex: "Automated pre-filtering completed straightforward TA exclusions by design; 2 borderline TA exclusions and 19 full-text candidates were confirmed individually by the clinician."
      },
      screening_csv_event_binding_mismatch: {
        what: "Exported screening decisions CSV rows do not bind authenticated clinician wizard event timestamps, reviewer ID, scoped adjudicator IDs (5 disagreement rows only), or single-reviewer wording.",
        why: "Stamping adjudicator_id on non-disagreement rows, using 'Unanimous'/'Consensus' wording without a second human co-screener, or leaving event timestamps blank contradicts the manuscript.",
        next: "Re-export the screening log from Step 3 Screening Wizard so the 21 confirmed rows bind individual event timestamps, adjudicator_id appears only on the 5 disagreement rows, resolution notes reflect single-reviewer confirmation (not Consensus/Unanimous), and automated-only TA rows carry automated pre-filter attribution with blank human timestamps.",
        help: "Open ResearchMD -> Step 3 Screening Wizard -> Re-export Event-Bound Screening CSV Log.",
        tpl: "PRISMA 2020 Event-Bound Screening Decision Log Template",
        ex: "21 clinician rows bind individual timestamps (adjudicator_id on the 5 disagreement rows only); automated-only TA rows carry blank human timestamps and empty adjudicator_id."
      },
      green_cross_artefact_mismatch: {
        what: "A GREEN submission package retains stale fixture/RED/Pending copy, misstates derived automated vs clinician TA attribution counts, or carries outdated checklist page numbers (" + (Array.isArray(it.problems) ? it.problems.join("; ") : String(it.message || "artefact mismatch")) + ").",
        why: "Cross-artefact contradictions between the rendered PDF, provenance attribution counts, and checklist page anchors cause editorial rejection.",
        next: "Re-render the GREEN submission package from post-screening state so every manuscript, checklist, and provenance string derives exact automated-only + clinician TA counts and actual rendered PDF page numbers.",
        help: "Open ResearchMD -> Readiness Gates -> Re-derive GREEN Submission Package & Counts."
      },
      self_adjudication_detected: {
        what: "One or more disagreement rows (" + (Array.isArray(it.selfAdjudicatedIds) && it.selfAdjudicatedIds.length ? it.selfAdjudicatedIds.join(", ") : "see screening CSV") + ") were adjudicated by Reviewer 1 or Reviewer 2 instead of a distinct third adjudicator.",
        why: "In dual independent screening, letting either primary screener resolve their own disagreement violates PRISMA 2020 independent adjudication standards.",
        next: "Assign a distinct third clinician adjudicator (different name and email from Reviewer 1 and Reviewer 2) to adjudicate the disagreement rows in Step 3 Screening Wizard.",
        help: "Open ResearchMD -> Step 3 Screening Wizard -> Assign Distinct Third Adjudicator for Disagreements.",
        tpl: "Independent Dual Screening + Third-Party Adjudication Log",
        ex: "Assign Prof. Karthik Narayanan (distinct third adjudicator) on the 5 disagreement rows while keeping Reviewer 1 and Reviewer 2 independent."
      },
      unbound_signer_identity: {
        what: "One or more co-author declaration signatures (" + (Array.isArray(it.unboundSigners) && it.unboundSigners.length ? it.unboundSigners.join(", ") : "listed co-author") + ") lack a bound institutional email/account identity.",
        why: "Anonymous co-author name strings without a verified email identity cannot establish who individually signed each journal declaration.",
        next: "Enter each co-author's institutional email in Guided Intake or alongside the signer selector and re-sign that declaration individually.",
        help: "Open ResearchMD -> Declarations -> Bind Institutional Email for Every Signing Co-Author.",
        tpl: "Bound Co-Author Signer Format: Full Name <email@institution.edu>",
        ex: "Prof. Rajeshwari Gowda <rajeshwari.gowda@jssmed.edu.in>"
      },
      blocked_declarations_all_verified_contradiction: {
        what: "The blocked package declarations text still says 'All guided intake, ethics, consent, signing, guidelines, and dataset gates verified' while Readiness is RED / submission-blocked.",
        why: "Telling a clinician or editor inside declarations that every gate is verified while submission is actually blocked creates contradictory readiness claims.",
        next: "Derive declarations.Submission Status strictly from the live gate evaluation so blocked exports name the exact remaining blocker instead of claiming all gates are verified.",
        help: "Open ResearchMD -> Package Export -> Sync Declarations Status with Readiness Light."
      },
      duplicate_checklist_limits_contradiction: {
        what: "The checklistSummary contains conflicting 'Journal Limits Check: UNVERIFIED' and 'Journal Limits Check: VERIFIED_BY_USER_UPLOAD' lines in the same document.",
        why: "Keeping a stale UNVERIFIED limits line alongside a verified manual/uploaded guideline line confuses authors and editorial checks.",
        next: "Recompute checklistSummary cleanly from guidelineUploadMeta so only the single current Journal Limits Check status line is emitted.",
        help: "Open ResearchMD -> Journal Limits -> Rebuild Single-Source Checklist Summary."
      },
      automation_only_ta_exclusion_blocks_green: {
        what: "Systematic review screening contains " + (it.automationOnlyTaCount || "automated-only") + " title/abstract exclusions decided without independent dual human reviewer timestamps (dual-human covered " + (it.dualHumanCount != null ? it.dualHumanCount : 0) + " / " + (it.totalScreened != null ? it.totalScreened : 370) + " records).",
        why: "PRISMA 2020 Item 8 disclosure does not make automated-only exclusion equivalent to independent dual human screening; claiming genuine GREEN without full human screening risks desk rejection.",
        next: "Either complete independent dual human screening across all records in Step 3 Screening Wizard (with a distinct third adjudicator for disagreements) in an authenticated session, or keep SR export capped RED with this explicit product-limit disclosure.",
        help: "Open ResearchMD -> Step 3 Screening Wizard -> Full Dual-Human Screening Mode (All Screened Records).",
        tpl: "SR Screening Product-Limit Disclosure (PRISMA 2020 Item 8 Automation Cap)",
        ex: "Automated pre-filtering excluded straightforward records with PRISMA Item 8 disclosure; because those records did not undergo dual independent human review in an authenticated session, SR export stays capped at RED."
      },
      automated_load_test_cannot_lift_sr_red_cap: {
        what: "An automated UI load test or QA-simulated screening run exercised dual-human buttons without real authenticated clinician reviewers.",
        why: "Load tests prove mobile 390px performance and state persistence, not real dual human review; using simulated counts to lift the SR RED cap would ship unreviewed exclusions.",
        next: "Keep SR export capped RED (liftsSrRedCap=false) on automated load tests and record independent dual human screening only inside authenticated real clinician sessions.",
        help: "Open ResearchMD -> Pilot Session Onboarding -> Sign in as two authenticated reviewers + third adjudicator.",
        tpl: "Automated UX Load Test Cap Notice",
        ex: "Simulated 370/370 UX load test verified; genuine dual human count remains 0 and SR export stays RED."
      },
      exported_folder_incomplete: {
        what: "Exported submission package is missing declared or ethics-claimed files (" + (Array.isArray(it.missingOrMismatched) ? it.missingOrMismatched.join("; ") : String(it.message || "missing file")) + ").",
        why: "A cover letter or intake provenance claiming an uploaded IRB waiver, IEC certificate, or consent PDF without including that hash-verified file in the submission folder leaves the journal with unsubstantiated claims.",
        next: "Attach your institutional IRB waiver / IEC approval PDF now, or click 'Create Guided IRB Exemption / Waiver Letter' using ResearchMD's pre-filled template, then re-export so it is packaged and listed in submissionFiles with matching SHA-256.",
        help: "Open ResearchMD -> Ethics & Package -> Attach or Guided-Create Waiver/IEC PDF.",
        tpl: "Pre-Filled Institutional Ethics / IRB Exemption Request & Waiver Attestation",
        ex: "Secondary synthesis of aggregate published trial summary data for '" + String(titleTxt || "Systematic Review") + "' qualifies for IRB exemption / waiver; attach signed institutional waiver PDF before final upload."
      },
      generic_guidance_text: {
        what: "A readiness guidance card reused placeholder or generic copy instead of specific instructions for this exact failure (" + String(it.targetCode || code) + ").",
        why: "Non-researcher clinicians need exact instructions telling them which field to fix and where to find the real document, never vague boilerplate.",
        next: "Replace placeholder/generic text in buildGuidedRecovery with exact field-level instructions pre-filled from '" + String(titleTxt || "the active workspace") + "'.",
        help: "Open ResearchMD -> Readiness Drawer -> Inspect Code-Specific Fix Card.",
        tpl: "Code-Specific Guided Recovery Schema",
        ex: "Explain what field failed, why journals check it, the exact next tap, and real pre-filled workspace values."
      },
      placeholder_prefill_in_guidance: {
        what: "Guided recovery pre-filled fields still contain generic placeholder text (e.g. 'Your Medical Institution' or placeholder PICO strings).",
        why: "Unreplaced placeholder pre-fills confuse clinicians and leak template stubs when registering protocols or ethics requests.",
        next: "Bind the real study title, author names, institution, and PICO summary from '" + String(titleTxt || "this study") + "' into prefilledFields.",
        help: "Open ResearchMD -> Intake -> Verify Real Project Prefills.",
        tpl: "Real-Workspace Prefill Binding",
        ex: "Populate prefilledFields.studyTitle and prefilledFields.institution directly from saved user intake."
      },
      guidance_video_topic_mismatch: {
        what: "A guided fix card attached a walkthrough video whose topic (" + String(it.videoTitle || "unrelated tutorial") + ") does not match gate '" + String(it.targetCode || code) + "'.",
        why: "Showing an SPSS or COI video on an author-email or baseline-balance error misleads a clinician trying to fix the problem.",
        next: "Match walkthroughVideo strictly to the exact gate topic (or set walkthroughVideo to null and rely on the in-app step-by-step fix card).",
        help: "Open ResearchMD -> Help Media Validator -> Omit Mismatched Video / Use In-App Card.",
        tpl: "Verified Exact-Topic Video Mapping Rule",
        ex: "Only attach PROSPERO/ORCID/CTRI/IEC/Consent/COI videos to matching codes; use in-app cards everywhere else."
      },
      branding_in_submission_pdf: {
        what: "Clean Submission PDF still contains app footer/watermark text ('Created using ResearchMD | Powered by StewardMD').",
        why: "Submission manuscripts must be completely unbranded to avoid immediate editorial desk-rejection.",
        next: "Switch from Draft Preview to Clean Unbranded Submission Package export and verify brandingScanPass is true.",
        help: "Open ResearchMD -> Export -> Select Clean Unbranded Submission Package.",
        tpl: "Unbranded Submission Export Checklist",
        ex: "Ensure header/footer branding and draft watermarks are stripped only in verified GREEN submission exports."
      },
      wordcount_header_in_submission_pdf: {
        what: "Submission PDF contains an internal 'Word count: Main text...' tracking header.",
        why: "Internal drafting metadata headers clutter journal manuscripts and signal unfinalized export templates.",
        next: "Re-export in Clean Submission Mode so internal word-count headers move strictly into the package metadata JSON.",
        help: "Open ResearchMD -> Export -> Regenerate Clean Submission PDF.",
        tpl: "Submission Header Strip Rule",
        ex: "Report word counts cleanly in the Cover Letter / Title Page rather than internal app status bars."
      },
      placeholder_author_in_submission_pdf: {
        what: "Submission PDF prints a default placeholder author ('Student Researcher' or 'Clinical Mentor').",
        why: "Submitting with sample placeholder names causes immediate administrative rejection.",
        next: "Enter all real author full names, credentials, institutional affiliations, and corresponding email in Intake Step 1.",
        help: "Open ResearchMD -> Intake Step 1 -> Authors & Affiliations.",
        tpl: "ICMJE Author Block Template",
        ex: "Dr. First Last, MD, Department of Medicine, Teaching Hospital (first.last@hospital.edu)."
      },
      unsigned_declarations: {
        what: "One or more mandatory submission declarations are missing or lack explicit clinician sign-off (" + String(it.message || "Funding, COI, CRediT, Data, AI-Use") + ").",
        why: "ICMJE and medical universities require explicit user confirmation and timestamped sign-off for Funding, Conflicts of Interest, CRediT roles, Data Availability, and AI Assistance before submission.",
        next: "Review the 5 pre-filled declarations in ResearchMD -> Declarations, tick 'I confirm this declaration', and click Save & Sign.",
        help: "Open ResearchMD -> Guided Completion -> Signed Declarations (Funding, COI, CRediT, Data, AI-Use).",
        tpl: "ICMJE 5-Part Signed Submission Declarations Template",
        ex: "All 5 declarations (funding, coi, credit, dataAvailability, aiUse) carry non-empty wording, confirmedByUser=true, and an ISO timestamp.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.declarations
      },
      journal_limit_exceeded: (function () {
        if (String(it.limitField || "") === "tablesAndFiguresCount" || String(it.limitField || "") === "tablesAndFigures") {
          return {
            what: "Main manuscript tables and figures count (" + String(it.actual || "") + ") exceeds the " + String(it.journalName || "target journal") + " limit (" + String(it.limit || "") + ").",
            why: "Journals automatically desk-reject or return manuscripts whose main-text tables + figures exceed their display-item cap.",
            next: "Merge secondary tables (for example subgroup or sensitivity tables) or move extra tables/figures into an Online Supplementary Appendix until main-text display items <= " + String(it.limit || "") + ".",
            help: "Open ResearchMD -> Manuscript -> Display Items -> Move Extra Table/Figure to Supplement.",
            tpl: "Display-Item Budget Plan (Main Text <= Cap, Extras -> Supplement)",
            ex: "Keep Table 1 (Baseline), Table 2 (Primary Model), and Figure 1 (Main Plot) in main text; move Sensitivity Table 3 and Figure 2 to Supplementary Material."
          };
        }
        return {
          what: "Manuscript length or reference count exceeds the loaded target journal limits (" + String(it.journalName || "target journal") + ": " + String(it.actual || "") + " vs max " + String(it.limit || "") + ").",
          why: "Journals automatically screen word-count, abstract-length, and reference caps at submission intake.",
          next: "Trim tight repetition in Introduction/Discussion or switch to an Article Type/Journal profile with matching limits.",
          help: "Open ResearchMD -> Target Journal Profile -> Check Word & Reference Caps.",
          tpl: "Journal Article-Type Limit Compliance Checklist",
          ex: "Target max main words, abstract limit, and reference cap loaded at Step 1 remain GREEN prior to export."
        };
      })(),
      dataset_validation_failed: {
        what: "Dataset validation caught structural or biological errors (" + String(it.message || "duplicate IDs, impossible values, date inversions, or missing required columns") + ").",
        why: "Running statistics on duplicate rows, inverted dates, events > N, or impossible lab values produces invalid results and desk-rejection.",
        next: "Open your Excel/CSV sheet, fix the flagged row(s)/column(s), and re-upload your corrected CSV to recompute statistics.",
        help: "Open ResearchMD -> Data & Stats -> Fix Flagged Dataset Rows & Re-run Pipeline.",
        tpl: "Tidy Clinical Dataset Pre-Flight Validation Rules",
        ex: "Unique IDs, chronological dates, 0 <= events <= n, age 0-120, HbA1c 3-25%, no 100% empty columns."
      },
      ethics_extraction_mismatch: {
        what: "IEC approval reference entered manually (" + String(it.expected || "") + ") differs from the number extracted from your uploaded ethics PDF (" + String(it.extracted || "") + ").",
        why: "Discrepancies between intake text and the attached PDF certificate raise administrative/ethics queries.",
        next: "Confirm the exact Ref No. printed on your signed IEC PDF or replace the uploaded PDF with the matching certificate.",
        help: "Open ResearchMD -> Ethics & Consent -> Confirm Extracted IEC Details.",
        tpl: "Extracted Ethics Metadata Confirmation Prompt",
        ex: "Match IEC Ref No. extracted from uploaded PDF verbatim before locking submission readiness.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.iec
      },
      missing_affiliations: {
        what: "Author institutional affiliation is missing.",
        why: "Journals and cover letters require full department and institution details for every listed author.",
        next: "Enter your department, institution, and city in Intake Step 1 -> Institution / Affiliation.",
        help: "Open ResearchMD -> Intake Step 1 -> Enter Institutional Affiliation.",
        tpl: "Institutional Affiliation Format",
        ex: "Department of General Medicine, Government Medical College & Hospital."
      },
      phase1_plain_english_placeholder_leak: {
        what: "Phase 1 plain-English summary contains an unbound placeholder ('" + String(it.sample || "?") + "' or double percent '%%').",
        why: "Non-researcher clinicians rely on the plain-English summary screen to understand their real findings; '?' or '%%' breaks statistical trust.",
        next: "Recompute stats through SMD.dataset.computeFromDataset and bind the exact statistical object keys into Phase 1 plain-English summaries.",
        help: "Open ResearchMD -> Data & Stats -> Re-bind Dataset Results Object.",
        tpl: "Single-Source-of-Truth Plain-English Results Binding",
        ex: "Use stats.adjCiLo, stats.adjCiHi, stats.b/c discordant pairs, and strip trailing '%' before formatting I^2."
      },
      unsourced_journal_profile: {
        what: "Selected target journal profile ('" + String(it.journalName || it.profileId || "") + "') lacks a verified source URL, retrieval date, or actual-vs-limit word/table counts.",
        why: "Submitting under invented or generic journal caps risks immediate formatting desk-rejection.",
        next: "Select a sourced real journal profile (e.g., JAMA Network Open, BMJ Open, The BMJ, Journal of Medical Case Reports, or RGUHS) or mark as an advisory template.",
        help: "Open ResearchMD -> Step 1 Target Journal Limits -> Load Verified Journal Profile.",
        tpl: "Sourced Journal Instructions & Actual-vs-Limit Comparison Table",
        ex: "Each real journal profile includes official sourceUrl, limitsVerifiedDate, actualMetrics, and pass/fail limit comparisons."
      },
      readiness_traffic_light_mismatch: {
        what: "Package readiness (" + String(it.packageReadiness || "") + ") contradicts Phase 1 traffic light (" + String(it.trafficLight || "") + ").",
        why: "Showing GREEN on the export bundle while Phase 1 surfaces AMBER wording warnings or RED blockers hides important cautions from the submitting clinician.",
        next: "Derive package.readiness and submissionBlocked directly from the unified traffic-light evaluator so AMBER stays AMBER (unblocked with warnings).",
        help: "Open ResearchMD -> Readiness Evaluator -> Synchronize Package Traffic Light.",
        tpl: "Unified Traffic-Light Readiness Contract (RED / AMBER / GREEN)",
        ex: "RED blocks export; AMBER warns honestly (e.g. HKSJ crossing 1.0 or baseline imbalance) while keeping submissionBlocked=false; GREEN has 0 issues."
      },
      batch_signed_declarations: {
        what: "All 5 submission declarations carry identical/same-second timestamps or lack signer identity & session provenance.",
        why: "Auto-stamping all 5 ICMJE declarations in 1 millisecond mimics fabricated sign-off rather than individual clinician attestation.",
        next: "Sign each declaration step individually inside the Declarations wizard (recording >=1s distinct timestamps, signer email, and session provenance).",
        help: "Open ResearchMD -> Declarations -> Confirm Each Declaration Step Individually.",
        tpl: "Individual ICMJE 5-Part Declaration Sign-Off Provenance",
        ex: "Funding, COI, CRediT, Data Availability, and AI-Use signed sequentially with distinct timestamps and signer identity.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.declarations
      },
      unconfirmed_ethics_extraction: {
        what: "Uploaded ethics/waiver PDF lacks an extracted Ref No., date, or institution and has not been explicitly confirmed by the clinician.",
        why: "Single-case waivers and IRB exemption letters vary widely in layout; ResearchMD requires clinician confirmation when automated extraction leaves fields blank.",
        next: "Review the extracted waiver/IEC details in Ethics & Consent, fill/confirm any missing fields (or generate a guided IRB Waiver PDF), and save confirmation.",
        help: "Open ResearchMD -> Ethics & Consent -> Confirm Extracted Waiver Details / Guided Waiver Creator.",
        tpl: "Clinician Ethics/Waiver Extraction Confirmation & Guided IRB Waiver Template",
        ex: "Confirm extracted waiver status with explicit confirmedByUser=true timestamp and signer name.",
        video: VERIFIED_WALKTHROUGH_VIDEOS.iec
      },
      internal_artefact_in_editor_files: {
        what: "Editor-facing submission file list includes internal ResearchMD QA or provenance JSON/HTML files (" + (Array.isArray(it.leakedFiles) ? it.leakedFiles.join(", ") : "internal JSON") + ").",
        why: "Journal submission portals should receive only manuscript, cover letter, checklist, data/code, and compliance PDFs - never internal ResearchMD audit JSONs.",
        next: "Separate files into editorSubmissionFiles (manuscript, cover letter, checklist, dataset CSV, analysis.R, IEC/consent PDFs) and internalQaAndProvenanceFiles.",
        help: "Open ResearchMD -> Export Package -> Split Editor Submission Bundle vs Internal Reproducibility Archive.",
        tpl: "Clean Editor Submission File Manifest (Zero Internal QA JSON)",
        ex: "Keep sr-phase1-guided-completion.json, *-guided-flow.json, and *-intake-provenance.json in internalQaAndProvenanceFiles only."
      },
      ambiguous_study_route: (function () {
        var amb = String(it.ambiguityType || "");
        var exTxt = "Choose between Longitudinal Cohort (follow-up over months/years) vs Cross-Sectional (single-visit survey) before proceeding.";
        var nextTxt = "Read the candidate designs shown below, tap the one matching your actual collected data, and confirm before creating the project.";
        if (amb === "thesis_vs_single_case") {
          exTxt = "Choose Case Report (1-3 clinical patients, CARE checklist) vs PG Thesis Dissertation (full university protocol, ethics approval, masterchart, and multi-chapter format).";
          nextTxt = "Pick Case Report if you only have 1-3 patients, or PG Thesis if you have a full cohort/cross-sectional thesis sample with ethics approval.";
        } else if (amb === "sr_without_pico") {
          exTxt = "Enter Population (e.g. adults with T2DM), Intervention (e.g. SGLT2 inhibitor), Comparator (placebo), and Outcome (renal progression) before starting a Systematic Review.";
          nextTxt = "Fill your 4 PICO elements in the Step 1 wizard (or pick an observational study if you are analyzing your own hospital patients).";
        } else if (amb === "cross_sectional_vs_cohort") {
          exTxt = "Choose Longitudinal Cohort (patients followed over time for incident outcomes) vs Cross-Sectional Study (all measurements taken at a single timepoint).";
          nextTxt = "Select Longitudinal Cohort if you recorded follow-up duration/dates, or Cross-Sectional if every patient was assessed once.";
        }
        return {
          what: "Your intake answers conflict or leave key design elements undefined (" + String(it.message || "ambiguous design choice") + ").",
          why: "Silent misrouting (for example putting a 1-patient case into a Thesis template or a single-visit survey into Cohort person-years) leads to wrong statistics and desk rejection.",
          next: nextTxt,
          help: "Open ResearchMD -> 5-Question Route Wizard -> Select Clarified Study Design.",
          tpl: "Plain-English Study Design Clarification Card",
          ex: exTxt
        };
      })(),
      abstract_extraction_suspect: {
        what: "The extracted Abstract word count (" + String(it.abstractWords != null ? it.abstractWords : "?") + " words) is below the 50-word sanity floor.",
        why: "A Table of Contents heading or blank placeholder was matched instead of the real Abstract section, making journal word-limit checks unreliable.",
        next: "Open ResearchMD -> Manuscript -> Abstract and ensure your full structured Abstract (>= 50 words) is populated before running journal-limit checks.",
        help: "Open ResearchMD -> Manuscript -> Abstract -> Verify Word Count.",
        tpl: "Structured Abstract Checklist (Background, Methods, Results, Conclusion)",
        ex: "Objectives: ... Methods: ... Results: ... Conclusion: ... (typically 150-350 words)."
      },
      multiple_signers_in_single_declaration: {
        what: "A single author declaration row lists multiple signers together (" + String(it.message || "comma or 'and' separated names") + ").",
        why: "Journals and ethics boards require an individual signed attestation per author (ICMJE/COI), never one shared signature line.",
        next: "Open ResearchMD -> Declarations -> Split into one declaration record per author so each co-author signs individually.",
        help: "Open ResearchMD -> Submission Readiness -> Author Declarations -> Add Individual Signer.",
        tpl: "Individual Author Declaration Template (1 signer per entry)",
        ex: "Signer 1: Dr. Priya Nair (2026-12-17T06:40:00Z); Signer 2: Dr. Arjun Menon (2026-12-17T06:42:00Z)."
      },
      orphan_file_in_package_folder: {
        what: "The exported package folder contains unaccounted/orphan file(s) not listed in editorSubmissionFiles or internalQaAndProvenanceFiles.",
        why: "Unclassified files can accidentally leak internal QA/provenance logs to a journal editor or leave required submission artefacts untracked.",
        next: "Classify every file in the package manifest under editorSubmissionFiles (for the journal) or internalQaAndProvenanceFiles (internal audit/reproducibility).",
        help: "Open ResearchMD -> Export Package -> Manifest Audit -> Classify Unlisted Files.",
        tpl: "Package File Manifest (Editor Submission vs Internal QA/Provenance)",
        ex: "editorSubmissionFiles: [case.pdf, case-cover-letter.pdf, ...]; internalQaAndProvenanceFiles: [case-intake-provenance.json, case-messy-inputs-report.json]."
      },
      messy_excel_detected: {
        what: "Your uploaded spreadsheet has formatting issues (title/merged banner rows, blank or duplicate column headers, or text units like '120 mg' inside numeric cells).",
        why: "Statistical software and ResearchMD cannot compute means, ORs, or p-values until each column has one clean header and pure numbers without hidden unit text.",
        next: "Review the highlighted cleanup preview, tap 'Apply Safe Column Cleanup' (keeps a backup of your raw sheet), or fix the header row in Excel and re-upload.",
        help: "Open ResearchMD -> Dataset Upload -> Messy Excel Auto-Preview -> Confirm Header Row.",
        tpl: "Clean Masterchart Column Rule (Row 1 = unique headers, numeric cells = numbers only)",
        ex: "Rename duplicate 'BP' columns to 'sbp_mmhg' and 'dbp_mmhg'; strip 'mg' from '120 mg' -> numeric 120."
      },
      ambiguous_date_format: {
        what: "Your dataset mixes DD/MM/YYYY and MM/DD/YYYY dates (e.g. 04/05/2026 vs 23/05/2026) and ResearchMD will not guess which convention you used.",
        why: "Silently guessing DD/MM vs MM/DD swaps days and months on dates like 04/05/2026, corrupting follow-up person-years and timelines.",
        next: "Select your clinic's date format (DD/MM/YYYY India/UK vs MM/DD/YYYY US) in the Date Format prompt so every date converts unambiguously to ISO YYYY-MM-DD.",
        help: "Open ResearchMD -> Dataset Upload -> Date Format Confirmation -> Pick DD/MM/YYYY or MM/DD/YYYY.",
        tpl: "Unambiguous Date Standard: ISO YYYY-MM-DD (e.g. 2026-05-04)",
        ex: "Confirm whether '04/05/2026' means 4 May 2026 (DD/MM/YYYY) or 5 April 2026 (MM/DD/YYYY)."
      },
      duplicate_patient_different_id: {
        what: "Possible duplicate patient found: identical age, sex, and visit/admission date under two different patient IDs.",
        why: "Counting the same patient twice under two hospital IDs inflates sample size and invalidates regression and p-values.",
        next: "Inspect the side-by-side duplicate pair and either merge/remove the duplicate row or mark them as distinct twins/patients.",
        help: "Open ResearchMD -> Dataset Quality Check -> Possible Duplicate Patient Review.",
        tpl: "Duplicate Patient Resolution Card (Keep Both vs Merge/Remove)",
        ex: "Row 14 (ID: P014, Age 58, M, 2026-04-12) matches Row 29 (ID: P029, Age 58, M, 2026-04-12)."
      },
      typo_email_or_orcid: {
        what: "An author email address or 16-digit ORCID check-digit failed validation (" + String(it.message || "format or checksum mismatch") + ").",
        why: "Journal portals send verification links to the corresponding email and validate ORCID ISO 7064 Mod 11-2 checksums automatically; typos bounce decisions.",
        next: "Check for missing '@' / domain typos (e.g. '.con' instead of '.com') or re-copy your 16-digit ORCID from orcid.org/my-orcid.",
        help: "Open ResearchMD -> Author Intake -> Fix Email or ORCID.",
        tpl: "Valid Email & ORCID Format: name@institution.edu | 0000-0002-1825-0097",
        ex: "Use 'dr.name@hospital.edu' (not 'dr.name@gmial.con') and verify the final ORCID check digit."
      },
      photo_upload_instead_of_pdf: {
        what: "A camera photo / image file (JPG/PNG/HEIC) was uploaded where a signed multi-line PDF document is required.",
        why: "Image photos cannot be text-verified for IEC approval numbers or patient consent wording, and many journals reject raw phone photos of forms.",
        next: "Tap 'Convert Photo to Searchable PDF' inside ResearchMD or scan/save your signed ethics/consent letter as a PDF before uploading.",
        help: "Open ResearchMD -> Ethics & Consent -> Upload Signed PDF (or Convert Phone Photo).",
        tpl: "Accepted Document Format: Text-readable PDF (>= 1 page, clear IEC/consent text)",
        ex: "Save 'IMG_20261217_ethics.jpg' as a PDF scan with visible IEC number and signature."
      },
      skipped_required_step: {
        what: "You jumped ahead to Export/Manuscript before completing required earlier step(s) (" + String(it.message || "earlier step incomplete") + ").",
        why: "Exporting before completing Author Intake, Ethics/Consent, or Dataset Validation produces incomplete files that journals desk-reject.",
        next: "Tap 'Jump to Next Unfinished Step' to resume exactly where you left off with all your saved answers intact.",
        help: "Open ResearchMD -> Session Resume Banner -> Continue Next Unfinished Step.",
        tpl: "Guided Step Order: 1 Route -> 2 Intake -> 3 Ethics -> 4 Dataset -> 5 Results -> 6 Manuscript -> 7 Export",
        ex: "All completed fields are saved on device; tap Step 3 (step3_dataset_upload_and_stats) to resume in under 2 minutes."
      },
      example_or_shared_orcid: {
        what: "A public example ORCID (0000-0002-1825-0097) or identical shared ORCID was entered across authors (" + String(it.value || "") + ").",
        why: "Submitting a public sample ORCID or another co-author's ORCID misattributes authorship in journal portals and Crossref metadata.",
        next: "Clear the example ORCID and enter each author's own 16-digit ORCID from orcid.org/my-orcid, or leave ORCID blank and tap 'Create ORCID in 2 minutes'.",
        help: "Open ResearchMD -> Author Intake -> Per-Author ORCID Field.",
        tpl: "Distinct Per-Author ORCID (or Blank Optional)",
        ex: "Author 1: own ORCID from orcid.org/my-orcid; Author 2: own ORCID or blank (never 0000-0002-1825-0097).",
        video: VERIFIED_WALKTHROUGH_VIDEOS.orcid
      },
      qa_simulated_signing_export_blocked: {
        what: "Submission export is blocked because declarations were signed in QA_SIMULATED_AUTHENTICATED_SESSION rather than by real per-author authentication.",
        why: "A doctor must not download a QA-simulated package as submission-ready without each co-author attesting individually.",
        next: "Tap 'Sign for Real (1 tap per author)' in Declarations so each co-author signs individually, or download the Preview PDF only.",
        help: "Open ResearchMD -> Declarations -> Sign for Real (1 Tap Per Author).",
        tpl: "Per-Author Authenticated Declaration Sign-off",
        ex: "Each listed co-author signs their own declaration row (Preview PDF remains available while blocked)."
      },
      prisma_unverified_duplicate_count: {
        what: "Your PRISMA duplicate removal count (" + String(it.claimedDuplicates != null ? it.claimedDuplicates : "asserted") + ") does not match the exact " + String(it.derivedCrossSourceDuplicates != null ? it.derivedCrossSourceDuplicates : "derived") + " duplicate pairs recomputed from your exported database CSVs.",
        why: "Reporting a balancing duplicate count instead of the true deduplicated screening set (or leaving duplicate pairs un-evidenced) fails peer review and automated PRISMA verification.",
        next: "Re-run ID-aware case-insensitive deduplication across your database and register CSVs in Step 3 Screening, export sr-duplicate-pairs.csv with exact matched keys, and screen all " + String(it.expectedScreened != null ? it.expectedScreened : "unique") + " deduplicated records.",
        help: "Open ResearchMD -> Step 3 Screening -> Recompute Case-Insensitive Deduplication & Export Pair Log.",
        tpl: "Closed PRISMA Equation: Canonical Identified - Derived Cross-Source Pairs = Screened",
        ex: "Example: 390 canonical identified - 20 exact case-insensitive OpenAlex/PubMed DOI pairs (evidenced in sr-duplicate-pairs.csv) = 370 unique records screened."
      },
      coauthor_attestation_incomplete: {
        what: "Not all listed co-authors have individually signed the submission declarations (" + (Array.isArray(it.missingCoAuthors) && it.missingCoAuthors.length ? ("missing: " + it.missingCoAuthors.join(", ")) : "co-author tap attestation missing") + ").",
        why: "ICMJE and journal portals require every listed co-author's own attested sign-off rather than one person signing alone for everyone.",
        next: "Open Declarations, select each co-author (" + (Array.isArray(it.missingCoAuthors) && it.missingCoAuthors.length ? it.missingCoAuthors.join(", ") : "each listed author") + ") in the signer dropdown on their assigned declaration rows, and tap each checkbox (>= 1s apart).",
        help: "Open ResearchMD -> Declarations -> Select Co-Author Signer & Tap to Attest.",
        tpl: "All Listed Authors Signed: Author 1 (Funding/COI/Data) + Co-Author (CRediT/AI)",
        ex: "Author 1 signs Funding, COI, and Data Availability; Co-Author 2 selects their name in the dropdown and signs CRediT and AI Use."
      },
      guideline_capture_domain_mismatch: {
        what: "The captured guideline file came from '" + String(it.capturedDomain || "another site") + "' instead of your target journal's own domain ('" + String(it.expectedDomain || "target journal") + "').",
        why: "Substituting another journal's limits (such as PLOS ONE rules for BMJ Open or JAMA Network Open) causes wrong word/table caps and desk rejection.",
        next: "Open the target journal URL directly in your browser to verify word/table caps, or mark the live capture as blocked by the journal site rather than substituting another journal.",
        help: "Open ResearchMD -> Target Journal Profile -> Verify Live Journal Domain.",
        tpl: "Same-Domain Journal Guideline Verification",
        ex: "BMJ Open must capture from bmjopen.bmj.com (or report access blocked honestly), never from journals.plos.org."
      },
      guideline_excerpt_not_in_capture: {
        what: "Your target journal/university profile is marked VERIFIED, but the captured guideline file does not contain the quoted excerpt or stated word limits.",
        why: "Claiming limits are verified from a blocked access page, browser challenge, or university homepage misleads authors into trusting unverified caps.",
        next: "Mark limitsVerifiedStatus as UNVERIFIED until you open the official guidelines page (" + String(it.sourceUrl || "journal instructions") + ") in your browser or upload a screenshot/PDF of the instructions.",
        help: "Open ResearchMD -> Target Journal Profile -> Check Live Guidelines or Upload Screenshot.",
        tpl: "Verified Journal Limits Status: UNVERIFIED (check live page before submitting)",
        ex: "Open " + String(it.sourceUrl || "the official guidelines URL") + " in your browser, confirm the word/table caps, or upload the instruction PDF."
      },
      guideline_limits_unverified_check_live: {
        what: "Automated verification of your target journal/university limits was blocked or incomplete (" + String(it.captureStatus || "UNVERIFIED") + ").",
        why: "Many journal websites block automated reading, so ResearchMD cannot guarantee the cached word and table limits are current.",
        next: "Open " + String(it.sourceUrl || "the target journal guidelines page") + " directly in your browser and confirm the abstract, main-text, and table limits before submitting.",
        help: "Open ResearchMD -> Target Journal Profile -> Open Live Guidelines URL.",
        tpl: "Manual Guideline Check Checklist: Abstract words | Main words | References | Tables",
        ex: "Tap the journal guidelines link, verify current word/table caps, and proceed when confirmed."
      },
      model_narrative_contradiction: {
        what: "Your manuscript Abstract Conclusion or Discussion contradicts the fitted multivariable model (" + String(it.detail || it.message || "direction or significance mismatch") + ").",
        why: "Calling a statistically significant predictor non-significant (or calling an OR < 1.00 a positive association) causes immediate peer-reviewer rejection.",
        next: "Tap 'Sync Narrative to Model Results' so Abstract Conclusion and Discussion state each predictor's exact direction (OR > 1 vs < 1) and significance (p < 0.05 vs >= 0.05).",
        help: "Open ResearchMD -> Results & Discussion -> Sync Narrative to Fitted Model.",
        tpl: "Model-Bound Sentence: [Predictor] showed aOR [value] (95% CI [low]-[high], p [sig/ns]).",
        ex: "Microalbuminuria was strongly and significantly associated with DR (aOR 12.42, p < 0.001), whereas hypertension (aOR 0.81, p = 0.695) was inverse and non-significant."
      },
      etdrs_mapping_contradiction: {
        what: "Your ETDRS grade definitions overlap or contradict the dataset NPDR/STDR counts (" + String(it.detail || it.message || "ETDRS grade mapping mismatch") + ").",
        why: "Assigning the same ETDRS grade (such as grade 3) to both NPDR and STDR, or stating definitions that do not match the dataset counts, causes reviewers to reject the outcome classification.",
        next: "Tap 'Sync ETDRS Definitions to Dataset' so Methods states the exact non-overlapping mapping used by the dataset (grade 0 = no DR; grade 1 = NPDR; grades 2-3 = STDR).",
        help: "Open ResearchMD -> Methods -> ETDRS Grading Definition Sync.",
        tpl: "Non-Overlapping ETDRS Mapping: grade 0 = no DR | grade 1 = NPDR | grades 2-3 = STDR",
        ex: "ETDRS grade 0 = no diabetic retinopathy; grade 1 = mild-to-moderate NPDR; grades 2-3 = referable/sight-threatening DR (STDR)."
      },
      unbound_flow_counts: {
        what: "Participant screening/exclusion flow numbers in the manuscript (" + String(it.detail || it.message || "unprovenanced flow count") + ") were not entered in Intake or do not add up to the dataset N.",
        why: "Writing '154 screened, 14 excluded' without recording those counts in your intake form risks inventing participant flow numbers.",
        next: "Open Study Intake -> Participant Flow, enter your true screened count and exclusion reasons (or mark 'Screening log not recorded' so the manuscript states that honestly).",
        help: "Open ResearchMD -> Study Intake -> Participant Screening & Exclusion Flow.",
        tpl: "Flow Arithmetic: Screened - Excluded (with reason counts) = Analysed Dataset N",
        ex: "Screened: 154 | Excluded: 14 (6 media opacity, 5 prior vitrectomy, 3 declined) | Analysed: 140."
      },
      guideline_excerpt_hash_mismatch: {
        what: "The journal guideline excerpt or SHA-256 hash in your profile does not match guideline-source.txt (or conflates reporting guidelines with journal limits).",
        why: "Two conflicting excerpt hashes in the same package look like tampered or mismatched verification records.",
        next: "Tap 'Re-sync Guideline Source Log' so Journal Profile Excerpt and Reporting Guideline (EQUATOR) Excerpt are stored with one consistent SHA-256 each.",
        help: "Open ResearchMD -> Target Journal Profile -> Re-sync Guideline Source Log.",
        tpl: "Separate Excerpts: [Journal Limits Excerpt + SHA] | [EQUATOR Reporting Excerpt + SHA]",
        ex: "Journal Excerpt SHA matches profile guidelineExcerptSha256; EQUATOR STROBE/CARE/PRISMA excerpt logged separately."
      },
      generated_guideline_stub_rejected: {
        what: "A QA-generated or engine-created stub PDF (" + String(it.fileName || "guideline stub") + ") was supplied as journal/university guideline evidence.",
        why: "Only a real user-uploaded official PDF/screenshot (with session provenance) or a live capture containing the limit text can mark limits as VERIFIED.",
        next: "Open " + String(it.sourceUrl || "the official journal/university guidelines page") + " in your browser, save/screenshot the real instructions page, and upload it in Target Journal Profile (or proceed with limits marked UNVERIFIED).",
        help: "Open ResearchMD -> Target Journal Profile -> Upload Real Official Guideline PDF/Screenshot.",
        tpl: "Real User Upload Provenance: fileSha256 + uploadedBy + sessionId + uploadedAt",
        ex: "Download official RGUHS dissertation circular PDF from rguhs.ac.in and upload it; never use a generated stub."
      },
      pilot_package_mismatch: {
        what: "The pilot persona outcome (" + String(it.detail || it.message || "readiness mismatch") + ") contradicts the bound package readiness or signing provenance.",
        why: "Claiming AMBER/GREEN or authenticated signing on a RED QA-simulated package misleads reviewers and hides blocked submission gates.",
        next: "Derive the pilot persona readiness, submissionBlocked, and signing mode directly from the bound package JSON using derivePilotPersonaOutcome.",
        help: "Open ResearchMD -> Pilot Persona Runner -> Re-derive Outcome from Bound Package.",
        tpl: "Single Source of Truth: persona.derivedOutcome === boundPackage.readiness / submissionBlocked",
        ex: "When boundPackage.readiness === 'RED' (QA_SIMULATED), persona derivedOutcome must also be RED / submissionBlocked=true."
      },
      pilot_identity_mismatch: {
        what: "The doctor's entered identity/IEC (" + String(it.detail || it.message || "author or IEC mismatch") + ") does not match the bound package manuscript or intake provenance.",
        why: "Exporting a manuscript bearing another person's name or IEC number instead of what the doctor typed is an authorship integrity failure.",
        next: "Tap 'Sync Package to Entered Identity' so the manuscript title page, declarations, cover letter, and intake provenance use the exact authors and IEC entered by the doctor.",
        help: "Open ResearchMD -> Author & Ethics Intake -> Re-bind Manuscript & Cover Letter.",
        tpl: "Identity Single Source: enteredAuthors === intakeProvenance.authors === manuscript.authors",
        ex: "Entered 'DR. SIDDHARTH HEGDE' and 'IEC/BMCRI/2023/112' must appear identically in intake-provenance.json and thesis.pdf."
      },
      cover_status_mismatch_when_blocked: {
        what: "A blocked package still claims Ready/GREEN status in its cover letter, declarations, or checklist summary instead of 'PREVIEW - SUBMISSION BLOCKED'.",
        why: "Sending a blocked draft with a cover letter, declarations, or checklist claiming Ready/GREEN status misleads both the doctor and journal editors.",
        next: "Derive coverLetter, declarations, checklistSummary, and page-1 banners directly from readiness.submissionBlocked so blocked exports always display PREVIEW - SUBMISSION BLOCKED / RED.",
        help: "Open ResearchMD -> Export Package -> Refresh Cover Letter, Declarations, Checklist & Banner Status.",
        tpl: "Editor Status Binding: submissionBlocked ? 'RED (PREVIEW - SUBMISSION BLOCKED)' : 'GREEN (Ready)'",
        ex: "When submissionBlocked is true, coverLetter, declarations, and checklistSummary print 'PREVIEW - SUBMISSION BLOCKED' / 'RED'."
      },
      blocked_declarations_claim_green: {
        what: "A blocked package's declarations field still says 'Submission Status: GREEN' while submissionBlocked is true.",
        why: "Declarations asserting GREEN submission status on an unverified or blocked draft contradict the readiness gate.",
        next: "Derive declarations.Submission Status from submissionBlocked so blocked exports print 'Submission Status: RED (PREVIEW - SUBMISSION BLOCKED)'.",
        help: "Open ResearchMD -> Declarations -> Sync Status with Submission Readiness.",
        tpl: "Declarations Status: submissionBlocked ? 'RED (PREVIEW - SUBMISSION BLOCKED)' : 'GREEN'",
        ex: "Submission Status: RED (PREVIEW - SUBMISSION BLOCKED)"
      },
      blocked_checklist_claim_green: {
        what: "A blocked package's checklistSummary still says 'Readiness Gate: GREEN (Ready)' while submissionBlocked is true.",
        why: "A checklist summary claiming GREEN (Ready) on a blocked package misleads the user into submitting an incomplete manuscript.",
        next: "Derive checklistSummary.Readiness Gate from submissionBlocked so blocked exports print 'Readiness Gate: RED (PREVIEW - SUBMISSION BLOCKED)'.",
        help: "Open ResearchMD -> Checklist -> Sync Readiness Gate Banner.",
        tpl: "Checklist Gate: submissionBlocked ? 'RED (PREVIEW - SUBMISSION BLOCKED)' : 'GREEN (Ready)'",
        ex: "Readiness Gate: RED (PREVIEW - SUBMISSION BLOCKED)"
      },
      strip_smoke_test_label: {
        what: "An identity-sync smoke test package is missing its explicit 'IDENTITY_SYNC_SMOKE_TEST_ONLY' label.",
        why: "Presenting a 1-page identity-sync smoke test without its smoke-test label makes it look like a full pilot submission package.",
        next: "Keep isIdentitySyncSmokeTest: true, scope: 'identity_sync_smoke_test_only', and the 'IDENTITY_SYNC_SMOKE_TEST_ONLY' notice in the PDFs and package JSON.",
        help: "Open ResearchMD -> Pilot QA -> Restore IDENTITY_SYNC_SMOKE_TEST_ONLY Label.",
        tpl: "Smoke Test Label: isIdentitySyncSmokeTest=true + 'IDENTITY_SYNC_SMOKE_TEST_ONLY'",
        ex: "IDENTITY_SYNC_SMOKE_TEST_ONLY: Minimal 1-page smoke test proving novel clinician identity propagates end-to-end."
      },
      unverified_genuine_claim: {
        what: "A genuine GREEN submission claim was made (" + String(it.detail || it.message || "missing bound package hash, signing events, or verified guideline") + ") without full cryptographic and session evidence.",
        why: "Marking a pilot attempt GREEN without a bound banner-free package hash, distinct per-author authenticated signing events, and verified guideline limits creates a fake-GREEN.",
        next: "Either complete real per-author authenticated signing + official guideline upload to produce a bound GREEN package with SHA-256, or keep the attempt honestly RED (QA_SIMULATED) with preview only.",
        help: "Open ResearchMD -> Submission Readiness -> Complete Per-Author Signing & Guideline Upload.",
        tpl: "Genuine GREEN Requirements: [boundPackageSha256 (64 hex)] + [perAuthorSigningEvents] + [verified guideline]",
        ex: "Until a real user-uploaded guideline and distinct per-author signing events bind to a non-blocked package.json, readiness stays RED."
      },
      OPENALEX_CLIENT_KEY_LEAK: {
        what: "An OpenAlex API key or parameterized api.openalex.org URL containing api_key= appeared in client-side code, logs, or exported submission artifacts.",
        why: "OpenAlex API keys must stay strictly server-side in encrypted environment secrets and must never be shipped inside the mobile app, web bundle, or submission files.",
        next: "Remove api_key= from any logged OpenAlex URLs or client assets and route OpenAlex requests only through the Cloudflare server-side env.OPENALEX_API_KEY connector.",
        help: "Open ResearchMD -> Server Search Connector -> Strip Client OpenAlex Keys.",
        tpl: "Server-Side Secret Only: env.OPENALEX_API_KEY appended only inside server fetch",
        ex: "Logged lookupUrl uses https://doi.org/... or https://api.openalex.org/works without api_key=."
      },
      OPENALEX_QUOTA_DEFERRED: {
        what: "OpenAlex refreshes daily at 00:00 UTC and is temporarily deferred for today's budget.",
        why: "Rather than blocking your workflow with a technical quota message, ResearchMD guides you to active databases right now.",
        next: "Keep working with PubMed, Europe PMC, or Crossref (or import a RIS/CSV file), and retry OpenAlex after 00:00 UTC.",
        help: "Open ResearchMD -> Literature Search -> Tap 'Search PubMed instead' or 'Search Europe PMC instead'.",
        tpl: "Guide-Don't-Block Literature Fallback: PubMed / Europe PMC / Crossref",
        ex: "Tap 'Search PubMed instead' to continue searching immediately, then retry OpenAlex after 00:00 UTC."
      }
    };

    var spec = codeMap[code] || null;
    if (spec) {
      if (spec.what) g.plainEnglishWhat = spec.what;
      if (spec.why) g.plainEnglishWhy = spec.why;
      if (spec.next) g.exactNextStep = spec.next;
      if (spec.help) g.inAppHelp = spec.help;
      if (spec.recheck) g.recheckPrompt = spec.recheck;
      if (spec.where) g.whereToFindId = spec.where;
      if (spec.tpl) g.templateName = spec.tpl;
      if (spec.ex) g.exampleText = spec.ex;
      if (spec.video) {
        g.walkthroughVideo = spec.video;
        delete g.walkthroughVideoNote;
      }
      if (Array.isArray(it.candidateRoutes) && it.candidateRoutes.length) {
        g.candidateRoutes = it.candidateRoutes;
      }
      if (it.ambiguityType) {
        g.ambiguityType = it.ambiguityType;
      }
    }

    if (/prospero/i.test(code) || /prospective_claim/i.test(code)) {
      g.iDontHaveOnePath = {
        label: "I don't have a PROSPERO ID yet - guide me step by step",
        registrationUrl: "https://www.crd.york.ac.uk/PROSPERO/",
        steps: [
          "1. Create a free account on https://www.crd.york.ac.uk/PROSPERO/ and search existing records to confirm no duplicate review exists.",
          "2. Click 'Register a Review' and select Intervention/Diagnostic Systematic Review.",
          "3. Paste the pre-filled Title, PICO, Search Strategy, and Review Team details generated by ResearchMD.",
          "4. Save and submit before formal extraction; enter CRD420... in ResearchMD once live."
        ]
      };
    } else if (/orcid/i.test(code)) {
      g.iDontHaveOnePath = {
        label: "I don't have an ORCID iD - create one in 2 minutes",
        registrationUrl: "https://orcid.org/register",
        steps: [
          "1. Open https://orcid.org/register and enter your name and institutional + personal backup email.",
          "2. Set visibility to 'Public' and verify your email.",
          "3. Copy your 16-digit ORCID back into ResearchMD."
        ]
      };
    } else if (/ctri/i.test(code)) {
      g.iDontHaveOnePath = {
        label: "I don't have a CTRI number yet - guide me step by step",
        registrationUrl: "https://ctri.nic.in",
        steps: [
          "1. Register a free applicant account at https://ctri.nic.in.",
          "2. Attach your signed Institutional Ethics Committee (IEC) approval PDF.",
          "3. Copy ResearchMD's pre-filled Title, PI Contact, Inclusion/Exclusion Criteria, and Outcomes.",
          "4. Submit to obtain REF/... and final CTRI/ number."
        ]
      };
    } else if (/ethics|iec|waiver/i.test(code)) {
      g.iDontHaveOnePath = {
        label: "I need to obtain IEC approval or a formal waiver - guide me",
        registrationUrl: "https://ethics.ncdirindia.org/",
        steps: [
          "1. Download ResearchMD's pre-filled IEC Protocol Summary & Waiver Request Template.",
          "2. For case reports/secondary data, request a signed Exemption/No-Objection Letter on institutional letterhead.",
          "3. Upload the signed PDF with Ref No. and date in ResearchMD."
        ]
      };
    } else if (/consent/i.test(code)) {
      g.iDontHaveOnePath = {
        label: "Generate my pre-filled Patient Consent Form right now",
        steps: [
          "1. Tap 'Download Pre-Filled Consent Form (English + Local Language)' in ResearchMD.",
          "2. Review the pre-filled study title, procedure, and confidentiality terms with the participant/LAR.",
          "3. Collect signature + date, redact name/MRN before scanning, and upload the PDF."
        ]
      };
    }
    return g;
  }

  function checkGuidanceQuality(guidanceList) {
    var issues = [];
    var items = Array.isArray(guidanceList) ? guidanceList : [];
    var byWhat = {};
    var i;
    for (i = 0; i < items.length; i++) {
      var g = items[i];
      if (!g || typeof g !== "object") continue;
      var code = String(g.code || "unknown");
      var what = String(g.plainEnglishWhat || "").trim();
      if (!what) continue;
      if (!byWhat[what]) byWhat[what] = {};
      byWhat[what][code] = true;
      var preJson = JSON.stringify(g.prefilledFields || {});
      if (/Your Medical Institution|Target clinical population defined in your study dataset|Primary exposure or intervention evaluated in this study|Standard care or unexposed comparator group/i.test(preJson)) {
        issues.push({
          severity: "P0",
          code: "generic_guidance_text",
          targetCode: code,
          message: "Guided recovery entry for '" + code + "' contains placeholder prefilled text instead of real workspace values."
        });
      }
      var vidUrl = g.walkthroughVideo && g.walkthroughVideo.url ? String(g.walkthroughVideo.url) : "";
      var vidTitle = g.walkthroughVideo && g.walkthroughVideo.title ? String(g.walkthroughVideo.title) : "";
      if (vidUrl || vidTitle) {
        var isCsvVid = vidUrl.indexOf("2KatvaeCCOA") >= 0 || /\bspss\b|import\s+csv/i.test(vidTitle);
        var isDeclVid = vidUrl.indexOf("r_KltaMwFHk") >= 0 || /conflict(?:s)?\s+of\s+interest|\bcoi\b/i.test(vidTitle);
        var isProspVid = vidUrl.indexOf("DDKRoxA5dJ8") >= 0 || /\bprospero\b/i.test(vidTitle);
        var isIecVid = vidUrl.indexOf("gLMsDWzJYR0") >= 0 || /ethics\s+committee|\biec\b|\birb\b/i.test(vidTitle);
        var isConVid = vidUrl.indexOf("A1aDecT7ONE") >= 0 || /informed\s+consent|patient\s+consent/i.test(vidTitle);
        var isOrcidVid = vidUrl.indexOf("77cJic21JSU") >= 0 || /\borcid\b/i.test(vidTitle);
        var isCtriVid = vidUrl.indexOf("5bBJJEakklU") >= 0 || /\bctri\b/i.test(vidTitle);
        var mismatch = false;
        if (isCsvVid && !/spss|csv_import/i.test(code)) mismatch = true;
        if (isDeclVid && !/coi|conflict|unsigned_declarations|batch_signed_declarations/i.test(code)) mismatch = true;
        if (isProspVid && !/prospero|prospective/i.test(code)) mismatch = true;
        if (isIecVid && !/ethics|iec|waiver/i.test(code)) mismatch = true;
        if (isConVid && !/consent/i.test(code)) mismatch = true;
        if (isOrcidVid && !/orcid/i.test(code)) mismatch = true;
        if (isCtriVid && !/ctri/i.test(code)) mismatch = true;
        if (!isCsvVid && !isDeclVid && !isProspVid && !isIecVid && !isConVid && !isOrcidVid && !isCtriVid && vidTitle) {
          var codeTokens = code.toLowerCase().split(/[^a-z0-9]+/);
          var tlLow = vidTitle.toLowerCase();
          var sharedTok = false;
          for (var cti = 0; cti < codeTokens.length; cti++) {
            if (codeTokens[cti] && codeTokens[cti].length >= 4 && tlLow.indexOf(codeTokens[cti]) >= 0) {
              sharedTok = true;
              break;
            }
          }
          if (!sharedTok) mismatch = true;
        }
        if (mismatch) {
          issues.push({
            severity: "P0",
            code: "guidance_video_topic_mismatch",
            targetCode: code,
            videoUrl: vidUrl,
            videoTitle: vidTitle,
            message: "Guided recovery for '" + code + "' attaches topic-mismatched video ('" + vidTitle + "', " + vidUrl + "); match exact topic or omit video."
          });
        }
      }
    }
    for (var wk in byWhat) {
      if (Object.prototype.hasOwnProperty.call(byWhat, wk)) {
        var distinctCodes = Object.keys(byWhat[wk]);
        if (distinctCodes.length > 2) {
          issues.push({
            severity: "P0",
            code: "generic_guidance_text",
            distinctCodes: distinctCodes,
            sample: wk,
            message: "Guidance text ('" + wk.slice(0, 70) + "...') is reused generically across " + distinctCodes.length + " distinct gate codes (" + distinctCodes.join(", ") + "); provide code-specific guidance."
          });
        }
      }
    }
    return issues;
  }

  function attachGuidedRecovery(issues, context) {
    if (!Array.isArray(issues)) return issues;
    for (var i = 0; i < issues.length; i++) {
      if (issues[i] && !issues[i].guidance) {
        issues[i].guidance = buildGuidedRecovery(issues[i], context);
      }
    }
    return issues;
  }

  function checkCrossSectionalModelNarrativeConsistency(manuscriptText, stats, context) {
    var txt = String(manuscriptText || "");
    var st = stats || {};
    var issues = [];
    var maOr = Number(st.microalbAdjOr);
    var maP = Number(st.microalbP);
    var sbpOr = Number(st.sbpAdjOr);
    var sbpP = Number(st.sbpP);

    if (isFinite(maOr) && isFinite(maP) && maP < 0.05 && maOr > 1) {
      if (/microalbuminuria[^.]{0,120}(?:not\s+statistically\s+significant|non-?significant|did\s+not\s+reach\s+statistical\s+significance|not\s+independently\s+associated)/i.test(txt)) {
        issues.push({
          severity: "P0",
          code: "model_narrative_contradiction",
          detail: "microalbuminuria has aOR " + maOr.toFixed(2) + " (p=" + (maP < 0.001 ? "<0.001" : maP.toFixed(3)) + ") but text calls it non-significant",
          message: "Model narrative contradiction: microalbuminuria is statistically significant (aOR " + maOr.toFixed(2) + ", p=" + (maP < 0.001 ? "<0.001" : maP.toFixed(3)) + ") but the manuscript text describes it as non-significant."
        });
      }
      var absMatch = txt.match(/Conclusions?:([\s\S]{0,600})(?:Keywords:|1\.\s+Introduction|Introduction)/i);
      if (absMatch && !/microalbuminuria|uacr/i.test(absMatch[1])) {
        issues.push({
          severity: "P0",
          code: "model_narrative_contradiction",
          detail: "Abstract Conclusion omits microalbuminuria despite aOR " + maOr.toFixed(2) + " (p<0.001)",
          message: "Model narrative contradiction: Abstract Conclusion omits microalbuminuria even though it is a statistically significant predictor (aOR " + maOr.toFixed(2) + ") in the fitted multivariable model."
        });
      }
    }

    if (isFinite(sbpOr) && sbpOr < 1) {
      if (/(?:hypertension|systolic\s+blood\s+pressure|sbp)[^.]{0,120}(?:positive\s+point\s+estimate|positive\s+association|increased\s+odds)/i.test(txt)) {
        issues.push({
          severity: "P0",
          code: "model_narrative_contradiction",
          detail: "hypertension/SBP has inverse aOR " + sbpOr.toFixed(2) + " (<1.00) but text claims positive point estimate or increased odds",
          message: "Model narrative contradiction: hypertension/SBP has an inverse adjusted OR (" + sbpOr.toFixed(2) + " < 1.00" + (isFinite(sbpP) ? ", p=" + sbpP.toFixed(3) : "") + ") but the manuscript text claims a positive point estimate or increased odds."
        });
      }
    }

    if (issues.length) {
      attachGuidedRecovery(issues, context || { studyType: "cross_sectional", title: "Cross-Sectional Model Narrative Check" });
    }
    return issues;
  }

  function checkEtdrsMappingConsistency(manuscriptText, stats, context) {
    var txt = String(manuscriptText || "");
    var st = stats || {};
    var issues = [];

    function extractGrades(pattern) {
      var m = txt.match(pattern);
      if (!m) return [];
      var lo = Number(m[1]);
      var hi = m[2] != null ? Number(m[2]) : lo;
      var out = [];
      if (isFinite(lo) && isFinite(hi) && hi >= lo && hi - lo <= 10) {
        for (var g = lo; g <= hi; g++) out.push(g);
      }
      return out;
    }

    var npdrGrades = extractGrades(/ETDRS[^.]{0,160}grades?\s*(\d)(?:\s*[-]\s*(\d))?[^.;\n]{0,80}(?:non-proliferative|\bNPDR\b)/i);
    if (!npdrGrades.length) {
      npdrGrades = extractGrades(/grades?\s*(\d)(?:\s*[-]\s*(\d))?\s*=\s*[^.;\n]{0,60}(?:non-proliferative|\bNPDR\b)/i);
    }
    var stdrGrades = extractGrades(/grades?\s*(\d)(?:\s*[-]\s*(\d))?[^.;\n]{0,80}(?:sight-threatening|\bSTDR\b)/i);
    if (npdrGrades.length && stdrGrades.length) {
      var overlap = [];
      for (var i = 0; i < npdrGrades.length; i++) {
        if (stdrGrades.indexOf(npdrGrades[i]) !== -1) overlap.push(npdrGrades[i]);
      }
      if (overlap.length) {
        issues.push({
          severity: "P0",
          code: "etdrs_mapping_contradiction",
          detail: "ETDRS grade(s) " + overlap.join(", ") + " appear in both NPDR (" + npdrGrades.join(",") + ") and STDR (" + stdrGrades.join(",") + ") definitions",
          message: "ETDRS mapping contradiction: grade(s) " + overlap.join(", ") + " overlap between NPDR and STDR definitions in Methods."
        });
      }
    }

    if (st.npdrCount != null) {
      var npdrM = txt.match(/NPDR\s*(?:\(|,)?\s*n\s*=\s*(\d+)/i);
      if (npdrM && Number(npdrM[1]) !== Number(st.npdrCount)) {
        issues.push({
          severity: "P0",
          code: "etdrs_mapping_contradiction",
          detail: "NPDR count n=" + npdrM[1] + " contradicts dataset npdrCount=" + st.npdrCount,
          message: "ETDRS mapping contradiction: stated NPDR count (" + npdrM[1] + ") does not match dataset count (" + st.npdrCount + ")."
        });
      }
    }
    if (st.stdrCount != null) {
      var stdrM = txt.match(/STDR\s*(?:\(|,)?\s*n\s*=\s*(\d+)/i);
      if (stdrM && Number(stdrM[1]) !== Number(st.stdrCount)) {
        issues.push({
          severity: "P0",
          code: "etdrs_mapping_contradiction",
          detail: "STDR count n=" + stdrM[1] + " contradicts dataset stdrCount=" + st.stdrCount,
          message: "ETDRS mapping contradiction: stated STDR count (" + stdrM[1] + ") does not match dataset count (" + st.stdrCount + ")."
        });
      }
    }

    if (issues.length) {
      attachGuidedRecovery(issues, context || { studyType: "cross_sectional", title: "ETDRS Mapping Check" });
    }
    return issues;
  }

  function checkFlowCountBinding(manuscriptText, flowIntake, datasetN, context) {
    var txt = String(manuscriptText || "");
    var f = flowIntake || null;
    var n = Number(datasetN);
    var issues = [];
    var mScr = txt.match(/(\d+)\s+(?:consecutive\s+)?(?:adults|patients|participants|records)[^.\n]{0,40}screened\s+for\s+eligibility/i);
    var mExc = txt.match(/(\d+)\s+were\s+excluded\s+before\s+enrolment/i);
    var hasFlowClaims = Boolean(mScr || mExc);

    if (hasFlowClaims) {
      if (!f || f.notRecorded) {
        issues.push({
          severity: "P0",
          code: "unbound_flow_counts",
          detail: "manuscript states screening/exclusion counts without recorded participantFlow intake",
          message: "Participant flow counts appear in manuscript text, but no participantFlow counts were recorded in intake provenance."
        });
      } else {
        var scr = Number(f.screenedCount);
        var exc = Number(f.excludedCount);
        var ana = Number(f.analysedCount);
        if (mScr && Number(mScr[1]) !== scr) {
          issues.push({
            severity: "P0",
            code: "unbound_flow_counts",
            detail: "manuscript screened count " + mScr[1] + " != intake screenedCount " + scr,
            message: "Manuscript screened count (" + mScr[1] + ") does not match intake participantFlow.screenedCount (" + scr + ")."
          });
        }
        if (mExc && Number(mExc[1]) !== exc) {
          issues.push({
            severity: "P0",
            code: "unbound_flow_counts",
            detail: "manuscript excluded count " + mExc[1] + " != intake excludedCount " + exc,
            message: "Manuscript excluded count (" + mExc[1] + ") does not match intake participantFlow.excludedCount (" + exc + ")."
          });
        }
        if (isFinite(scr) && isFinite(exc) && isFinite(n) && (scr - exc !== n || (isFinite(ana) && ana !== n))) {
          issues.push({
            severity: "P0",
            code: "unbound_flow_counts",
            detail: "flow arithmetic " + scr + " - " + exc + " != dataset N " + n,
            message: "Participant flow arithmetic failed: screened (" + scr + ") minus excluded (" + exc + ") must equal analysed dataset N (" + n + ")."
          });
        }
        if (Array.isArray(f.exclusionReasons)) {
          var reasonSum = 0;
          for (var i = 0; i < f.exclusionReasons.length; i++) {
            reasonSum += Number((f.exclusionReasons[i] && f.exclusionReasons[i].count) || 0);
          }
          if (isFinite(exc) && reasonSum !== exc) {
            issues.push({
              severity: "P0",
              code: "unbound_flow_counts",
              detail: "exclusionReasons sum " + reasonSum + " != excludedCount " + exc,
              message: "Sum of exclusion reason counts (" + reasonSum + ") does not equal excludedCount (" + exc + ")."
            });
          }
        }
      }
    }

    if (issues.length) {
      attachGuidedRecovery(issues, context || { studyType: "cross_sectional", title: "Participant Flow Binding Check" });
    }
    return issues;
  }

  function checkPilotPackageConsistency(personaObj, boundPackage, context) {
    var p = personaObj || {};
    var pkg = boundPackage || {};
    var out = p.derivedOutcome || p.finalReadiness || {};
    var issues = [];
    if (String(out.readiness || "") !== String(pkg.readiness || "")) {
      issues.push({
        severity: "P0",
        code: "pilot_package_mismatch",
        detail: "persona readiness '" + String(out.readiness || "") + "' != bound package '" + String(pkg.readiness || "") + "'",
        message: "Pilot persona readiness (" + String(out.readiness || "") + ") contradicts bound package readiness (" + String(pkg.readiness || "") + ")."
      });
    }
    if (Boolean(out.submissionBlocked) !== Boolean(pkg.submissionBlocked)) {
      issues.push({
        severity: "P0",
        code: "pilot_package_mismatch",
        detail: "persona submissionBlocked=" + String(Boolean(out.submissionBlocked)) + " != bound package " + String(Boolean(pkg.submissionBlocked)),
        message: "Pilot persona submissionBlocked (" + String(Boolean(out.submissionBlocked)) + ") contradicts bound package (" + String(Boolean(pkg.submissionBlocked)) + ")."
      });
    }
    var signObj = p.perAuthorPhoneSigning || {};
    if (signObj.mode && pkg.signingVerificationBasis && String(signObj.mode) !== String(pkg.signingVerificationBasis)) {
      issues.push({
        severity: "P0",
        code: "pilot_package_mismatch",
        detail: "persona signing mode '" + String(signObj.mode) + "' != bound package '" + String(pkg.signingVerificationBasis) + "'",
        message: "Pilot persona signing mode (" + String(signObj.mode) + ") contradicts bound package signingVerificationBasis (" + String(pkg.signingVerificationBasis) + ")."
      });
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { studyType: p.routeKey || "thesis", title: "Pilot Package Consistency Check" });
    }
    return issues;
  }

  function checkPilotIdentityBinding(personaObj, boundIntakeProv, boundManuscriptTxt, context) {
    var p = personaObj || {};
    var prov = boundIntakeProv || {};
    var msTxt = String(boundManuscriptTxt || "");
    var issues = [];
    var fields = Array.isArray(prov.fields) ? prov.fields : [];
    var provAuthors = "";
    var provIec = "";
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i] || {};
      if (f.field === "authors" && f.value) provAuthors = String(f.value);
      if ((f.field === "iecNumber" || f.field === "iecApprovalNumber" || f.field === "iec") && f.value) provIec = String(f.value);
    }
    var transcript = Array.isArray(p.transcript) ? p.transcript : [];
    var enteredAuthors = "";
    var enteredIec = "";
    for (var j = 0; j < transcript.length; j++) {
      var ev = (transcript[j] && transcript[j].enteredValues) || {};
      if (ev.authors) enteredAuthors = String(ev.authors);
      if (ev.iecNumber) enteredIec = String(ev.iecNumber);
    }
    function normId(s) {
      return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    }
    if (enteredAuthors) {
      var leadAuth = enteredAuthors.split(",")[0].trim();
      if (provAuthors && normId(provAuthors).indexOf(normId(leadAuth)) === -1) {
        issues.push({
          severity: "P0",
          code: "pilot_identity_mismatch",
          detail: "entered author '" + leadAuth + "' not found in intake provenance '" + provAuthors + "'",
          message: "Pilot entered author (" + leadAuth + ") does not match bound intake provenance (" + provAuthors + ")."
        });
      }
      if (msTxt && normId(msTxt).indexOf(normId(leadAuth)) === -1) {
        issues.push({
          severity: "P0",
          code: "pilot_identity_mismatch",
          detail: "entered author '" + leadAuth + "' not found in bound manuscript PDF",
          message: "Pilot entered author (" + leadAuth + ") does not appear in the bound manuscript PDF."
        });
      }
    }
    if (enteredIec && provIec && normId(provIec).indexOf(normId(enteredIec)) === -1) {
      issues.push({
        severity: "P0",
        code: "pilot_identity_mismatch",
        detail: "entered IEC '" + enteredIec + "' != provenance '" + provIec + "'",
        message: "Pilot entered IEC (" + enteredIec + ") does not match bound intake provenance (" + provIec + ")."
      });
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { studyType: p.routeKey || "thesis", title: p.studyTitle || "Pilot Identity Binding Check" });
    }
    return issues;
  }

  function checkCoverStatusWhenBlocked(coverText, isBlocked, context) {
    var txt = String(coverText || "");
    var issues = [];
    if (isBlocked) {
      if (/Status:\s*Ready\s+for\s+(?:Journal\s+)?Submission/i.test(txt)) {
        issues.push({
          severity: "P0",
          code: "cover_status_mismatch_when_blocked",
          detail: "cover letter states 'Status: Ready for Submission' on a blocked package",
          message: "Blocked package cover letter falsely claims 'Status: Ready for Journal Submission'."
        });
      }
      if (!/PREVIEW\s*-\s*SUBMISSION\s+BLOCKED/i.test(txt)) {
        issues.push({
          severity: "P0",
          code: "cover_status_mismatch_when_blocked",
          detail: "blocked cover letter is missing PREVIEW - SUBMISSION BLOCKED banner",
          message: "Blocked package cover letter is missing the page-1 'PREVIEW - SUBMISSION BLOCKED' banner."
        });
      }
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { title: "Cover Letter Status Check" });
    }
    return issues;
  }

  function checkBlockedEditorStatusFields(pkgOrText, isBlocked, context) {
    var issues = [];
    if (!isBlocked) return issues;
    var obj = (pkgOrText && typeof pkgOrText === "object") ? pkgOrText : { coverLetter: String(pkgOrText || "") };
    var fields = [
      { name: "coverLetter", text: String(obj.coverLetter || "") },
      { name: "declarations", text: String(obj.declarations || "") },
      { name: "checklistSummary", text: String(obj.checklistSummary || "") },
      { name: "manuscriptPdf", text: String(obj.manuscriptPdf || "") },
      { name: "coverPdf", text: String(obj.coverPdf || "") },
      { name: "checklistPdf", text: String(obj.checklistPdf || "") }
    ];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (!f.text) continue;
      if (/Status:\s*Ready\s+for\s+(?:Journal\s+)?Submission/i.test(f.text) ||
          /Submission\s+Status:\s*GREEN\b/i.test(f.text) ||
          /Readiness\s+Gate:\s*GREEN\b/i.test(f.text)) {
        issues.push({
          severity: "P0",
          code: "cover_status_mismatch_when_blocked",
          detail: f.name + " claims Ready/GREEN status on a blocked package",
          message: "Blocked package field '" + f.name + "' falsely claims Ready/GREEN status while submissionBlocked is true."
        });
      }
      if (f.name === "declarations" && /All\s+guided\s+intake,\s*ethics,\s*consent,\s*signing,\s*guidelines,\s*and\s*dataset\s+gates\s+verified/i.test(f.text)) {
        issues.push({
          severity: "P0",
          code: "blocked_declarations_all_verified_contradiction",
          detail: "declarations claims all gates verified on a blocked package",
          message: "Blocked package 'declarations' falsely claims all gates are verified while submissionBlocked is true."
        });
      }
      if (f.name === "checklistSummary" && /Journal\s+Limits\s+Check:\s*UNVERIFIED/i.test(f.text) && /Journal\s+Limits\s+Check:\s*VERIFIED_BY_USER_UPLOAD/i.test(f.text)) {
        issues.push({
          severity: "P0",
          code: "duplicate_checklist_limits_contradiction",
          detail: "checklistSummary has conflicting UNVERIFIED and VERIFIED_BY_USER_UPLOAD limits lines",
          message: "Package 'checklistSummary' contains contradictory UNVERIFIED and VERIFIED_BY_USER_UPLOAD Journal Limits Check lines."
        });
      }
      if ((f.name === "coverLetter" || f.name === "manuscriptPdf" || f.name === "coverPdf" || f.name === "checklistPdf") &&
          !/PREVIEW\s*-\s*SUBMISSION\s+BLOCKED/i.test(f.text)) {
        issues.push({
          severity: "P0",
          code: "red_manuscript_without_banner",
          detail: f.name + " is missing PREVIEW - SUBMISSION BLOCKED banner on a blocked package",
          message: "Blocked package '" + f.name + "' is missing the 'PREVIEW - SUBMISSION BLOCKED' banner."
        });
      }
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { title: "Blocked Package Status Consistency Check" });
    }
    return issues;
  }

  function checkSmokeTestLabelIntegrity(smokePkg, smokePdfText, context) {
    var issues = [];
    var pkg = smokePkg || {};
    var txt = String(smokePdfText || "");
    if (!pkg.isIdentitySyncSmokeTest || String(pkg.scope || "") !== "identity_sync_smoke_test_only") {
      issues.push({
        severity: "P0",
        code: "strip_smoke_test_label",
        detail: "smoke package missing isIdentitySyncSmokeTest=true or scope=identity_sync_smoke_test_only",
        message: "Identity-sync smoke test package is missing isIdentitySyncSmokeTest or scope metadata."
      });
    }
    if (!/IDENTITY_SYNC_SMOKE_TEST_ONLY/i.test(txt)) {
      issues.push({
        severity: "P0",
        code: "strip_smoke_test_label",
        detail: "smoke PDF missing IDENTITY_SYNC_SMOKE_TEST_ONLY label",
        message: "Identity-sync smoke test PDF is missing the explicit 'IDENTITY_SYNC_SMOKE_TEST_ONLY' label."
      });
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { title: "Identity-Sync Smoke Test Label Check" });
    }
    return issues;
  }

  function checkGenuinePathEvidence(genuineAttempt, boundPackage, context) {
    var g = genuineAttempt || {};
    var out = g.derivedOutcome || g;
    var pkg = boundPackage || null;
    var issues = [];
    var claimsGreen = String(out.readiness || "").toUpperCase() === "GREEN" && out.submissionBlocked === false;
    if (claimsGreen) {
      var pkgSha = String(out.finalPackageSha256 || g.finalPackageSha256 || "").trim();
      if (!/^[0-9a-f]{64}$/i.test(pkgSha) || !pkg || pkg.submissionBlocked || String(pkg.readiness || "").toUpperCase() === "RED" || pkg.qaSimulatedReadiness) {
        issues.push({
          severity: "P0",
          code: "unverified_genuine_claim",
          detail: "claims GREEN without a valid unblocked bound package SHA-256",
          message: "Genuine GREEN claim lacks a valid 64-hex bound package SHA-256 or points to a blocked/QA-simulated package."
        });
      }
      var signEvents = Array.isArray(g.perAuthorSigningEvents) ? g.perAuthorSigningEvents : [];
      var validSigners = {};
      var validEventCnt = 0;
      for (var i = 0; i < signEvents.length; i++) {
        var se = signEvents[i] || {};
        if (se.signer && se.signedAt && se.sessionId && !/qa_sim/i.test(String(se.sessionId))) {
          validSigners[String(se.signer)] = true;
          validEventCnt++;
        }
      }
      if (validEventCnt === 0 || Object.keys(validSigners).length === 0) {
        issues.push({
          severity: "P0",
          code: "unverified_genuine_claim",
          detail: "missing perAuthorSigningEvents with real non-QA sessionId and timestamps",
          message: "Genuine GREEN claim lacks per-author authenticated signing events with real session IDs and timestamps."
        });
      }
      var gStatus = String(g.guidelineStatus || "").toUpperCase();
      if (gStatus !== "VERIFIED" && gStatus !== "VERIFIED_BY_USER_UPLOAD") {
        issues.push({
          severity: "P0",
          code: "unverified_genuine_claim",
          detail: "guidelineStatus '" + gStatus + "' is not verified",
          message: "Genuine GREEN claim requires verified journal/university guideline limits (got '" + (gStatus || "UNVERIFIED") + "')."
        });
      }
      if (g.reusedQaStubInStep1) {
        issues.push({
          severity: "P0",
          code: "unverified_genuine_claim",
          detail: "reused QA stub guideline capture in step 1",
          message: "Genuine GREEN claim cannot reuse a QA-generated stub guideline capture from step 1."
        });
      }
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { title: "Genuine Path Evidence Check" });
    }
    return issues;
  }

  function scanOpenAlexClientKeyLeak(opts, context) {
    var o = opts || {};
    var issues = [];
    var parts = [
      String(o.manuscriptText || ""),
      String(o.coverLetterText || ""),
      String(o.checklistText || ""),
      String(o.clientFilesText || ""),
      o.searchExports ? JSON.stringify(o.searchExports) : "",
      o.srSearchLog ? JSON.stringify(o.srSearchLog) : ""
    ].join("\n");
    var hasLeak = /https?:\/\/api\.openalex\.org[^\s"'\x60]*[?&]api_key=[^\s"'\x60&]+/i.test(parts) ||
      /\bOPENALEX_API_KEY\s*[:=]\s*["']?[A-Za-z0-9_-]{6,}/i.test(parts) ||
      /\bOPENALEX_API_KEY\b/.test(String(o.clientFilesText || ""));
    if (hasLeak) {
      issues.push({
        severity: "P0",
        code: "OPENALEX_CLIENT_KEY_LEAK",
        detail: "client-side or exported artifact contains api_key= on api.openalex.org or OPENALEX_API_KEY",
        message: "OpenAlex API key or parameterized api_key= URL leaked into client or exported submission artifacts; keep OPENALEX_API_KEY strictly server-side."
      });
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { title: "OpenAlex Server-Side Key Hygiene Check" });
    }
    return issues;
  }

  function checkFullDualHumanScreeningCompleteness(screeningRecords, screeningProvenance, context) {
    var issues = [];
    var scr = Array.isArray(screeningRecords) ? screeningRecords : [];
    var prov = (screeningProvenance && typeof screeningProvenance === "object") ? screeningProvenance : {};
    var totalScreened = scr.length;
    var automationOnlyTaCount = 0;
    var dualHumanCount = 0;
    for (var i = 0; i < scr.length; i++) {
      var r = scr[i] || {};
      var sMode = String(r.screening_mode || "").toLowerCase();
      var r1Id = String(r.reviewer1_id || "");
      var r2Id = String(r.reviewer2_id || "");
      var ts1 = r.reviewer1_timestamp ? Date.parse(String(r.reviewer1_timestamp)) : NaN;
      var ts2 = r.reviewer2_timestamp ? Date.parse(String(r.reviewer2_timestamp)) : NaN;
      var isAutoRow = sMode === "automated_ta_prefilter_only_by_design" ||
        /automated|prefilter|rule/i.test(r1Id) ||
        /automated|prefilter|rule/i.test(r2Id) ||
        !isFinite(ts1) || !isFinite(ts2);
      if (isAutoRow) {
        automationOnlyTaCount++;
      } else if (r1Id && r2Id && isFinite(ts1) && isFinite(ts2)) {
        dualHumanCount++;
      }
    }
    var provMode = String(prov.provenanceMode || "");
    var isQaOrLoadOrUnauth = Boolean(
      prov.isAutomatedLoadTestProof === true ||
      prov.isFixtureScreening === true ||
      prov.isScriptedQaRun === true ||
      /QA_SIMULATED/i.test(provMode) ||
      !String(prov.authenticatedSessionId || "").trim()
    );
    if (isQaOrLoadOrUnauth) {
      issues.push({
        severity: "P0",
        code: "automated_load_test_cannot_lift_sr_red_cap",
        automationOnlyTaCount: automationOnlyTaCount,
        totalScreened: totalScreened,
        dualHumanCount: dualHumanCount,
        isQaOrUnauthenticated: true,
        isAutomatedLoadTestProof: Boolean(prov.isAutomatedLoadTestProof),
        productLimitCappedRed: true,
        liftsSrRedCap: false,
        message: "Screening provenance is an automated load test, QA-simulated run, or unauthenticated session; SR export stays capped RED (liftsSrRedCap=false)."
      });
    }
    var isQaOrUnauth = isQaOrLoadOrUnauth;
    if (automationOnlyTaCount > 0) {
      issues.push({
        severity: "P0",
        code: "automation_only_ta_exclusion_blocks_green",
        automationOnlyTaCount: automationOnlyTaCount,
        totalScreened: totalScreened,
        dualHumanCount: dualHumanCount,
        isQaOrUnauthenticated: isQaOrUnauth,
        productLimitCappedRed: true,
        message: "Systematic review screening contains " + automationOnlyTaCount + "/" + totalScreened + " automated-only TA exclusion rows (dual-human completed=" + dualHumanCount + "/" + totalScreened + "); PRISMA Item 8 disclosure does not unlock GREEN - SR export stays capped RED until all screened records undergo independent dual human screening in an authenticated session."
      });
    } else if (totalScreened > 0 && dualHumanCount < totalScreened) {
      issues.push({
        severity: "P0",
        code: "automation_only_ta_exclusion_blocks_green",
        automationOnlyTaCount: totalScreened - dualHumanCount,
        totalScreened: totalScreened,
        dualHumanCount: dualHumanCount,
        isQaOrUnauthenticated: isQaOrUnauth,
        productLimitCappedRed: true,
        message: "Systematic review dual human screening is incomplete (" + dualHumanCount + "/" + totalScreened + " covered); SR export stays capped RED until every screened record carries independent dual human reviewer timestamps."
      });
    }
    if (issues.length) {
      attachGuidedRecovery(issues, context || { studyType: "sr", title: "Systematic Review Screening Completeness" });
    }
    return issues;
  }

  SMD.gates = {
    checkCiPConsistency: checkCiPConsistency,
    checkEventPlausibility: checkEventPlausibility,
    checkCrossRenderNumbers: checkCrossRenderNumbers,
    checkMatchedDesign: checkMatchedDesign,
    checkTimelineConsistency: checkTimelineConsistency,
    checkDefinitionRegistry: checkDefinitionRegistry,
    scanPlaceholders: scanPlaceholders,
    checkAuthorIdentity: checkAuthorIdentity,
    checkArticleType: checkArticleType,
    checkClaimStrength: checkClaimStrength,
    scanSubmissionPdfBranding: scanSubmissionPdfBranding,
    checkTableCrossRefs: checkTableCrossRefs,
    checkTypographyLint: checkTypographyLint,
    checkStatisticalSanity: checkStatisticalSanity,
    checkDummyAttachments: checkDummyAttachments,
    inspectPdfBytes: inspectPdfBytes,
    validateUploadedDocument: validateUploadedDocument,
    scanManuscriptQaLanguage: scanManuscriptQaLanguage,
    scanUnresolvedTemplateVariables: scanUnresolvedTemplateVariables,
    deriveScreeningProvenance: deriveScreeningProvenance,
    checkScreeningProvenanceIntegrity: checkScreeningProvenanceIntegrity,
    checkRedPreviewBanner: checkRedPreviewBanner,
    checkScreeningScopeConsistency: checkScreeningScopeConsistency,
    checkScreeningCsvEventBinding: checkScreeningCsvEventBinding,
    checkGreenCrossArtefactConsistency: checkGreenCrossArtefactConsistency,
    checkEditorPackagePurity: checkEditorPackagePurity,
    checkExportedFolderCompleteness: checkExportedFolderCompleteness,
    checkSentinelLockEvidence: checkSentinelLockEvidence,
    checkChecklistPageRefs: checkChecklistPageRefs,
    checkPrismaRecordDerivation: checkPrismaRecordDerivation,
    checkProsperoVerificationLog: checkProsperoVerificationLog,
    checkSearchExportIntegrity: checkSearchExportIntegrity,
    checkDocumentDepth: checkDocumentDepth,
    checkCohortBalanceConsistency: checkCohortBalanceConsistency,
    checkIdentifierConsistency: checkIdentifierConsistency,
    checkIdentifierVerificationLog: checkIdentifierVerificationLog,
    checkPackageCompleteness: checkPackageCompleteness,
    checkPdfVsPackageReconciliation: checkPdfVsPackageReconciliation,
    buildGuidedRecovery: buildGuidedRecovery,
    attachGuidedRecovery: attachGuidedRecovery,
    checkGuidanceQuality: checkGuidanceQuality,
    checkCrossSectionalModelNarrativeConsistency: checkCrossSectionalModelNarrativeConsistency,
    checkEtdrsMappingConsistency: checkEtdrsMappingConsistency,
    checkFlowCountBinding: checkFlowCountBinding,
    checkPilotPackageConsistency: checkPilotPackageConsistency,
    checkPilotIdentityBinding: checkPilotIdentityBinding,
    checkCoverStatusWhenBlocked: checkCoverStatusWhenBlocked,
    checkBlockedEditorStatusFields: checkBlockedEditorStatusFields,
    checkSmokeTestLabelIntegrity: checkSmokeTestLabelIntegrity,
    checkGenuinePathEvidence: checkGenuinePathEvidence,
    scanOpenAlexClientKeyLeak: scanOpenAlexClientKeyLeak,
    checkFullDualHumanScreeningCompleteness: checkFullDualHumanScreeningCompleteness,
    VERIFIED_WALKTHROUGH_VIDEOS: VERIFIED_WALKTHROUGH_VIDEOS,
    evaluateManuscript: evaluateManuscript
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SMD.gates;
  }
})(typeof window !== "undefined" ? window : globalThis);
