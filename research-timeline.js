/* StewardMD - ResearchMD thesis timeline planner.
 * Pure ES5 IIFE: the planning maths is testable in Node; localStorage
 * helpers only run when called. No AI, no network, no invented numbers.
 * Builds a month-by-month plan from a saved topic and its intake, with
 * checkpoints that link to the app screens. No em or en dashes.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  var KEY = "smd_rmd_thesis_timeline_v1_";
  var TOPIC_KEY = "smd_rmd_topic_v1_";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  var CHECKPOINTS = [
    {
      id: "synopsis",
      label: "Synopsis and protocol",
      screen: "protocol",
      screenLabel: "Protocol",
      startFrac: 0,
      endFrac: 0.10,
      explain: "Write the question, design, outcomes and sample size before you collect any data.",
      why: "A written synopsis is what your guide and ethics committee approve. If it is vague, every later step wobbles.",
      terms: ["PICO", "protocol"],
      startAction: "Write the synopsis and protocol: question, population, outcomes and sample size.",
      nextAction: "Finish the synopsis and check that every outcome has a measure."
    },
    {
      id: "iec",
      label: "Ethics committee approval",
      screen: "iec",
      screenLabel: "Ethics committee",
      startFrac: 0.05,
      endFrac: 0.20,
      explain: "Get written approval from your Institutional Ethics Committee before the first patient.",
      why: "Recruiting or testing patients without approval is misconduct, even when the study looks harmless.",
      terms: ["protocol", "SPIRIT"],
      startAction: "Prepare the ethics packet: protocol, consent forms, data sheet and investigator CV.",
      nextAction: "Follow up with the ethics committee and answer their queries in writing."
    },
    {
      id: "ctri",
      label: "Trial registration (CTRI)",
      screen: "ctri",
      screenLabel: "CTRI",
      trialOnly: true,
      startFrac: 0.10,
      endFrac: 0.20,
      explain: "Register an interventional trial in CTRI before the first patient is enrolled.",
      why: "Most journals will not publish a trial that was registered late. Registration also shows your outcomes were planned in advance.",
      terms: ["SPIRIT", "CONSORT"],
      startAction: "Register the trial in CTRI and keep the registration number with your protocol.",
      nextAction: "Check that the CTRI entry still matches your approved protocol."
    },
    {
      id: "data",
      label: "Data collection",
      screen: "masterchart",
      screenLabel: "Master chart",
      startFrac: 0.20,
      endFrac: 0.65,
      explain: "Collect one row per patient in a master chart, using only the variables in your protocol.",
      why: "The master chart is your raw evidence. Clean, consistent rows save weeks at analysis time.",
      terms: ["STROBE"],
      startAction: "Start data collection in a master chart with one row per patient.",
      nextAction: "Keep collecting data and check the rows for missing values each week."
    },
    {
      id: "analysis",
      label: "Analysis",
      screen: "masterchart",
      screenLabel: "Master chart",
      startFrac: 0.65,
      endFrac: 0.80,
      explain: "Clean the data, run the tests you planned and write Table 1.",
      why: "Analysing after looking at the results invites bias. Stick to the plan you wrote in the protocol.",
      terms: ["p value", "confidence interval (CI)"],
      startAction: "Clean the master chart and run the tests listed in your protocol.",
      nextAction: "Check the analysis against the protocol and write up Table 1."
    },
    {
      id: "writing",
      label: "Thesis writing",
      screen: "manuscript",
      screenLabel: "Manuscript",
      startFrac: 0.80,
      endFrac: 0.95,
      explain: "Write the chapters in order and keep every number the same as your analysis.",
      why: "Examiners check that the methods, results and conclusions agree with each other and with the protocol.",
      terms: ["IMRaD", "STROBE"],
      startAction: "Write the thesis chapters and the journal draft from your saved results.",
      nextAction: "Revise the draft with your guide and check every number against the analysis."
    },
    {
      id: "submission",
      label: "Submission",
      screen: "checklist",
      screenLabel: "Checklist",
      startFrac: 0.95,
      endFrac: 1,
      explain: "Check the reporting checklist, journal format and final files, then submit.",
      why: "A complete checklist and honest declarations prevent a desk rejection before review.",
      terms: ["CONSORT", "STROBE", "CARE"],
      startAction: "Run the reporting checklist, check the journal format and export the final files.",
      nextAction: "Submit the thesis and the journal paper, then record the submission date."
    }
  ];

  function clamp(n, lo, hi) {
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  function isTrial(studyType) {
    var s = String(studyType || "").toLowerCase();
    return s.indexOf("trial") >= 0 || s.indexOf("rct") >= 0 || s.indexOf("randomis") >= 0 || s.indexOf("randomiz") >= 0;
  }

  function parseDate(value) {
    if (value instanceof Date && !isNaN(value.getTime())) return value;
    if (typeof value === "string") {
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    return new Date();
  }

  function isoDate(d) {
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }

  function addMonths(d, n) {
    return new Date(d.getFullYear(), d.getMonth() + n, 1);
  }

  function monthLabel(start, monthIndex) {
    var d = addMonths(start, monthIndex - 1);
    return MONTHS[d.getMonth()] + " " + d.getFullYear();
  }

  function longDate(value) {
    var d = parseDate(value);
    return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear();
  }

  function monthDiff(from, to) {
    return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  }

  function dataCounts(needed, months) {
    if (!needed || needed < 1 || !months || months < 1) return null;
    var base = Math.floor(needed / months);
    var extra = needed % months;
    var out = [];
    for (var i = 0; i < months; i++) out.push(base + (i < extra ? 1 : 0));
    return out;
  }

  function buildPhase(def, months) {
    var startMonth = clamp(Math.ceil(months * def.startFrac), 1, months);
    var endMonth = clamp(Math.ceil(months * def.endFrac), startMonth, months);
    return {
      id: def.id,
      label: def.label,
      screen: def.screen,
      screenLabel: def.screenLabel,
      explain: def.explain,
      why: def.why,
      terms: def.terms.slice(),
      startMonth: startMonth,
      endMonth: endMonth,
      month: endMonth,
      startAction: def.startAction,
      nextAction: def.nextAction,
      done: false,
      doneAt: ""
    };
  }

  /* build(opts) -> record
   * opts: { projectId, months, studyType, topic, intake, startDate }
   * startDate may be a Date or an ISO date string. Tests pass a fixed date. */
  function build(opts) {
    opts = opts || {};
    var months = Math.round(Number(opts.months || (opts.intake && opts.intake.monthsLeft) || 12));
    if (!isFinite(months) || months < 1) months = 12;
    if (months > 60) months = 60;
    var start = parseDate(opts.startDate);
    var studyType = String(opts.studyType || (opts.topic && opts.topic.studyType) || "");
    var trial = isTrial(studyType);
    var checkpoints = [];
    for (var i = 0; i < CHECKPOINTS.length; i++) {
      var def = CHECKPOINTS[i];
      if (def.trialOnly && !trial) continue;
      checkpoints.push(buildPhase(def, months));
    }

    var topic = opts.topic || {};
    var sample = topic.sampleSize || {};
    var needed = Number(sample.needed);
    if (!isFinite(needed) || needed < 1) needed = 0;
    var capacity = Number(opts.intake && opts.intake.monthlyCases);
    if (!isFinite(capacity) || capacity < 1) capacity = 0;

    var dataPhase = null;
    for (var c = 0; c < checkpoints.length; c++) {
      if (checkpoints[c].id === "data") dataPhase = checkpoints[c];
    }
    var dataMonths = dataPhase ? (dataPhase.endMonth - dataPhase.startMonth + 1) : 0;
    var counts = dataCounts(needed, dataMonths);

    var plan = [];
    for (var month = 1; month <= months; month++) {
      var rows = [];
      for (var p = 0; p < checkpoints.length; p++) {
        var cp = checkpoints[p];
        if (month < cp.startMonth || month > cp.endMonth) continue;
        var action = month === cp.startMonth ? cp.startAction : cp.nextAction;
        if (cp.id === "data" && counts) {
          var n = counts[month - cp.startMonth];
          if (n) {
            action = (month === cp.startMonth ? "Start data collection: " : "Collect data: ") +
              "about " + n + " patient" + (n === 1 ? "" : "s") + " this month.";
            if (capacity && n > capacity) {
              action += " That is more than the " + capacity + " a month you reported.";
            }
          }
        }
        rows.push({
          id: cp.id,
          label: cp.label,
          screen: cp.screen,
          screenLabel: cp.screenLabel,
          action: action
        });
      }
      plan.push({
        month: month,
        label: monthLabel(start, month),
        phases: rows
      });
    }

    return {
      version: 1,
      projectId: opts.projectId || "",
      title: topic.title || (opts.topicTitle || "My thesis"),
      months: months,
      startDate: isoDate(start),
      submissionDate: isoDate(addMonths(start, months - 1)),
      studyType: studyType,
      trial: trial,
      needed: needed,
      capacity: capacity,
      feasible: sample.feasible !== false ? true : false,
      checkpoints: checkpoints,
      plan: plan,
      done: {},
      createdAt: isoDate(new Date())
    };
  }

  function normalise(rec) {
    if (!rec || typeof rec !== "object" || !Array.isArray(rec.checkpoints)) return null;
    if (!Array.isArray(rec.plan)) rec.plan = [];
    if (!rec.done || typeof rec.done !== "object") rec.done = {};
    for (var i = 0; i < rec.checkpoints.length; i++) {
      var cp = rec.checkpoints[i];
      cp.done = !!rec.done[cp.id];
    }
    return rec;
  }

  function progress(rec) {
    rec = normalise(rec);
    if (!rec) return { total: 0, done: 0, pct: 0, next: null, currentMonth: 0 };
    var done = 0;
    var next = null;
    for (var i = 0; i < rec.checkpoints.length; i++) {
      if (rec.checkpoints[i].done) done++;
      else if (!next) next = rec.checkpoints[i];
    }
    var total = rec.checkpoints.length;
    var elapsed = monthDiff(parseDate(rec.startDate + "T00:00:00"), new Date());
    return {
      total: total,
      done: done,
      pct: total ? Math.round((done / total) * 100) : 0,
      next: next,
      currentMonth: clamp(elapsed + 1, 1, rec.months)
    };
  }

  function storageGet(key) {
    try {
      if (typeof localStorage === "undefined") return null;
      return localStorage.getItem(key);
    } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try {
      if (typeof localStorage === "undefined") return false;
      localStorage.setItem(key, value);
      return true;
    } catch (e) { return false; }
  }

  function get(pid) {
    if (!pid) return null;
    var raw = storageGet(KEY + pid);
    if (!raw) return null;
    try { return normalise(JSON.parse(raw)); } catch (e) { return null; }
  }

  function save(rec) {
    rec = normalise(rec);
    if (!rec || !rec.projectId) return false;
    return storageSet(KEY + rec.projectId, JSON.stringify(rec));
  }

  function remove(pid) {
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(KEY + pid);
    } catch (e) {}
  }

  function setDone(pid, id, done) {
    var rec = get(pid);
    if (!rec) return null;
    var found = false;
    for (var i = 0; i < rec.checkpoints.length; i++) {
      if (rec.checkpoints[i].id === id) {
        rec.checkpoints[i].done = !!done;
        rec.checkpoints[i].doneAt = done ? new Date().toISOString() : "";
        found = true;
      }
    }
    if (!found) return rec;
    if (done) rec.done[id] = true;
    else delete rec.done[id];
    save(rec);
    return rec;
  }

  function savedTopic(pid) {
    var raw = storageGet(TOPIC_KEY + pid);
    if (!raw) return null;
    try {
      var d = JSON.parse(raw);
      if (d && d.topic) return d;
    } catch (e) {}
    return null;
  }

  function fromTopic(pid, startDate) {
    var saved = savedTopic(pid);
    if (!saved) return null;
    var topic = saved.topic || {};
    var intake = saved.intake || {};
    return build({
      projectId: pid,
      months: intake.monthsLeft || topic.monthsNeeded || 12,
      studyType: topic.studyType || "",
      topic: topic,
      intake: intake,
      startDate: startDate || new Date()
    });
  }

  var API = {
    CHECKPOINTS: CHECKPOINTS,
    build: build,
    progress: progress,
    get: get,
    save: save,
    remove: remove,
    setDone: setDone,
    fromTopic: fromTopic,
    savedTopic: savedTopic,
    monthLabel: monthLabel,
    longDate: longDate,
    isoDate: isoDate,
    parseDate: parseDate,
    isTrial: isTrial
  };

  SMD.timeline = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
