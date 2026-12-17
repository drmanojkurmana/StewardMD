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
        if (o.requireDocumentDepth || o.enforceDepthGate) {
          issues = issues.concat(checkDocumentDepth(o.studyType || (man && man.studyType) || (o.isThesisMode ? "thesis" : ""), (man && man.sections) || o.sections, Array.isArray(o.references) ? o.references.length : o.refCount));
        }
        if (o.requirePrismaRecordDerivation || o.prismaCounts !== undefined || o.searchExports !== undefined || o.screeningRecords !== undefined) {
          issues = issues.concat(checkPrismaRecordDerivation(o.prismaCounts, o.searchExports, o.screeningRecords));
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
      institution: acMeta.institution || (o.meta && o.meta.institution) || "",
      pico: o.pico || proj.pico || null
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
    var recIdentified = 0;
    for (var ei = 0; ei < exps.length; ei++) {
      var ex = exps[ei] || {};
      if (!ex.fileName || !ex.fileSha256 || !Array.isArray(ex.records) || !ex.records.length) {
        issues.push({
          severity: "P0",
          code: "prisma_not_derived",
          database: String(ex.database || ("Export " + (ei + 1))),
          message: "Database search export for " + String(ex.database || ("Export " + (ei + 1))) + " lacks record rows or file SHA-256 hash."
        });
      } else {
        recIdentified += ex.records.length;
      }
    }
    var recScreened = scr.length;
    var dupRemoved = recIdentified - recScreened;
    if (dupRemoved < 0) {
      issues.push({
        severity: "P0",
        code: "prisma_not_derived",
        message: "Deduplicated screening record count (" + recScreened + ") exceeds total exported database records (" + recIdentified + ")."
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
    } else if (sectionsInput && totalWords > 0 && totalWords < 1600) {
      issues.push({
        severity: "P0",
        code: "manuscript_depth_insufficient",
        docType: dt,
        totalWords: totalWords,
        requiredWords: 1600,
        message: "Manuscript body depth (" + totalWords + " words) is below the 1,600-word journal submission floor."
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
    var titleTxt = String(ctx.title || "Your Research Study");
    var authorsTxt = String(ctx.authorsText || "Principal Investigator");
    var instTxt = String(ctx.institution || "Your Medical Institution");
    var picoObj = ctx.pico && typeof ctx.pico === "object" ? ctx.pico : {
      population: "Target clinical population defined in your study dataset",
      intervention: "Primary exposure or intervention evaluated in this study",
      comparator: "Standard care or unexposed comparator group",
      outcome: "Primary clinical outcome from your dataset"
    };
    var prefillCommon = {
      studyTitle: titleTxt,
      authors: authorsTxt,
      institution: instTxt,
      studyType: String(ctx.studyType || "Clinical Research"),
      pico: picoObj
    };
    if (ctx.prosperoId) prefillCommon.prosperoId = String(ctx.prosperoId);
    if (ctx.iecNumber) prefillCommon.iecNumber = String(ctx.iecNumber);

    var g = {
      code: code,
      plainEnglishWhat: String(it.message || "This item needs your confirmation or upload before journal submission."),
      plainEnglishWhy: "Journals desk-reject submissions or flag integrity concerns if required verification or formatting items are incomplete.",
      exactNextStep: "Open the highlighted ResearchMD step, review or update the entry, and tap Re-check Readiness.",
      inAppHelp: "ResearchMD pre-fills study title, authors, PICO summary, and standard compliance templates from your workspace so you never start from a blank screen.",
      prefilledFields: prefillCommon
    };

    if (/demo_submission_blocked/i.test(code)) {
      g.plainEnglishWhat = "You are currently exporting a Practice / Demo Project instead of your own original research manuscript.";
      g.plainEnglishWhy = "Demo projects use practice numbers and unverified sample identities. Journals treat submitting demo/worked-example data as fabrication.";
      g.exactNextStep = "Tap 'Make a copy for me' or start a new real project, replace author details with your own name/email/affiliation, attach your real IEC approval and patient consent PDF, and upload your CSV dataset.";
      g.inAppHelp = "Open ResearchMD -> Projects -> New Real Project (or Copy Tutorial to My Project) -> Follow Steps 1 to 5.";
      g.templateName = "Demo-to-Real Guided Conversion Checklist";
      g.exampleText = "Replace [DEMO AUTHOR] with your real name + ORCID + institutional email, attach IEC letter PDF + Consent PDF, and upload your own CSV file.";
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.declarations;
    } else if (/prospero/i.test(code) || /prospective_claim/i.test(code)) {
      g.plainEnglishWhat = "Your PROSPERO systematic review ID is missing, unverified on the live NIHR PROSPERO server, or still printed in the manuscript/checklist while unverified.";
      g.plainEnglishWhy = "Medical journal editors check PROSPERO IDs against crd.york.ac.uk. Printing an unverified ID or claiming prospective registration without a confirmed public record risks immediate desk rejection.";
      g.exactNextStep = "1) Double-check your CRD420... ID in your PROSPERO dashboard or confirmation email. 2) If registration is still pending/unverified, keep the ID only inside ResearchMD and export with 'protocol registration not independently verified'. 3) If you do not have a PROSPERO ID yet, click 'Register on PROSPERO Now' below using your pre-filled PICO protocol.";
      g.inAppHelp = "Open ResearchMD -> Protocol & Registration -> Copy pre-filled 22-item PROSPERO answers into crd.york.ac.uk, or switch Registration Status to 'Not yet independently verified'.";
      g.recheckPrompt = "Please verify your 14-character PROSPERO ID (format: CRD420YYYYNNNNNN) on crd.york.ac.uk/PROSPERO before including it in editor-facing files.";
      g.whereToFindId = "Sign in to https://www.crd.york.ac.uk/PROSPERO -> 'My Records' -> Published/Submitted Record header (starts with 'CRD420...').";
      g.iDontHaveOnePath = {
        label: "I don't have a PROSPERO ID yet - guide me step by step",
        registrationUrl: "https://www.crd.york.ac.uk/PROSPERO/",
        steps: [
          "1. Create a free account on https://www.crd.york.ac.uk/PROSPERO/ and search existing records to confirm no duplicate review exists.",
          "2. Click 'Register a Review' and choose 'Intervention/Systematic Review (Humans)'.",
          "3. Paste the pre-filled Title, PICO, Search Strategy, and Review Team details generated by ResearchMD.",
          "4. Save & submit before formal data extraction; once NIHR assigns CRD420..., enter it in ResearchMD for live registry verification."
        ]
      };
      g.templateName = "PROSPERO Pre-Filled Protocol Submission Sheet";
      g.exampleText = "Protocol status: Submitted/not independently verified (or PROSPERO registration number CRD420... once verified on crd.york.ac.uk).";
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.prospero;
    } else if (/orcid/i.test(code)) {
      g.plainEnglishWhat = "Corresponding or co-author ORCID iD is missing or not formatted as a valid 16-digit identifier.";
      g.plainEnglishWhy = "Most indexed medical journals require a valid ORCID iD for at least the corresponding author to authenticate authorship.";
      g.exactNextStep = "Enter your 16-digit ORCID (e.g., 0000-0002-1825-0097) in Step 1 (Authors), or create a free ORCID in 2 minutes using the guided link.";
      g.inAppHelp = "Open ResearchMD -> Authors & Affiliations -> ORCID iD field.";
      g.recheckPrompt = "Re-check your 16-digit ORCID number (four groups of 4 digits separated by hyphens: 0000-000X-XXXX-XXXX).";
      g.whereToFindId = "Sign in at https://orcid.org/my-orcid - your 16-digit ORCID iD is displayed at the top-left beneath your name.";
      g.iDontHaveOnePath = {
        label: "I don't have an ORCID iD - create one in 2 minutes",
        registrationUrl: "https://orcid.org/register",
        steps: [
          "1. Open https://orcid.org/register and enter your name and institutional + personal backup email.",
          "2. Set a password and choose 'Public' visibility so journal submission systems can read your profile.",
          "3. Verify your email address and copy your 16-digit ORCID back into ResearchMD."
        ]
      };
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.orcid;
    } else if (/ctri/i.test(code)) {
      g.plainEnglishWhat = "Clinical Trials Registry - India (CTRI) registration number is missing or unverified for an interventional/thesis study.";
      g.plainEnglishWhy = "NMC, DNB, and Indian medical journals require prospective CTRI registration prior to enrolling the first participant.";
      g.exactNextStep = "Enter your CTRI number (e.g., CTRI/2026/01/XXXXXX) or follow the step-by-step CTRI wizard pre-filled with your IEC and PICO details.";
      g.inAppHelp = "Open ResearchMD -> Trial Registration -> Paste CTRI/YYYY/MM/NNNNNN or download your pre-filled CTRI worksheet.";
      g.recheckPrompt = "Re-check your CTRI Reference Number (REF/...) or allotted CTRI Number (CTRI/YYYY/MM/XXXXXX) in your ctri.nic.in dashboard.";
      g.whereToFindId = "Log in at https://ctri.nic.in -> Registered Trials / Submitted Applications -> Registration No. column.";
      g.iDontHaveOnePath = {
        label: "I don't have a CTRI number yet - guide me step by step",
        registrationUrl: "https://ctri.nic.in",
        steps: [
          "1. Register a free applicant account at https://ctri.nic.in (or ask your institution's nodal officer).",
          "2. Attach your signed Institutional Ethics Committee (IEC) approval letter (required before CTRI submission).",
          "3. Copy ResearchMD's pre-filled Title, PI Contact, Inclusion/Exclusion Criteria, and Outcomes into Parts 1-4.",
          "4. Submit to receive your REF number immediately and your final CTRI/ number after ICMR review."
        ]
      };
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.ctri;
    } else if (/ethics|iec/i.test(code) || /dummy_attachment|invalid_upload/i.test(code)) {
      g.plainEnglishWhat = "Institutional Ethics Committee (IEC/IRB) approval number or signed approval letter PDF is missing, unreadable, or mismatched.";
      g.plainEnglishWhy = "Publishing human research without verified IEC/IRB clearance or an exemption/waiver letter violates the Declaration of Helsinki and causes automatic rejection.";
      g.exactNextStep = "Upload the real multi-page signed IEC approval PDF (or formal IEC waiver letter) and ensure the approval number matches what you typed in ResearchMD.";
      g.inAppHelp = "Open ResearchMD -> Ethics & Consent -> Upload PDF -> Verify preview shows real stamped/signed text.";
      g.recheckPrompt = "Verify the exact reference code on your signed IEC certificate (e.g., IEC/INST/YEAR/NUM) and re-upload the full scanned PDF (not an empty stub).";
      g.whereToFindId = "Top right or subject line of your signed Institutional Ethics Committee Approval Letter / Protocol Clearance Certificate.";
      g.iDontHaveOnePath = {
        label: "I need to obtain IEC approval or a formal waiver - guide me",
        registrationUrl: "https://ethics.ncdirindia.org/",
        steps: [
          "1. Download ResearchMD's pre-filled IEC Protocol Summary & Exemption/Waiver Request Template.",
          "2. For case reports/secondary data, ask your Member Secretary for a formal 'IEC Waiver / No-Objection Letter' on institutional letterhead.",
          "3. Submit to your Institutional Ethics Committee portal, receive the signed PDF with Reference No. + Date, and upload it in ResearchMD."
        ]
      };
      g.templateName = "IEC Submission Cover Letter & Retrospective Waiver Request Template";
      g.exampleText = "Approved by the Institutional Ethics Committee of " + instTxt + " (Ref: IEC/INST/2026/001, dated DD/MM/YYYY).";
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.iec;
    } else if (/consent/i.test(code)) {
      g.plainEnglishWhat = "Signed written informed patient consent documentation is missing, matches the wrong study/patient dates, or was not uploaded.";
      g.plainEnglishWhy = "COPE and ICMJE guidelines strictly forbid publishing identifiable clinical details or patient-level data without documented consent (or explicit public-data N/A for secondary systematic reviews).";
      g.exactNextStep = "Download the pre-filled Patient Information & Consent Form (English + regional script if applicable), obtain participant/next-of-kin signature, redact personal names/hospital MRNs from the scan, and upload the PDF.";
      g.inAppHelp = "Open ResearchMD -> Ethics & Consent -> Generate De-identified Consent Form.";
      g.recheckPrompt = "Confirm your uploaded Consent PDF names THIS exact study, matching intervention dates, and is signed.";
      g.whereToFindId = "Stored in your departmental research binder or scanned clinical consent folder (dated prior to enrolment/discharge).";
      g.iDontHaveOnePath = {
        label: "Generate my pre-filled Patient Consent Form right now",
        steps: [
          "1. Tap 'Download Pre-Filled Consent Form (English + Local Language)' in ResearchMD.",
          "2. Review the pre-filled study title, procedure, confidentiality assurance, and withdrawal rights with the patient/LAR.",
          "3. Collect signature + date, redact name/Aadhaar/MRN header before scanning, and upload the signed PDF."
        ]
      };
      g.templateName = "ICMJE / CARE Compliant De-Identified Patient Publication Consent Form";
      g.exampleText = "Written informed consent for anonymized clinical data and publication was obtained from the patient on DD/MM/YYYY.";
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.consent;
    } else if (/dataset|separation|stat|balance|search|sentinel|truncated|export|crossref|synthetic|prisma|identifier/i.test(code)) {
      g.plainEnglishWhat = "ResearchMD detected a mismatch or quality issue in your dataset, statistical model, or systematic literature search exports.";
      g.plainEnglishWhy = "Submitting inconsistent numbers, separated logistic models (OR > 50 or AUROC = 1.0), truncated search results, or unverified PMIDs causes peer-review failure or retraction.";
      g.exactNextStep = "Inspect the exact flagged metric or CSV export in ResearchMD, fix the outlier/typo or re-run the exhaustive search export, and have ResearchMD recompute all numbers automatically.";
      g.inAppHelp = "Open ResearchMD -> Data & Stats -> Check flagged rows, run automated sensitivity/search check, and verify green hash lock.";
      g.templateName = "Tidy Medical Research CSV Schema & Variable Dictionary Template";
      g.exampleText = "Row 1 = clean snake_case headers (id, arm, age, sex, event); numeric columns contain numbers only; missing cells left blank (never 'NA'/'-' mixed into numeric fields).";
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.dataset;
    } else {
      g.plainEnglishWhat = String(it.message || "One or more submission readiness checks failed.");
      g.plainEnglishWhy = "Editors and thesis examiners reject manuscripts containing draft placeholders, branding watermarks, wrong page references, or missing declarations.";
      g.exactNextStep = "Review the message details, update the corresponding step in ResearchMD (Authors, Declarations, Checklist, or Package Export), and re-run Export Readiness.";
      g.inAppHelp = "Open ResearchMD -> Submission Readiness -> Follow highlighted quick-fix button next to each red item.";
      g.templateName = "ICMJE Author, Funding, Competing Interests & Cover Letter Declaration Template";
      g.exampleText = "Funding: None. Competing interests: The authors declare no competing interests. Ethics & Consent: Approved (Ref No., Date) with written informed consent obtained.";
      g.walkthroughVideo = VERIFIED_WALKTHROUGH_VIDEOS.declarations;
    }
    return g;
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
    VERIFIED_WALKTHROUGH_VIDEOS: VERIFIED_WALKTHROUGH_VIDEOS,
    evaluateManuscript: evaluateManuscript
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SMD.gates;
  }
})(typeof window !== "undefined" ? window : globalThis);
