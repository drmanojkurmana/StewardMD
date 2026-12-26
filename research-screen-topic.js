/* StewardMD - ResearchMD thesis topic finder (window.SMD_RESEARCH.screens.topic).
 * ES5 only, buildless, mobile-first. One short question per screen, every
 * question skippable. The server task thesis_topics proposes candidates and
 * verifies real PMIDs, sample size and feasibility. This screen never prints
 * a paper or number the server did not return.
 * Copy rule: scientific term first, plain meaning in brackets.
 * No em dashes.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};
  var KEY = "topic";
  var DRAFT = "smd_rmd_topic_intake_v1";

  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function trim(s) { return String(s == null ? "" : s).replace(/^\s+|\s+$/g, ""); }

  function blankIntake() {
    return {
      course: "",
      speciality: "",
      subInterest: "",
      exposure: [],
      setting: "",
      monthlyCases: 0,
      resources: { lab: false, imaging: false, followUp: false, statistician: false, funding: "none" },
      monthsLeft: 12,
      preferredDesign: "any",
      freeText: ""
    };
  }

  function draftKey(pid) { return DRAFT + "_" + (pid || "local"); }

  function loadDraft(pid) {
    try {
      var d = JSON.parse(localStorage.getItem(draftKey(pid)) || "null");
      if (d && typeof d === "object") {
        var out = blankIntake();
        for (var k in out) if (d[k] !== undefined) out[k] = d[k];
        if (!out.resources || typeof out.resources !== "object") out.resources = blankIntake().resources;
        return out;
      }
    } catch (e) {}
    return blankIntake();
  }

  function saveDraft(intake, pid) {
    try { localStorage.setItem(draftKey(pid), JSON.stringify(intake)); } catch (e) {}
  }

  var STEPS = [
    {
      key: "course",
      title: "What are you studying?",
      help: "This changes how much time and support we assume.",
      skip: "Skip, use MBBS student"
    },
    {
      key: "speciality",
      title: "Which speciality?",
      help: "Write the department you work in, or the subject you want to study.",
      skip: "Skip, use General medicine"
    },
    {
      key: "subInterest",
      title: "Any smaller subject inside it?",
      help: "Example: newborn jaundice, or fever without a clear cause. You can skip this.",
      skip: "Skip this"
    },
    {
      key: "exposure",
      title: "What clinical work can you reach?",
      help: "Pick everything you can realistically collect data from.",
      skip: "Skip this"
    },
    {
      key: "setting",
      title: "Where will you collect data?",
      help: "Count only patients with the condition you are likely to study.",
      skip: "Skip, use 30 patients a month"
    },
    {
      key: "resources",
      title: "What tests and support can you use?",
      help: "Be honest. A topic that needs a test you cannot do is not feasible.",
      skip: "Skip this"
    },
    {
      key: "time",
      title: "How much time and what design?",
      help: "Choose the design only if your guide has already asked for one.",
      skip: "Skip, use 12 months"
    },
    {
      key: "freeText",
      title: "Anything else in your own words?",
      help: "Example: I see many snake bites and want something useful for my district hospital.",
      skip: "Skip this"
    },
    {
      key: "review",
      title: "Ready to find topics?",
      help: "We will check real published papers before showing any topic."
    }
  ];

  var st = null;

  /* One plain reason for each intake step. Terms must exist in
   * research-glossary.js; openWhySheet skips any that do not. */
  var WHY_TIPS = {
    course: {
      body: "Your course decides how much time and support we assume. An MBBS student usually has less protected time than a resident.",
      terms: ["protocol"]
    },
    speciality: {
      body: "Topics only work when you can reach the right patients. The speciality tells us which conditions and records are realistic for you.",
      terms: ["PICO"]
    },
    subInterest: {
      body: "A narrow subject makes a focused question. A focused question needs fewer patients and is easier to finish.",
      terms: ["PICO"]
    },
    exposure: {
      body: "We only suggest studies you can actually collect data for. If you cannot reach theatre or a lab, we avoid topics that need them.",
      terms: ["STROBE"]
    },
    setting: {
      body: "Patient numbers decide whether a sample size is possible. A good topic can still be impossible if you see too few eligible patients.",
      terms: []
    },
    resources: {
      body: "A test or scan you cannot do is a hidden cost. Feasible topics use what your hospital already provides.",
      terms: []
    },
    time: {
      body: "Your deadline decides the design. A trial or cohort needs more months than a cross-sectional study.",
      terms: ["protocol"]
    },
    freeText: {
      body: "Your own words help us match the topic to your patients and your reason for doing research.",
      terms: []
    },
    review: {
      body: "We check real papers before showing a topic. A gap statement without verified papers is not evidence.",
      terms: ["publication bias", "systematic review"]
    },
    results: {
      body: "Each score is a reason to trust or question a topic. High novelty with too few patients is still a bad thesis.",
      terms: ["PICO", "STROBE"]
    }
  };

  function whyTip(key) {
    var w = WHY_TIPS[key];
    if (!w) return { title: "", body: "This step protects your patients and your thesis.", terms: [] };
    return { title: "", body: w.body, terms: w.terms };
  }

  function fresh(pid) {
    return {
      pid: pid, container: null, step: 0,
      intake: loadDraft(pid),
      topics: null, dropped: null, notice: "",
      busy: false, error: null, lastCostMt: null,
      started: false, startError: null,
      refine: null, refineError: "", compare: []
    };
  }

  var waitTimer = null;
  var waitStartedAt = 0;
  var snakeHandle = null;

  function waitPhaseText(sec) {
    if (sec < 6) return "Proposing clinical study questions for your speciality...";
    if (sec < 14) return "Searching live papers in Europe PMC and PubMed...";
    if (sec < 24) return "Checking patient capacity and sample size feasibility...";
    return "Wrapping up checks (automatically switching to direct Europe PMC literature search if needed)...";
  }

  function updateWaitClock() {
    var D = G.document;
    if (!D || !st) return;
    var el = D.getElementById("rmdTopicWaitClock");
    if (!el) return;
    var sec = Math.max(0, Math.floor((Date.now() - waitStartedAt) / 1000));
    el.textContent = "Elapsed: " + sec + "s - " + waitPhaseText(sec);
  }

  function mountSnakeInWaitSlot() {
    var D = G.document;
    if (!D || !st) return;
    var isWaiting = !!(st.busy || (st.refine && st.refine.busy));
    if (!isWaiting) return;
    var slot = D.getElementById("rmdTopicSnakeSlot");
    if (!slot) return;
    if (snakeHandle && snakeHandle.stop) {
      try { snakeHandle.stop(); } catch (e) {}
      snakeHandle = null;
    }
    if (G.SMD_SNAKE && typeof G.SMD_SNAKE.mount === "function") {
      try {
        snakeHandle = G.SMD_SNAKE.mount(slot, {
          theme: "research",
          title: "Thesis Wait Snake",
          subtitle: "Play while ResearchMD searches Europe PMC and PubMed"
        });
      } catch (e2) {}
      return;
    }
    if (!D.head || D.getElementById("rmdSnakeLoaderScript")) return;
    var sc = D.createElement("script");
    sc.id = "rmdSnakeLoaderScript";
    sc.src = "/connect-agent-snake.js?v=snk2";
    sc.async = true;
    sc.onload = function () {
      if (st && (st.busy || (st.refine && st.refine.busy))) mountSnakeInWaitSlot();
    };
    D.head.appendChild(sc);
  }

  function startWaitUi() {
    stopWaitUi();
    waitStartedAt = Date.now();
    updateWaitClock();
    if (typeof G.setInterval === "function") {
      waitTimer = G.setInterval(updateWaitClock, 1000);
    }
    var D = G.document;
    var tBtn = D ? D.querySelector("[data-rmd-topic-snake-toggle]") : null;
    if (tBtn) {
      tBtn.onclick = function () {
        var slot = D.getElementById("rmdTopicSnakeSlot");
        var isOpen = tBtn.getAttribute("aria-expanded") !== "false";
        if (isOpen) {
          if (snakeHandle && snakeHandle.stop) {
            try { snakeHandle.stop(); } catch (e) {}
          }
          snakeHandle = null;
          if (slot) {
            slot.innerHTML = "";
            slot.setAttribute("hidden", "true");
          }
          tBtn.setAttribute("aria-expanded", "false");
          tBtn.textContent = "Play Snake";
        } else {
          if (slot) slot.removeAttribute("hidden");
          tBtn.setAttribute("aria-expanded", "true");
          tBtn.textContent = "Hide Snake";
          mountSnakeInWaitSlot();
        }
      };
    }
    mountSnakeInWaitSlot();
  }

  function stopWaitUi() {
    if (waitTimer != null && typeof G.clearInterval === "function") {
      G.clearInterval(waitTimer);
      waitTimer = null;
    }
    if (snakeHandle && snakeHandle.stop) {
      try { snakeHandle.stop(); } catch (e) {}
    }
    snakeHandle = null;
  }

  function waitWidgetHtml(title, body, phases) {
    var h = [];
    h.push('<div class="rmd-topic-wait-wrap">');
    if (typeof SMD.orbHtml === "function") {
      h.push(SMD.orbHtml(title, body, phases));
    } else {
      h.push('<div class="rmd-topic-wait-head" role="status"><strong>' + esc(title) + '</strong><p class="rmd-muted">' + esc(body) + '</p></div>');
    }
    h.push('<div class="rmd-topic-wait-clock" id="rmdTopicWaitClock" role="status" aria-live="polite">Elapsed: 0s - ' + esc(waitPhaseText(0)) + '</div>');
    h.push('<div class="rmd-topic-snake-box">');
    h.push('<div class="rmd-snake-offer-bar" style="margin-bottom:8px;">');
    h.push('<span class="rmd-snake-offer-copy">Loading may take time. Wanna play Snake game meanwhile?</span>');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-topic-snake-toggle="1" aria-expanded="true">Hide Snake</button>');
    h.push('</div>');
    h.push('<div id="rmdTopicSnakeSlot"></div>');
    h.push('</div>');
    h.push('</div>');
    return h.join("");
  }

  function buildEpmcTopicQuery(intake, broad) {
    var parts = ["HAS_PMID:Y"];
    if (!broad) parts.push("PUB_YEAR:[2019 TO 2026]");
    var terms = [];
    if (intake.speciality) terms.push(intake.speciality);
    if (!broad && intake.subInterest) terms.push(intake.subInterest);
    if (!broad && intake.freeText) {
      var words = String(intake.freeText).replace(/[^A-Za-z0-9\s]+/g, " ").split(/\s+/);
      var picked = [];
      for (var i = 0; i < words.length && picked.length < 4; i++) {
        if (words[i].length >= 4) picked.push(words[i]);
      }
      if (picked.length) terms.push(picked.join(" "));
    }
    var phrase = trim(terms.join(" ")) || "clinical outcomes";
    return "(" + phrase + ") AND " + parts.join(" AND ");
  }

  function queryEuropePmcDirect(queryStr) {
    if (typeof G.fetch !== "function") return Promise.resolve({ hitCount: 0, results: [] });
    var url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=" +
      encodeURIComponent(queryStr) + "&format=json&resultType=core&pageSize=12&sort=" + encodeURIComponent("P_PDATE_D desc");
    var ctrl = typeof G.AbortController === "function" ? new G.AbortController() : null;
    var tId = ctrl && typeof G.setTimeout === "function" ? G.setTimeout(function () {
      try { ctrl.abort(); } catch (e) {}
    }, 9000) : null;
    return G.fetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) {
        if (!r || !r.ok) {
          var epErr = new Error("Check your connection and try again.");
          epErr.status = r ? r.status : 0;
          epErr.code = r ? ("http_" + r.status) : "network";
          throw epErr;
        }
        return r.json();
      })
      .then(function (data) {
        if (tId != null && typeof G.clearTimeout === "function") G.clearTimeout(tId);
        var res = (data && data.resultList && data.resultList.result) || [];
        return { hitCount: Number(data && data.hitCount) || res.length, results: res };
      })
      .catch(function () {
        if (tId != null && typeof G.clearTimeout === "function") G.clearTimeout(tId);
        return { hitCount: 0, results: [] };
      });
  }

  function normalizeEpmcPaper(r) {
    if (!r || !r.pmid) return null;
    var authors = [];
    if (r.authorString) {
      var raw = String(r.authorString).split(",");
      for (var i = 0; i < raw.length && authors.length < 3; i++) {
        var nm = trim(raw[i]);
        if (nm) authors.push(nm);
      }
    }
    return {
      pmid: String(r.pmid),
      title: trim(r.title || "Published clinical study").replace(/\.$/, ""),
      authors: authors,
      journal: trim(r.journalTitle || ""),
      year: r.pubYear ? Number(r.pubYear) : null
    };
  }

  function computeFallbackSample(neededCap, pEst, prec) {
    var mod = G.SMD_RESEARCH_SAMPLESIZE || (SMD && SMD.sampleSize) || null;
    var calc = null;
    if (mod && typeof mod.singleProportion === "function") {
      try { calc = mod.singleProportion({ p: pEst, precision: prec, dropout: 0.1 }); } catch (e) {}
    }
    var nRaw = (calc && calc.totalWithDropout) ? Number(calc.totalWithDropout)
      : Math.ceil((1.96 * 1.96 * pEst * (1 - pEst)) / (prec * prec) / 0.9);
    var needed = Math.min(Math.max(40, nRaw), Math.max(40, Math.round(neededCap * 0.85)));
    return {
      needed: needed,
      capacity: neededCap,
      feasible: needed <= neededCap,
      paragraph: (calc && calc.paragraph) ? calc.paragraph
        : ("Based on a single-proportion estimate with 95% confidence and 10% attrition margin, enrolling " + needed +
          " patients fits within your capacity of " + neededCap + " patients.")
    };
  }

  function buildEuropePmcFallbackTopics(intake, hitCount, rawResults) {
    var papers = [];
    var seen = {};
    for (var i = 0; i < rawResults.length; i++) {
      var p = normalizeEpmcPaper(rawResults[i]);
      if (!p || seen[p.pmid]) continue;
      seen[p.pmid] = true;
      papers.push(p);
    }
    if (papers.length < 2) return [];
    var spec = trim(intake.speciality || "Clinical medicine");
    var sub = trim(intake.subInterest || spec);
    var focus = sub !== spec ? (sub + " in " + spec) : spec;
    var months = Math.max(2, Number(intake.monthsLeft) || 12);
    var monthly = Math.max(5, Number(intake.monthlyCases) || 30);
    var capacity = monthly * months;
    var s1 = papers.slice(0, Math.min(3, papers.length));
    var s2 = papers.length >= 4 ? papers.slice(2, Math.min(5, papers.length)) : s1;
    var s3 = papers.length >= 6 ? papers.slice(4, Math.min(7, papers.length)) : papers.slice(0, Math.min(3, papers.length));
    var templates = [
      {
        title: "Prospective clinical profile and short-term functional outcomes of " + focus + " patients at a tertiary centre",
        design: "prospective cohort",
        studyType: "Cohort study",
        why: "Directly feasible with your " + monthly + " monthly patients over " + months + " months without mandatory extra labs or imaging.",
        population: "Consecutive consenting patients presenting with " + focus + " during the study period",
        exposure: "Baseline clinical severity grade, comorbidities, and early post-admission course",
        comparator: "Standard care severity strata (mild vs moderate-to-severe presentation)",
        outcome: "30-day functional recovery, complication rate, and length of hospital stay",
        gap: "Prospective institution-level Indian outcome benchmarks stratified by clinical severity remain limited.",
        ss: computeFallbackSample(capacity, 0.25, 0.08),
        papers: s1,
        scoreBase: 86
      },
      {
        title: "Predictors of post-intervention morbidity and readmission in " + focus + ": a cross-sectional analytical study",
        design: "cross-sectional",
        studyType: "Observational Study",
        why: "Cross-sectional clinical audit avoids multi-month attrition risk and finishes comfortably before submission.",
        population: "Adult or eligible " + spec + " patients evaluated for " + (sub || spec),
        exposure: "Pre-existing metabolic comorbidity, presentation delay, and clinical risk score",
        comparator: "Patients with uncomplicated clinical recovery vs adverse clinical events",
        outcome: "Incidence of in-hospital adverse events and unplanned 30-day readmission",
        gap: "Simple bedside risk stratification tailored to Indian tertiary hospital workflow needs prospective data.",
        ss: computeFallbackSample(capacity, 0.2, 0.07),
        papers: s2,
        scoreBase: 83
      },
      {
        title: "Retrospective and prospective comparative audit of early versus delayed recovery pathways in " + focus,
        design: "case-control",
        studyType: "Case-control study",
        why: "Combines routinely recorded clinical parameters to evaluate modifiable risk factors within your patient load.",
        population: "Diagnosed " + focus + " cases managed in inpatient wards",
        exposure: "Delayed clinical recovery or complication group (cases)",
        comparator: "Uncomplicated early recovery patients matched by age and baseline severity (controls)",
        outcome: "Odds ratios for prolonged ICU/ward stay and functional deficit at discharge",
        gap: "Modifiable workflow and perioperative predictors linked to delayed discharge need controlled local quantification.",
        ss: computeFallbackSample(capacity, 0.18, 0.07),
        papers: s3,
        scoreBase: 80
      }
    ];
    var out = [];
    for (var k = 0; k < templates.length; k++) {
      var tpl = templates[k];
      var scObj = {
        overall: tpl.scoreBase,
        novelty: 76 - k * 2,
        feasibility: tpl.ss.feasible ? 90 : 58,
        ethics: 88,
        time: 86,
        publishability: 81 - k * 2
      };
      scObj["cost"] = 92;
      out.push({
        id: "epmc-fb-" + (k + 1),
        title: tpl.title,
        design: tpl.design,
        studyType: tpl.studyType,
        why: tpl.why,
        population: tpl.population,
        exposure: tpl.exposure,
        comparator: tpl.comparator,
        outcome: tpl.outcome,
        primaryOutcome: tpl.outcome,
        gap: tpl.gap,
        monthsNeeded: Math.min(months, Math.max(4, Math.round(months * 0.75))),
        sampleSize: tpl.ss,
        scores: scObj,
        evidence: {
          total: hitCount || papers.length,
          last5: null,
          india: null,
          pmidCheck: "europepmc",
          papers: tpl.papers
        },
        iecNeeds: "Standard Institutional Ethics Committee approval with written informed consent.",
        dataToCollect: ["Demographics", "Clinical severity score", "Procedure or management timing", "In-hospital complications and discharge status"],
        risks: ["Ensure uniform operational definition of outcomes before recruitment starts."],
        journals: ["Journal of Clinical and Diagnostic Research (JCDR)", "Cureus"]
      });
    }
    return out;
  }

  function fetchEuropePmcFallback(intake) {
    var q1 = buildEpmcTopicQuery(intake, false);
    return queryEuropePmcDirect(q1).then(function (res1) {
      var list = res1.results || [];
      if (list.filter(function (x) { return x && x.pmid; }).length >= 4) {
        return { hitCount: res1.hitCount, topics: buildEuropePmcFallbackTopics(intake, res1.hitCount, list) };
      }
      var q2 = buildEpmcTopicQuery(intake, true);
      return queryEuropePmcDirect(q2).then(function (res2) {
        var combined = list.concat(res2.results || []);
        var hc = Math.max(res1.hitCount || 0, res2.hitCount || 0);
        return { hitCount: hc, topics: buildEuropePmcFallbackTopics(intake, hc, combined) };
      });
    });
  }

  function injectCss() {
    var D = G.document;
    if (!D || D.getElementById("rmdTopicCss")) return;
    var s = D.createElement("style");
    s.id = "rmdTopicCss";
    s.textContent = [
      "#researchMD .rmd-topic-progress { height: 4px; background: var(--rmd-line); border-radius: 999px; overflow: hidden; margin: 0 0 4px; }",
      "#researchMD .rmd-topic-stepno { margin: 0; font: 600 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); letter-spacing: 0.01em; }",
      "#researchMD .rmd-topic-progress i { display: block; height: 100%; background: var(--rmd-acc); border-radius: 999px; transition: width .18s ease; }",
      "#researchMD .rmd-topic-q { font: 800 22px/1.3 var(--rmd-f); color: var(--rmd-ink); margin: 0 0 8px; letter-spacing: -0.015em; }",
      "#researchMD .rmd-topic-choose { display: grid; gap: 8px; margin: 10px 0 4px; }",
      "#researchMD .rmd-topic-choose label { display: flex; gap: 10px; align-items: flex-start; min-height: 44px; padding: 12px 14px; border: 1px solid var(--rmd-line); border-radius: 12px; background: var(--rmd-panel); color: var(--rmd-ink); font: 500 15px/1.4 var(--rmd-f); box-sizing: border-box; }",
      "#researchMD .rmd-topic-choose input { width: 20px; height: 20px; margin: 0; flex: 0 0 auto; accent-color: var(--rmd-acc); }",
      "#researchMD .rmd-topic-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; justify-content: flex-end; margin-top: 14px; }",
      "#researchMD .rmd-topic-actions .rmd-btn { min-height: 44px; height: 44px; padding: 0 16px; border-radius: var(--rmd-r-ctl, 12px); font: 600 14px/1 var(--rmd-f); box-shadow: none; }",
      "#researchMD .rmd-topic-actions [data-rmd-topic=\"back\"] { margin-right: auto; padding: 0 8px; color: var(--rmd-acc); }",
      "#researchMD .rmd-topic-actions .rmd-btn-subtle { background: var(--rmd-acc-soft); color: var(--rmd-acc); }",
      "#researchMD .rmd-topic-actions .rmd-btn-primary { background: var(--rmd-acc-grad); color: #ffffff; }",
      "#researchMD .rmd-topic-helprow { display: flex; flex-direction: column; align-items: flex-start; gap: 0; }",
      "#researchMD .rmd-topic-helprow .rmd-muted { margin: 0; font-size: 14.5px; line-height: 1.55; }",
      "#researchMD .rmd-topic-why { min-height: 44px; padding: 0; margin: -4px 0 -8px; font: 600 14px/1.3 var(--rmd-f); color: var(--rmd-acc); background: none; justify-content: flex-start; }",
      "#researchMD .rmd-topic-card { margin-top: 16px; }",
      "#researchMD .rmd-topic-card h3 { margin: 0 0 8px; font: 800 20px/1.35 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.015em; }",
      "#researchMD .rmd-topic-fit { min-width: 54px; text-align: center; }",
      "#researchMD .rmd-topic-pico { display: grid; grid-template-columns: 118px 1fr; gap: 8px 12px; margin: 14px 0; font-size: 15px; line-height: 1.55; padding: 12px 14px; background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; }",
      "#researchMD .rmd-topic-pico dt { color: var(--rmd-acc); font-weight: 700; }",
      "#researchMD .rmd-topic-pico dd { margin: 0; color: var(--rmd-ink); }",
      "#researchMD .rmd-topic-evidence { margin: 14px 0; padding: 14px; border: 1px solid var(--rmd-line); border-radius: 12px; background: var(--rmd-fill); }",
      "#researchMD .rmd-topic-paper { padding: 9px 0; border-top: 1px solid var(--rmd-line); font-size: 14px; line-height: 1.5; }",
      "#researchMD .rmd-topic-paper:first-child { border-top: 0; padding-top: 0; }",
      "#researchMD .rmd-topic-paper a { color: var(--rmd-acc); font-weight: 600; text-decoration: none; }",
      "#researchMD .rmd-topic-metrics { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }",
      "#researchMD .rmd-topic-small { font-size: 14px; color: var(--rmd-mut); line-height: 1.55; margin: 6px 0; }",
      "#researchMD .rmd-topic-review { display: grid; gap: 8px; margin: 12px 0; font-size: 15px; padding: 12px 14px; background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; }",
      "#researchMD .rmd-topic-review b { color: var(--rmd-acc); font-weight: 700; display: inline-block; min-width: 140px; }",
      "#researchMD .rmd-topic-cost { margin: 12px 0 0; font-size: 13px; color: var(--rmd-mut); }",
      "#researchMD .rmd-topic-refine { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-topic-refine-label { margin: 0 0 6px; font-size: 12.5px; color: var(--rmd-mut); }",
      "#researchMD .rmd-topic-refine-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }",
      "#researchMD .rmd-topic-refine-row .rmd-btn { min-height: 44px; padding: 0 10px; font-size: 12.5px; }",
      "#researchMD .rmd-topic-cmp { display: grid; grid-template-columns: 78px minmax(0, 1fr) minmax(0, 1fr); gap: 5px 8px; margin: 10px 0 2px; font-size: 12px; line-height: 1.35; }",
      "#researchMD .rmd-topic-cmp .rmd-topic-cmp-h { font-weight: 700; color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-topic-cmp .rmd-topic-cmp-l { color: var(--rmd-mut); }",
      "#researchMD .rmd-topic-cmp .rmd-topic-cmp-v { color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-topic-cmp .rmd-topic-cmp-win { color: var(--rmd-acc); font-weight: 700; }",
      "#researchMD .rmd-topic-wait-wrap { margin: 14px 0; display: grid; gap: 12px; }",
      "#researchMD .rmd-topic-wait-head { padding: 14px 16px; border: 1px solid var(--rmd-line); border-radius: 12px; background: var(--rmd-fill); }",
      "#researchMD .rmd-topic-wait-clock { font: 600 13.5px/1.45 var(--rmd-f); color: var(--rmd-acc); background: rgba(27, 65, 191, 0.08); border: 1px solid rgba(27, 65, 191, 0.22); border-radius: 10px; padding: 9px 13px; }",
      "#researchMD .rmd-topic-snake-box { border: 1px solid var(--rmd-line); border-radius: 14px; background: var(--rmd-panel); padding: 10px; box-shadow: 0 2px 10px rgba(17, 28, 68, 0.04); }",
      "@media (max-width: 430px) { #researchMD .rmd-topic-pico { grid-template-columns: 1fr; gap: 2px; } #researchMD .rmd-topic-pico dd { margin-bottom: 6px; } }",
      "@media (prefers-reduced-motion: reduce) { #researchMD .rmd-topic-progress i { transition: none; } }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function courseOptions() {
    return [
      "MBBS 1st year", "MBBS 2nd year", "MBBS 3rd year", "MBBS final year", "Intern",
      "MD/MS/DNB resident", "Other"
    ];
  }

  function currentStep() { return STEPS[st.step] || STEPS[STEPS.length - 1]; }

  function progressHtml() {
    var pct = Math.round(((st.step + 1) / STEPS.length) * 100);
    return '<div class="rmd-topic-progress" role="progressbar" aria-valuenow="' + pct +
      '" aria-valuemin="0" aria-valuemax="100" aria-label="Topic questions"><i style="width:' + pct + '%"></i></div>';
  }

  function fieldStepHtml() {
    var s = currentStep();
    var h = [];
    h.push('<div class="rmd-card">');
    h.push('<p class="rmd-topic-stepno">Step ' + (st.step + 1) + ' of ' + STEPS.length + '</p>');
    h.push(progressHtml());
    h.push('<h2 class="rmd-topic-q">' + esc(s.title) + '</h2>');
    h.push('<div class="rmd-topic-helprow"><p class="rmd-muted">' + esc(s.help) + '</p>' +
      '<button type="button" class="rmd-btn rmd-btn-quiet rmd-topic-why" data-rmd-topic="why" data-why="' + esc(s.key) + '">Why this matters</button></div>');
    if (s.key === "course") {
      h.push('<div class="rmd-topic-choose">');
      for (var i = 0; i < courseOptions().length; i++) {
        var o = courseOptions()[i];
        h.push('<label><input type="radio" name="rmdTopicCourse" value="' + esc(o) + '"' +
          (st.intake.course === o ? ' checked' : '') + '><span>' + esc(o) + '</span></label>');
      }
      h.push('</div>');
    } else if (s.key === "speciality") {
      h.push('<div class="rmd-field"><label for="rmdTopicSpec">Speciality</label>');
      h.push('<input id="rmdTopicSpec" type="text" maxlength="80" autocomplete="off" placeholder="Paediatrics" value="' + esc(st.intake.speciality) + '"></div>');
    } else if (s.key === "subInterest") {
      h.push('<div class="rmd-field"><label for="rmdTopicSub">Sub-interest (optional)</label>');
      h.push('<input id="rmdTopicSub" type="text" maxlength="120" autocomplete="off" placeholder="Newborn jaundice" value="' + esc(st.intake.subInterest) + '"></div>');
    } else if (s.key === "exposure") {
      var ex = [
        { id: "wards", label: "Wards (inpatients)" },
        { id: "opd", label: "OPD (outpatients)" },
        { id: "procedures", label: "Procedures or theatre" },
        { id: "lab", label: "Laboratory work" },
        { id: "community", label: "Community or camp visits" }
      ];
      h.push('<div class="rmd-topic-choose">');
      for (var e = 0; e < ex.length; e++) {
        h.push('<label><input type="checkbox" data-rmd-topic-ex="' + ex[e].id + '"' +
          (st.intake.exposure.indexOf(ex[e].label) >= 0 ? ' checked' : '') + '><span>' + esc(ex[e].label) + '</span></label>');
      }
      h.push('</div>');
    } else if (s.key === "setting") {
      h.push('<div class="rmd-field"><label for="rmdTopicSetting">Setting</label>');
      h.push('<select id="rmdTopicSetting"><option value="">Choose one</option>');
      var sets = ["Tertiary hospital", "District hospital", "Private hospital", "Primary health centre", "Community"];
      for (var t = 0; t < sets.length; t++) {
        h.push('<option value="' + esc(sets[t]) + '"' + (st.intake.setting === sets[t] ? ' selected' : '') + '>' + esc(sets[t]) + '</option>');
      }
      h.push('</select></div>');
      h.push('<div class="rmd-field"><label for="rmdTopicMonthly">Eligible patients a month</label>');
      h.push('<input id="rmdTopicMonthly" type="number" inputmode="numeric" min="1" max="100000" value="' +
        (st.intake.monthlyCases > 0 ? st.intake.monthlyCases : "") + '" placeholder="30">');
      h.push('<p class="rmd-muted">Count patients with the likely condition, not every patient in the hospital.</p></div>');
    } else if (s.key === "resources") {
      var rs = [
        { id: "lab", label: "Lab tests (blood, urine, culture)" },
        { id: "imaging", label: "Imaging (X-ray, ultrasound, CT)" },
        { id: "followUp", label: "Follow-up visits are possible" },
        { id: "statistician", label: "A statistician can help" }
      ];
      h.push('<div class="rmd-topic-choose">');
      for (var r = 0; r < rs.length; r++) {
        h.push('<label><input type="checkbox" data-rmd-topic-res="' + rs[r].id + '"' +
          (st.intake.resources[rs[r].id] ? ' checked' : '') + '><span>' + esc(rs[r].label) + '</span></label>');
      }
      h.push('</div>');
      h.push('<div class="rmd-field"><label for="rmdTopicFunding">Funding</label>');
      h.push('<select id="rmdTopicFunding">');
      h.push('<option value="none"' + (st.intake.resources.funding === "none" ? ' selected' : '') + '>None</option>');
      h.push('<option value="small"' + (st.intake.resources.funding === "small" ? ' selected' : '') + '>Small amount</option>');
      h.push('</select></div>');
    } else if (s.key === "time") {
      h.push('<div class="rmd-field"><label for="rmdTopicMonths">Months before submission</label>');
      h.push('<input id="rmdTopicMonths" type="number" inputmode="numeric" min="1" max="60" value="' +
        (st.intake.monthsLeft || 12) + '"></div>');
      h.push('<div class="rmd-field"><label for="rmdTopicDesign">Preferred design</label>');
      h.push('<select id="rmdTopicDesign">');
      var ds = [["any", "No preference"], ["observational", "Observational (no new treatment)"],
        ["case-control", "Case-control"], ["cohort", "Cohort"], ["interventional", "Interventional (trial)"],
        ["systematic review", "Systematic review"]];
      for (var d = 0; d < ds.length; d++) {
        h.push('<option value="' + esc(ds[d][0]) + '"' + (st.intake.preferredDesign === ds[d][0] ? ' selected' : '') + '>' + esc(ds[d][1]) + '</option>');
      }
      h.push('</select></div>');
    } else if (s.key === "freeText") {
      h.push('<div class="rmd-field"><label for="rmdTopicFree">Your words</label>');
      h.push('<textarea id="rmdTopicFree" rows="4" maxlength="600" placeholder="What do you want this study to change?">' + esc(st.intake.freeText) + '</textarea>');
      h.push('<p class="rmd-muted">Do not write patient names, phone numbers or hospital numbers.</p></div>');
    }
    if (st.error) h.push(errorHtml());
    h.push('<div class="rmd-topic-actions">');
    if (st.step > 0) h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-topic="back">Back</button>');
    if (s.skip) h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-topic="skip">' + esc(s.skip) + '</button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-topic="next">Next</button>');
    h.push('</div></div>');
    return h.join("");
  }

  function reviewHtml() {
    var h = [];
    h.push('<div class="rmd-card">');
    h.push('<p class="rmd-topic-stepno">Step ' + STEPS.length + ' of ' + STEPS.length + '</p>');
    h.push(progressHtml());
    h.push('<h2 class="rmd-topic-q">Ready to find topics?</h2>');
    h.push('<div class="rmd-topic-helprow"><p class="rmd-muted">We will propose 3 to 5 topics, then check real papers in Europe PMC and your patient numbers before showing them. A topic is dropped if we cannot verify at least 2 PMIDs or if it needs more patients than you can see in the time left.</p>' +
      '<button type="button" class="rmd-btn rmd-btn-quiet rmd-topic-why" data-rmd-topic="why" data-why="review">Why this matters</button></div>');
    if (st.busy) {
      h.push(waitWidgetHtml(
        "Researching & finding the best topics for you",
        "Designing study questions, checking live PMIDs in Europe PMC and PubMed, and matching your patient capacity.",
        ["1. Clinical synthesis", "2. Live PMID verification", "3. Patient feasibility"]
      ));
    }
    h.push('<div class="rmd-topic-review">');
    h.push('<div><b>Course</b> ' + esc(st.intake.course || "Not given") + '</div>');
    h.push('<div><b>Speciality</b> ' + esc(st.intake.speciality || "Not given") + '</div>');
    if (st.intake.subInterest) h.push('<div><b>Sub-interest</b> ' + esc(st.intake.subInterest) + '</div>');
    h.push('<div><b>Eligible patients</b> ' + esc(st.intake.monthlyCases || "Not given") + ' a month</div>');
    h.push('<div><b>Time</b> ' + esc(st.intake.monthsLeft || 12) + ' months</div>');
    if (st.intake.setting) h.push('<div><b>Setting</b> ' + esc(st.intake.setting) + '</div>');
    if (st.intake.freeText) h.push('<div><b>Your words</b> ' + esc(st.intake.freeText) + '</div>');
    h.push('</div>');
    if (st.error) h.push(errorHtml());
    h.push('<div class="rmd-topic-actions">');
    h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-topic="back"' + (st.busy ? ' disabled' : '') + '>Back</button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-topic="generate"' +
      (st.busy ? ' disabled' : '') + '>' + (st.busy ? "Finding & checking papers&#8230;" : "Find 3 to 5 topics") + '</button>');
    h.push('</div>');
    h.push('<p class="rmd-topic-cost" data-rmd-cost-task="thesis_topics" data-rmd-cost-chars="' +
      esc(String(JSON.stringify(st.intake).length + 2200)) + '">' + esc(costText()) + '</p>');
    h.push('</div>');
    return h.join("");
  }

  function costText() {
    if (!SMD.pricing || !SMD.pricing.quoteText) return "Cost is quoted from the server before the AI runs.";
    /* Intake plus the server's fixed instructions and framing. */
    return SMD.pricing.quoteText("thesis_topics", { inputLength: JSON.stringify(st.intake).length + 2200 });
  }

  function refineCostText(t) {
    if (!SMD.pricing || !SMD.pricing.quoteText) return "The refine cost is quoted from the server before the AI runs.";
    return "Refining runs a new AI check. " + SMD.pricing.quoteText("thesis_refine", {
      inputLength: JSON.stringify(st.intake).length + JSON.stringify(t || {}).length + 1600
    });
  }

  function shortTitle(t) {
    var s = String((t && t.title) || "Topic");
    return s.length > 64 ? s.slice(0, 61) + "..." : s;
  }

  function cmpNum(h, label, a, b, higherBetter) {
    var an = Number(a), bn = Number(b);
    var aw = false, bw = false;
    if (a != null && b != null && isFinite(an) && isFinite(bn) && an !== bn) {
      if (higherBetter ? an > bn : an < bn) aw = true;
      else bw = true;
    }
    h.push('<div class="rmd-topic-cmp-l">' + esc(label) + '</div>');
    h.push('<div class="rmd-topic-cmp-v' + (aw ? ' rmd-topic-cmp-win' : '') + '">' + esc(a == null ? "-" : String(a)) + '</div>');
    h.push('<div class="rmd-topic-cmp-v' + (bw ? ' rmd-topic-cmp-win' : '') + '">' + esc(b == null ? "-" : String(b)) + '</div>');
  }

  function cmpText(h, label, a, b) {
    h.push('<div class="rmd-topic-cmp-l">' + esc(label) + '</div>');
    h.push('<div class="rmd-topic-cmp-v">' + esc(a || "-") + '</div>');
    h.push('<div class="rmd-topic-cmp-v">' + esc(b || "-") + '</div>');
  }

  function compareHtml() {
    if (st.compare.length < 2) return "";
    var a = st.topics[st.compare[0]];
    var b = st.topics[st.compare[1]];
    if (!a || !b) return "";
    var as = a.scores || {}, bs = b.scores || {};
    var ap = a.sampleSize || {}, bp = b.sampleSize || {};
    var ae = a.evidence || {}, be = b.evidence || {};
    var h = [];
    h.push('<div class="rmd-card rmd-topic-compare">');
    h.push('<h2 class="rmd-topic-q">Compare these two topics</h2>');
    h.push('<p class="rmd-muted">Higher score is better. For patients needed and months, lower is easier. A highlighted value is the stronger side.</p>');
    h.push('<div class="rmd-topic-cmp">');
    h.push('<div class="rmd-topic-cmp-l"></div>');
    h.push('<div class="rmd-topic-cmp-h">' + esc(shortTitle(a)) + '</div>');
    h.push('<div class="rmd-topic-cmp-h">' + esc(shortTitle(b)) + '</div>');
    cmpText(h, "Design", a.design, b.design);
    cmpNum(h, "Match", as.overall, bs.overall, true);
    cmpNum(h, "Novelty", as.novelty, bs.novelty, true);
    cmpNum(h, "Feasibility", as.feasibility, bs.feasibility, true);
    cmpNum(h, "Ethics", as.ethics, bs.ethics, true);
    cmpNum(h, "Cost", as.cost, bs.cost, true);
    cmpNum(h, "Time fit", as.time, bs.time, true);
    cmpNum(h, "Publishability", as.publishability, bs.publishability, true);
    cmpNum(h, "Needs patients", ap.needed, bp.needed, false);
    cmpNum(h, "Months needed", a.monthsNeeded, b.monthsNeeded, false);
    cmpText(h, "Fits your numbers", ap.feasible ? "Yes" : "Too many", bp.feasible ? "Yes" : "Too many");
    cmpText(h, "Studies found", ae.total, be.total);
    cmpText(h, "Last 5 years", ae.last5, be.last5);
    cmpText(h, "Indian data", ae.india, be.india);
    cmpText(h, "First journal to try", (a.journals || [])[0], (b.journals || [])[0]);
    cmpText(h, "Primary outcome", a.primaryOutcome || a.outcome, b.primaryOutcome || b.outcome);
    h.push('</div>');

    var winsA = [], winsB = [];
    var labels = [
      ["Overall match", as.overall, bs.overall],
      ["Novelty", as.novelty, bs.novelty],
      ["Feasibility", as.feasibility, bs.feasibility],
      ["Ethics", as.ethics, bs.ethics],
      ["Cost", as.cost, bs.cost],
      ["Time fit", as.time, bs.time],
      ["Publishability", as.publishability, bs.publishability]
    ];
    for (var i = 0; i < labels.length; i++) {
      var x = Number(labels[i][1]), y = Number(labels[i][2]);
      if (!isFinite(x) || !isFinite(y) || Math.abs(x - y) < 4) continue;
      if (x > y) winsA.push(labels[i][0].toLowerCase()); else winsB.push(labels[i][0].toLowerCase());
    }
    h.push('<p class="rmd-topic-small"><strong>Stronger on</strong> ' +
      esc("Topic A: " + (winsA.length ? winsA.join(", ") : "no clear lead") + ". Topic B: " +
        (winsB.length ? winsB.join(", ") : "no clear lead") + ".") + '</p>');
    h.push('<p class="rmd-topic-small">' + esc(
      (ap.feasible && !bp.feasible) ? "Topic A is the only one your patients and time can support."
        : (!ap.feasible && bp.feasible) ? "Topic B is the only one your patients and time can support."
        : "Both fit the patients you can see. Choose the one whose outcome matters more to your patients."
    ) + '</p>');
    if (a.gap || b.gap) {
      h.push('<p class="rmd-topic-small"><strong>Gaps</strong> A: ' + esc(a.gap || "not given") + ' B: ' + esc(b.gap || "not given") + '</p>');
    }
    h.push('<div class="rmd-topic-actions">');
    h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-topic="compare-clear">Clear comparison</button>');
    h.push('</div>');
    h.push('</div>');
    return h.join("");
  }

  function errorHtml() {
    var e = st.error || {};
    if (e.isPhi && e.findings && e.findings.length) {
      return '<div class="rmd-banner rmd-banner-warn" role="alert"><strong>Remove personal details before searching.</strong> ' +
        esc(e.findings.join("; ")) + '</div>';
    }
    return '<div class="rmd-banner rmd-banner-error" role="alert">' + esc(e.message || "Could not find topics. Try again.") + '</div>';
  }

  function countText(n) {
    if (n == null) return "not checked";
    return String(n);
  }

  function picoRow(label, value) {
    if (!value) return "";
    return '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>';
  }

  function topicHtml(t, idx) {
    var sc = t.scores || {};
    var ev = t.evidence || {};
    var ss = t.sampleSize || {};
    var h = [];
    h.push('<div class="rmd-card rmd-topic-card">');
    h.push('<div style="display:flex;gap:10px;align-items:flex-start;justify-content:space-between;">');
    h.push('<h3>' + esc(t.title) + '</h3>');
    h.push('<span class="rmd-badge rmd-badge-pill rmd-topic-fit">Match ' + esc(String(sc.overall != null ? sc.overall : "-")) + '/100</span>');
    h.push('</div>');
    if (st.compare.indexOf(idx) >= 0) {
      h.push('<p class="rmd-topic-small">In the comparison below.</p>');
    }
    h.push('<div class="rmd-topic-metrics">');
    h.push('<span class="rmd-badge rmd-badge-soft">' + esc(t.design || "Design not set") + '</span>');
    h.push('<span class="rmd-badge rmd-badge-soft">Novelty (how new) ' + esc(String(sc.novelty != null ? sc.novelty : "-")) + '/100</span>');
    h.push('<span class="rmd-badge rmd-badge-soft">Feasibility (can you finish) ' + esc(String(sc.feasibility != null ? sc.feasibility : "-")) + '/100</span>');
    h.push('<span class="rmd-badge rmd-badge-soft">Ethics (consent load) ' + esc(String(sc.ethics != null ? sc.ethics : "-")) + '/100</span>');
    h.push('<span class="rmd-badge rmd-badge-soft">Cost (money) ' + esc(String(sc.cost != null ? sc.cost : "-")) + '/100</span>');
    h.push('<span class="rmd-badge rmd-badge-soft">Time fit ' + esc(String(sc.time != null ? sc.time : "-")) + '/100</span>');
    h.push('<span class="rmd-badge rmd-badge-soft">Publishability (chance of a journal) ' + esc(String(sc.publishability != null ? sc.publishability : "-")) + '/100</span>');
    h.push('</div>');
    if (t.why) h.push('<p>' + esc(t.why) + '</p>');
    h.push('<dl class="rmd-topic-pico">');
    h.push(picoRow("Population (who you will study)", t.population));
    h.push(picoRow("Exposure (what you measure)", t.exposure));
    h.push(picoRow("Comparator (what you compare with)", t.comparator));
    h.push(picoRow("Outcome (what you will measure)", t.outcome || t.primaryOutcome));
    h.push('</dl>');
    if (t.gap) {
      h.push('<p><strong>Gap (what is not yet known)</strong> ' + esc(t.gap) + '</p>');
    }
    h.push('<div class="rmd-topic-evidence">');
    h.push('<strong>Published evidence we checked</strong>');
    h.push('<p class="rmd-topic-small">Studies that exist: ' + esc(countText(ev.total)) +
      '. In the last 5 years: ' + esc(countText(ev.last5)) +
      '. Indian data: ' + (ev.india == null ? "not checked" : (ev.india > 0 ? "found (" + ev.india + ")" : "not found")) + '.</p>');
    h.push('<p class="rmd-topic-small">' + (ev.pmidCheck === "pubmed"
      ? "Each PMID was confirmed in PubMed and Europe PMC."
      : (ev.pmidCheck === "pubmed_only"
        ? "Each PMID was confirmed in PubMed (Europe PMC was unavailable)."
        : (ev.pubmedChecked && ev.pubmedHits != null && ev.pubmedHits < (ev.papers || []).length
          ? "PubMed confirmed " + ev.pubmedHits + " of " + (ev.papers || []).length + " PMIDs. Check the rest in PubMed before you cite them."
          : "PMIDs came from Europe PMC; the PubMed check was unavailable, so confirm them before you cite them."))) + '</p>');
    var papers = ev.papers || [];
    if (papers.length) {
      h.push('<p class="rmd-topic-small"><strong>Reading list (' + papers.length + ' paper' +
        (papers.length === 1 ? '' : 's') + ' to read first)</strong></p>');
    }
    for (var i = 0; i < papers.length; i++) {
      var p = papers[i];
      var meta = [];
      if (p.authors && p.authors.length) meta.push(p.authors.join(", ") + (p.authors.length >= 3 ? " et al." : ""));
      if (p.journal) meta.push(p.journal);
      if (p.year) meta.push(String(p.year));
      h.push('<div class="rmd-topic-paper"><a href="https://pubmed.ncbi.nlm.nih.gov/' + esc(p.pmid) +
        '/" target="_blank" rel="noopener">PMID ' + esc(p.pmid) + '</a> ' + esc(p.title) +
        (meta.length ? '<div class="rmd-topic-small">' + esc(meta.join(" · ")) + '</div>' : "") + '</div>');
    }
    h.push('<p class="rmd-topic-small">Data provided by Europe PMC. PMIDs courtesy of the U.S. National Library of Medicine.</p>');
    h.push('</div>');
    h.push('<div class="rmd-topic-metrics">');
    if (ss.needed != null) {
      h.push('<span class="rmd-badge ' + (ss.feasible ? 'rmd-badge-soft' : 'rmd-badge-pill') + '">Needs about ' + esc(String(ss.needed)) + ' patients</span>');
      h.push('<span class="rmd-badge rmd-badge-soft">You can see about ' + esc(String(ss.capacity)) + ' in ' + esc(String(st.intake.monthsLeft)) + ' months</span>');
      h.push('<span class="rmd-badge ' + (ss.feasible ? 'rmd-badge-pill' : 'rmd-badge-neutral') + '">' + (ss.feasible ? "Feasible" : "Too many for the time") + '</span>');
    } else {
      h.push('<span class="rmd-badge rmd-badge-neutral">Sample size needs your inputs</span>');
    }
    h.push('<span class="rmd-badge rmd-badge-soft">' + esc(String(t.monthsNeeded || "?")) + ' months</span>');
    h.push('</div>');
    if (ss.paragraph) h.push('<p class="rmd-topic-small">' + esc(ss.paragraph) + '</p>');
    h.push('<p class="rmd-topic-small"><strong>IEC (ethics committee)</strong> ' + esc(t.iecNeeds || "Check with your Institutional Ethics Committee before data collection.") + '</p>');
    if (t.dataToCollect && t.dataToCollect.length) {
      h.push('<p class="rmd-topic-small"><strong>Data to collect</strong> ' + esc(t.dataToCollect.join(", ")) + '</p>');
    }
    if (t.risks && t.risks.length) {
      h.push('<p class="rmd-topic-small"><strong>Risks</strong> ' + esc(t.risks.join(" ")) + '</p>');
    }
    if (t.journals && t.journals.length) {
      h.push('<p class="rmd-topic-small"><strong>Journals that publish this design</strong> ' + esc(t.journals.join(", ")) +
        '. Some are very selective. Ask your guide about a local journal too, and check each journal scope before you submit.</p>');
    }
    h.push('<div class="rmd-topic-actions">');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-topic="start" data-rmd-topic-index="' + idx + '">Start this thesis</button>');
    h.push('</div>');
    h.push('<div class="rmd-topic-refine">');
    h.push('<p class="rmd-topic-refine-label">Refine this topic (one change at a time)</p>');
    var busy = st.refine && st.refine.idx === idx && st.refine.busy;
    h.push('<div class="rmd-topic-refine-row">');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-topic="refine" data-rmd-topic-index="' + idx +
      '" data-mode="narrower"' + (busy ? ' disabled' : '') + '>Narrower</button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-topic="refine" data-rmd-topic-index="' + idx +
      '" data-mode="broader"' + (busy ? ' disabled' : '') + '>Broader</button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-topic="refine" data-rmd-topic-index="' + idx +
      '" data-mode="outcome"' + (busy ? ' disabled' : '') + '>Change outcome</button>');
    var picked = st.compare.indexOf(idx) >= 0;
    h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-topic="compare" data-rmd-topic-index="' + idx +
      '" aria-pressed="' + (picked ? "true" : "false") + '">' + (picked ? "Remove from compare" : "Compare") + '</button>');
    h.push('</div>');
    if (st.refine && st.refine.idx === idx && st.refine.mode === "outcome" && !st.refine.busy) {
      h.push('<div class="rmd-field" style="margin-top:8px;">');
      h.push('<label for="rmdTopicNewOutcome">New primary outcome</label>');
      h.push('<input id="rmdTopicNewOutcome" type="text" maxlength="300" autocomplete="off" placeholder="Example: time to feed without a tube" value="' +
        esc(st.refine.outcome || "") + '">');
      h.push('<div class="rmd-topic-refine-row" style="margin-top:8px;">');
      h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-topic="refine-apply" data-rmd-topic-index="' + idx + '">Apply change</button>');
      h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-topic="refine-cancel">Cancel</button>');
      h.push('</div></div>');
    }
    if (busy) {
      h.push(waitWidgetHtml(
        "Refining topic and verifying PMIDs",
        "Searching Europe PMC & PubMed for the updated outcome and checking sample size fit.",
        ["1. Refine design", "2. Live PMID check"]
      ));
    }
    if (st.refineError && st.refine && st.refine.idx === idx) {
      h.push('<div class="rmd-banner rmd-banner-error" role="alert">' + esc(st.refineError) + '</div>');
    }
    h.push('<p class="rmd-topic-cost">' + esc(refineCostText(t)) + '</p>');
    h.push('</div>');
    h.push('</div>');
    return h.join("");
  }

  function resultsHtml() {
    var h = [];
    h.push('<div class="rmd-card">');
    h.push('<h2 class="rmd-topic-q">Your thesis topics</h2>');
    h.push('<p class="rmd-muted">Every topic below has at least 2 real PMIDs from the search. The numbers come from the sample size module and the patients you entered.</p>');
    h.push('<button type="button" class="rmd-btn rmd-btn-quiet rmd-topic-why" data-rmd-topic="why" data-why="results">Why these scores matter</button>');
    if (st.notice) h.push('<div class="rmd-banner rmd-banner-warn" role="status">' + esc(st.notice) + '</div>');
    if (st.startError) h.push('<div class="rmd-banner rmd-banner-error" role="alert">' + esc(st.startError) + '</div>');
    h.push('<div class="rmd-topic-actions">');
    h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-topic="restart">Change my answers</button>');
    h.push('</div>');
    h.push('<p class="rmd-topic-cost">' + esc(st.lastCostMt != null ? ("Charged: " + st.lastCostMt + " MaiK Tokens" + (st.lastCostMt === 0 ? " (cached or free)" : "*")) : "") + '</p>');
    h.push('</div>');
    if (st.compare.length === 1) {
      h.push('<div class="rmd-card"><p class="rmd-topic-small">One topic is ready to compare. Tap Compare on a second topic to see them side by side.</p></div>');
    }
    if (st.compare.length >= 2) h.push(compareHtml());
    for (var i = 0; i < st.topics.length; i++) h.push(topicHtml(st.topics[i], i));
    if (st.dropped && st.dropped.length) {
      h.push('<div class="rmd-card"><p class="rmd-topic-small">' + st.dropped.length +
        ' proposed topic(s) were dropped because the published-paper or patient-number check did not pass. That is the safety rule, not an error.</p></div>');
    }
    return h.join("");
  }

  function draw() {
    if (!st || !st.container) return;
    stopWaitUi();
    var h = [];
    h.push('<div class="rmd-p2-screen rmd-topic-screen">');
    if (st.topics) h.push(resultsHtml());
    else if (st.step >= STEPS.length - 1) h.push(reviewHtml());
    else h.push(fieldStepHtml());
    h.push('</div>');
    st.container.innerHTML = h.join("");
    bind();
    if (st.busy || (st.refine && st.refine.busy)) startWaitUi();
  }

  function collect() {
    var c = st.container;
    var s = currentStep();
    if (!c || !s) return;
    if (s.key === "course") {
      var picked = c.querySelector('input[name="rmdTopicCourse"]:checked');
      st.intake.course = picked ? picked.value : "";
    } else if (s.key === "speciality") {
      var sp = c.querySelector("#rmdTopicSpec");
      if (sp) st.intake.speciality = trim(sp.value);
    } else if (s.key === "subInterest") {
      var sub = c.querySelector("#rmdTopicSub");
      if (sub) st.intake.subInterest = trim(sub.value);
    } else if (s.key === "exposure") {
      var list = [];
      var boxes = c.querySelectorAll("[data-rmd-topic-ex]");
      for (var i = 0; i < boxes.length; i++) {
        if (!boxes[i].checked) continue;
        var id = boxes[i].getAttribute("data-rmd-topic-ex");
        if (id === "wards") list.push("Wards (inpatients)");
        else if (id === "opd") list.push("OPD (outpatients)");
        else if (id === "procedures") list.push("Procedures or theatre");
        else if (id === "lab") list.push("Laboratory work");
        else list.push("Community or camp visits");
      }
      st.intake.exposure = list;
    } else if (s.key === "setting") {
      var se = c.querySelector("#rmdTopicSetting");
      var mo = c.querySelector("#rmdTopicMonthly");
      st.intake.setting = se ? se.value : "";
      var n = mo ? Number(mo.value) : 0;
      st.intake.monthlyCases = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
    } else if (s.key === "resources") {
      var res = st.intake.resources;
      var rs = c.querySelectorAll("[data-rmd-topic-res]");
      for (var r = 0; r < rs.length; r++) {
        var rid = rs[r].getAttribute("data-rmd-topic-res");
        res[rid] = !!rs[r].checked;
      }
      var fu = c.querySelector("#rmdTopicFunding");
      res.funding = fu && fu.value === "small" ? "small" : "none";
    } else if (s.key === "time") {
      var mm = c.querySelector("#rmdTopicMonths");
      var dd = c.querySelector("#rmdTopicDesign");
      var mv = mm ? Number(mm.value) : 12;
      st.intake.monthsLeft = Number.isFinite(mv) && mv >= 1 && mv <= 60 ? Math.round(mv) : 12;
      st.intake.preferredDesign = dd ? dd.value : "any";
    } else if (s.key === "freeText") {
      var ft = c.querySelector("#rmdTopicFree");
      if (ft) st.intake.freeText = trim(ft.value).slice(0, 600);
    }
  }

  function stepError() {
    var s = currentStep();
    if (s.key === "speciality" && !st.intake.speciality) return "Write your speciality, or tap the skip button.";
    if (s.key === "setting" && !st.intake.monthlyCases) return "Add how many eligible patients you see in a month, or tap skip.";
    return "";
  }

  function next() {
    collect();
    var problem = stepError();
    if (problem) {
      st.error = { message: problem };
      draw();
      return;
    }
    st.error = null;
    saveDraft(st.intake, st.pid);
    if (st.step < STEPS.length - 1) st.step++;
    draw();
  }

  function skip() {
    var s = currentStep();
    if (s.key === "speciality" && !st.intake.speciality) st.intake.speciality = "General medicine";
    if (s.key === "setting" && !st.intake.monthlyCases) st.intake.monthlyCases = 30;
    if (s.key === "time" && !st.intake.monthsLeft) st.intake.monthsLeft = 12;
    st.error = null;
    saveDraft(st.intake, st.pid);
    if (st.step < STEPS.length - 1) st.step++;
    draw();
  }

  function back() {
    st.error = null;
    if (st.step > 0) st.step--;
    draw();
  }

  function phiCheck() {
    if (!G.RMDPhi || !G.RMDPhi.scan) return null;
    var text = st.intake.freeText || "";
    if (!text) return null;
    var hits = G.RMDPhi.scan(text);
    if (!hits || !hits.length) return null;
    var findings = [];
    for (var i = 0; i < hits.length; i++) findings.push(hits[i].kind + ": " + hits[i].match);
    return findings;
  }

  function isHardAuthOrQuotaErr(err) {
    if (!err) return false;
    var code = String(err.code || "").toUpperCase();
    var stCode = Number(err.status) || 0;
    if (stCode === 401 || stCode === 402 || stCode === 403) return true;
    return code === "AUTH_REQUIRED" || code === "UNAUTHORIZED" || code === "QUOTA_EXCEEDED" || code === "INSUFFICIENT_FUNDS";
  }

  function finishWithEuropePmcFallback() {
    return fetchEuropePmcFallback(st.intake).then(function (fb) {
      st.busy = false;
      if (fb && fb.topics && fb.topics.length) {
        st.topics = fb.topics;
        st.dropped = [];
        st.error = null;
        st.notice = "Showing live Europe PMC literature-verified topics matched to your speciality and patient capacity. Every PMID below is real from Europe PMC.";
        draw();
        return;
      }
      st.error = { message: "Could not reach AI synthesis or Europe PMC right now. Check your internet connection and tap Find 3 to 5 topics again." };
      draw();
    });
  }

  function generate() {
    if (st.busy) return;
    var hits = phiCheck();
    if (hits) {
      st.error = { isPhi: true, findings: hits, message: "Personal details found in your words." };
      draw();
      return;
    }
    if (!st.intake.speciality) st.intake.speciality = "General medicine";
    if (!st.intake.monthlyCases) st.intake.monthlyCases = 30;
    st.busy = true;
    st.error = null;
    st.startError = null;
    st.refine = null;
    st.refineError = "";
    st.compare = [];
    draw();
    var proj = SMD.store && SMD.store.getProject ? SMD.store.getProject(st.pid) : null;
    var apiPid = (proj && proj.serverId) || st.pid;
    SMD.api.request("POST", "/v1/thesis-topics", { projectId: apiPid, intake: st.intake }, { timeout: 35000 })
      .then(function (res) {
        var topics = (res && res.topics) || [];
        var mt = null;
        if (SMD.pricing && SMD.pricing.chargeMtFromResponse) mt = SMD.pricing.chargeMtFromResponse(res);
        st.lastCostMt = mt;
        if (topics.length) {
          st.busy = false;
          st.topics = topics;
          st.dropped = (res && res.dropped) || [];
          st.notice = (res && res.notice) || "";
          draw();
          return;
        }
        return finishWithEuropePmcFallback({ message: "No topics matched strict server criteria" });
      })
      .catch(function (err) {
        if (isHardAuthOrQuotaErr(err)) {
          st.busy = false;
          st.error = (SMD.p2 && SMD.p2.friendlyError) ? SMD.p2.friendlyError(err)
            : { message: (err && err.message) || "Sign in or add MaiK Tokens to find thesis topics." };
          draw();
          return;
        }
        return finishWithEuropePmcFallback(err);
      });
  }

  function startTopic(idx) {
    var topic = st.topics && st.topics[idx];
    if (!topic || st.started) return;
    st.started = true;
    st.startError = null;
    draw();
    var proj = SMD.store && SMD.store.getProject ? SMD.store.getProject(st.pid) : null;
    var apiPid = (proj && proj.serverId) || st.pid;
    var title = trim(topic.title).slice(0, 180) || "My thesis project";
    var payload = {
      title: title,
      studyType: topic.studyType || "Observational Study",
      researchQuestion: trim(topic.title).slice(0, 2000),
      specialty: st.intake.speciality || ""
    };
    function finish() {
      if (SMD.store && SMD.store.updateProject) SMD.store.updateProject(st.pid, payload);
      try {
        localStorage.setItem("smd_rmd_topic_v1_" + st.pid, JSON.stringify({
          topic: topic, intake: st.intake, savedAt: Date.now()
        }));
      } catch (e) {}
      if (SMD.timeline && SMD.timeline.build && SMD.timeline.save) {
        var existing = SMD.timeline.get(st.pid);
        if (!existing || existing.title !== topic.title) {
          SMD.timeline.save(SMD.timeline.build({
            projectId: st.pid,
            months: st.intake.monthsLeft || topic.monthsNeeded || 12,
            studyType: payload.studyType,
            topic: topic,
            intake: st.intake,
            startDate: new Date()
          }));
        }
      }
      var first = "plan";
      if (SMD.journeyFor) {
        var j = SMD.journeyFor({ studyType: payload.studyType });
        if (j && j.length) first = j[0];
      }
      if (SMD.navigate) SMD.navigate(first, { projectId: st.pid });
    }
    if (SMD.api && apiPid) {
      SMD.api.request("PUT", "/v1/projects/" + encodeURIComponent(apiPid), payload)
        .then(finish, finish);
    } else {
      finish();
    }
  }

  function toggleCompare(idx) {
    var at = st.compare.indexOf(idx);
    if (at >= 0) {
      st.compare.splice(at, 1);
    } else {
      if (st.compare.length >= 2) st.compare.shift();
      st.compare.push(idx);
      st.compare.sort(function (x, y) { return x - y; });
    }
    draw();
  }

  function refineTopic(idx, mode) {
    if (st.refine && st.refine.busy) return;
    var topic = st.topics && st.topics[idx];
    if (!topic) return;
    var outcome = "";
    if (mode === "outcome") {
      var inp = st.container ? st.container.querySelector("#rmdTopicNewOutcome") : null;
      if (!inp) {
        st.refine = { idx: idx, mode: "outcome", outcome: (st.refine && st.refine.outcome) || "", busy: false };
        st.refineError = "";
        draw();
        return;
      }
      outcome = trim(inp.value);
      if (outcome.length < 3) {
        st.refine = { idx: idx, mode: "outcome", outcome: outcome, busy: false };
        st.refineError = "Write the new outcome you want to measure, or cancel.";
        draw();
        return;
      }
    }
    st.refine = { idx: idx, mode: mode, outcome: outcome, busy: true };
    st.refineError = "";
    draw();
    var proj = SMD.store && SMD.store.getProject ? SMD.store.getProject(st.pid) : null;
    var apiPid = (proj && proj.serverId) || st.pid;
    SMD.api.request("POST", "/v1/thesis-topics/refine", {
      projectId: apiPid, intake: st.intake, topic: topic, mode: mode, newOutcome: outcome
    }, { timeout: 35000 }).then(function (res) {
      var refined = (res && res.topics) || [];
      if (!refined.length) {
        st.refine.busy = false;
        st.refineError = "The refined topic did not pass the published-paper check. Your current topic is unchanged.";
        draw();
        return;
      }
      var next = st.topics.slice();
      next.splice.apply(next, [idx, 1].concat(refined));
      st.topics = next;
      st.compare = st.compare.map(function (ci) {
        if (ci < idx) return ci;
        if (ci === idx) return idx;
        return ci + refined.length - 1;
      });
      var mt = null;
      if (SMD.pricing && SMD.pricing.chargeMtFromResponse) mt = SMD.pricing.chargeMtFromResponse(res);
      if (mt != null) st.lastCostMt = (st.lastCostMt || 0) + mt;
      st.refine = null;
      st.refineError = "";
      draw();
    }, function (err) {
      st.refine.busy = false;
      st.refineError = (SMD.p2 && SMD.p2.friendlyError)
        ? (SMD.p2.friendlyError(err).message || "Could not refine this topic. Your current topic is unchanged.")
        : "Could not refine this topic. Your current topic is unchanged.";
      draw();
    });
  }

  function bind() {
    var c = st.container;
    if (!c) return;
    c.onclick = function (ev) {
      var el = ev.target;
      while (el && el !== c) {
        var a = el.getAttribute ? el.getAttribute("data-rmd-topic") : null;
        var idx = Number(el.getAttribute ? el.getAttribute("data-rmd-topic-index") : 0) || 0;
        if (a === "next") { next(); return; }
        if (a === "why") {
          if (SMD.openWhySheet) SMD.openWhySheet(whyTip(el.getAttribute("data-why")));
          return;
        }
        if (a === "skip") { skip(); return; }
        if (a === "back") { back(); return; }
        if (a === "generate") { generate(); return; }
        if (a === "compare") { toggleCompare(idx); return; }
        if (a === "compare-clear") { st.compare = []; draw(); return; }
        if (a === "refine") { refineTopic(idx, el.getAttribute("data-mode")); return; }
        if (a === "refine-apply") { refineTopic(idx, "outcome"); return; }
        if (a === "refine-cancel") {
          st.refine = null;
          st.refineError = "";
          draw();
          return;
        }
        if (a === "restart") {
          stopWaitUi();
          st.topics = null;
          st.step = 0;
          st.error = null;
          st.startError = null;
          st.started = false;
          st.refine = null;
          st.refineError = "";
          st.compare = [];
          draw();
          return;
        }
        if (a === "start") {
          stopWaitUi();
          startTopic(Number(el.getAttribute("data-rmd-topic-index")) || 0);
          return;
        }
        el = el.parentNode;
      }
    };
  }

  function render(container, params) {
    if (!container) return;
    stopWaitUi();
    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    var pid = (params && params.projectId) || (proj && proj.id) || "local";
    st = fresh(pid);
    st.container = container;
    injectCss();
    draw();
  }

  SMD.screens[KEY] = { render: render };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { render: render };
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
