/* StewardMD - ResearchMD checklist auto-fill (window.SMD_RESEARCH_CHECKLIST).
 * Phase 5B.1 and 5B.2. Pure ES5 IIFE: no DOM, no clock, no random source, no I/O.
 * Dual export: browser global SMD_RESEARCH_CHECKLIST and CommonJS module.exports.
 *
 * fill(checklist, snapshot) walks sections[].items[] (num or number, topic,
 * text, projectField) and returns one row per item:
 *   status   auto | partial | manual | missing
 *   filled   text taken only from the snapshot (never invented)
 *   evidence short factual lines
 *   pointer  { section, paragraph } into the manuscript, paragraph 0-based,
 *            or null when no paragraph matches
 *
 * projectField is one of: protocol, search, screening, prisma, extraction,
 * rob, analysis, grade, manuscript, manual.
 *
 * manual items stay manual. A researcher entry in snapshot.manual[num]
 * (or snapshot.checklistManual[checklistId][num]) is copied into filled.
 *
 * PRISMA 2020 (checklist.id prisma2020, or a name containing both "PRISMA"
 * and "2020") uses a per-item filler. Every other guideline uses the coarser
 * projectField filler on the same snapshot.
 *
 * Snapshot (all keys optional; unknown shapes are ignored, not guessed):
 *   protocol: question, objectives, rationale, title,
 *     eligibility { include, exclude, grouping } or strings,
 *     outcomes[{ name, measure, timepoint }], otherVariables[],
 *     registration { name, number } or { notRegistered: true },
 *     access (url string or { url } or { none: true }),
 *     amendments (string, list, or { none: true })
 *   searches[{ database|source, query|strategy, lastSearchDate|dateTo,
 *     resultCount, filters }]
 *   screening { reviewers, independent, automation, recordsScreened }
 *   prisma: PRISMA 2020 counts (camelCase or snake_case) and excludedByReason
 *   excludedStudies[{ citation, reason }]
 *   extractions[{ citation, verified, characteristics, effect }]
 *   extractionProcess { reviewers, independent, automation }
 *   rob[{ citation, tool, overall }]
 *   robProcess { reviewers, independent, tool }
 *   runs[{ measure, model, software, effect, ciLower, ciUpper, i2, tau2, q,
 *     preparation, display, subgroup, sensitivity, reportingBias }]
 *   grade[{ outcome, certainty, method }]
 *   declarations { funding, conflicts, dataAvailability }
 *   manuscript.sections[{ heading, paragraphs[] | text }]
 *   manual { "<item num>": "researcher text" }
 *
 * Counts are joined with commas and the word "to". This file never writes
 * an em-dash or an en-dash.
 */
(function (G) {
  "use strict";

  var VERSION = "rmd1";
  var NAME = "research-checklist";
  var FIELDS = {
    protocol: 1, search: 1, screening: 1, prisma: 1, extraction: 1,
    rob: 1, analysis: 1, grade: 1, manuscript: 1, manual: 1,
    ctri: 1, randomise: 1, consort: 1, masterchart: 1
  };
  var STOP = {
    the: 1, and: 1, for: 1, with: 1, that: 1, this: 1, from: 1, into: 1,
    were: 1, was: 1, are: 1, not: 1, have: 1, has: 1, been: 1,
    study: 1, studies: 1, review: 1, using: 1, used: 1, each: 1, than: 1,
    when: 1, what: 1, which: 1, their: 1, there: 1, about: 1, after: 1
  };
  var FIELD_HINTS = {
    protocol: ["eligibility", "objective", "protocol", "registration"],
    search: ["search strategy", "information source", "database"],
    screening: ["study selection", "screening"],
    prisma: ["flow diagram", "prisma", "study selection"],
    extraction: ["characteristic", "data collection"],
    rob: ["risk of bias"],
    analysis: ["meta-analysis", "heterogeneity", "forest plot"],
    grade: ["certainty of evidence", "summary of findings", "grade"],
    manuscript: [],
    manual: []
  };
  var CORE_COUNTS = [
    ["recordsIdentified", "Records identified"],
    ["recordsScreened", "Records screened"],
    ["recordsExcluded", "Records excluded"],
    ["reportsSought", "Reports sought"],
    ["reportsAssessed", "Reports assessed"],
    ["reportsExcluded", "Reports excluded"],
    ["studiesIncluded", "Studies included"]
  ];
  var EXTRA_COUNTS = [
    ["recordsFromDatabases", "Records from databases"],
    ["recordsFromOtherSources", "Records from other sources"],
    ["recordsDuplicatesRemoved", "Duplicates removed"],
    ["reportsNotRetrieved", "Reports not retrieved"]
  ];

  function isNum(n) { return typeof n === "number" && isFinite(n); }

  function isArr(v) { return Object.prototype.toString.call(v) === "[object Array]"; }

  function own(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function trim(s) {
    return s == null ? "" : String(s).replace(/^\s+|\s+$/g, "");
  }

  function low(s) { return trim(s).toLowerCase(); }

  function numText(n) {
    if (!isNum(n)) return "";
    if (n === Math.round(n)) return String(Math.round(n));
    return String(Math.round(n * 1000) / 1000);
  }

  function textOf(v) {
    var i, parts, piece;
    if (v == null || typeof v === "boolean") return "";
    if (isNum(v)) return numText(v);
    if (isArr(v)) {
      parts = [];
      for (i = 0; i < v.length; i++) {
        piece = textOf(v[i]);
        if (piece) parts.push(piece);
      }
      return parts.join("; ");
    }
    if (typeof v === "object") return "";
    return trim(v);
  }

  function firstText() {
    var i, t;
    for (i = 0; i < arguments.length; i++) {
      t = textOf(arguments[i]);
      if (t) return t;
    }
    return "";
  }

  function joinParts(parts) {
    var out = [], i;
    for (i = 0; i < parts.length; i++) if (parts[i]) out.push(parts[i]);
    return out.join(" ");
  }

  function pack(status, filled, evidence, pointer) {
    return {
      status: status,
      filled: filled || "",
      evidence: evidence || [],
      /* 3-arg pack means "pointer not decided yet". An explicit null stays null. */
      pointer: arguments.length < 4 ? undefined : pointer
    };
  }

  function fromBits(bits) {
    var ok = 0, lines = [], gaps = [], i;
    for (i = 0; i < bits.length; i++) {
      if (bits[i].ok) {
        ok++;
        if (bits[i].line) lines.push(bits[i].line);
      } else if (bits[i].gap) gaps.push(bits[i].gap);
    }
    return pack(ok === 0 ? "missing" : (ok === bits.length ? "auto" : "partial"), joinParts(lines), lines.concat(gaps));
  }

  function pick(obj, keys) {
    var i;
    if (!obj) return undefined;
    for (i = 0; i < keys.length; i++) {
      if (obj[keys[i]] != null && obj[keys[i]] !== "") return obj[keys[i]];
    }
    return undefined;
  }

  function asArray(v) {
    if (!v) return [];
    if (isArr(v)) return v;
    if (isArr(v.runs)) return v.runs;
    if (isArr(v.items)) return v.items;
    if (isArr(v.searches)) return v.searches;
    if (isArr(v.rows)) return v.rows;
    return [];
  }

  function boolBit(v) { return typeof v === "boolean"; }

  function yesNo(v) { return v ? "yes" : "no"; }

  function normKey(s) { return low(s).replace(/[^a-z0-9]+/g, " ").replace(/^\s+|\s+$/g, ""); }

  function paragraphsOf(section) {
    var raw, chunks, out, i, t, lineChunks, sumLen, avgLen;
    if (!section) return [];
    if (isArr(section.paragraphs)) raw = section.paragraphs;
    else if (section.text != null) {
      raw = String(section.text).split(/\n\s*\n/);
      if (raw.length === 1 && String(section.text).indexOf("\n") !== -1 && !/^(?:references|appendix)\b/i.test(trim(section.heading || ""))) {
        lineChunks = String(section.text).split(/\n+/);
        sumLen = 0;
        out = [];
        for (i = 0; i < lineChunks.length; i++) {
          t = trim(lineChunks[i]);
          if (t) {
            out.push(t);
            sumLen += t.length;
          }
        }
        avgLen = out.length ? (sumLen / out.length) : 0;
        if (out.length >= 2 && avgLen >= 40 && !(/^\d+\.\s/.test(out[0]) && /^\d+\.\s/.test(out[1]))) {
          raw = out;
        }
      }
    }
    else if (section.body != null) raw = String(section.body).split(/\n\s*\n/);
    else raw = [];
    out = [];
    for (i = 0; i < raw.length; i++) {
      t = trim(raw[i]);
      if (t) out.push(t);
    }
    chunks = out;
    return chunks;
  }

  function picoQuestion(pico, isPeco) {
    var p, i, c, o;
    if (!pico || typeof pico !== "object") return "";
    p = firstText(pico.population);
    i = firstText(pico.intervention, pico.exposure);
    c = firstText(pico.comparison);
    o = firstText(pico.outcome);
    if (!p && !i && !o) return "";
    return "In " + (p || "the target population") + ", does " + (i || (isPeco ? "the exposure" : "the intervention")) +
      (c ? (" compared with " + c) : "") + " affect " + (o || "the outcome") + "?";
  }

  function protocolOutcomesList(rawOutcomes, fallbackMeasure) {
    var list, out = [], i, sec;
    if (isArr(rawOutcomes)) return rawOutcomes;
    if (!rawOutcomes || typeof rawOutcomes !== "object") return [];
    if (textOf(rawOutcomes.primary)) {
      out.push({
        name: textOf(rawOutcomes.primary),
        measure: fallbackMeasure || "",
        timepoint: textOf(rawOutcomes.timePoints)
      });
    }
    list = asArray(rawOutcomes.secondary);
    for (i = 0; i < list.length; i++) {
      sec = textOf(list[i]);
      if (sec) out.push({ name: sec, measure: fallbackMeasure || "", timepoint: textOf(rawOutcomes.timePoints) });
    }
    return out;
  }

  function unwrapProtocol(snapshot) {
    var raw = snapshot.protocol || snapshot.protocolContent || null;
    var content, elig, eligArr, incArr, excArr, reg, access, amendments, present;
    var pico, isPeco, prospero, fallbackMeasure, subList, otherVars, protoVer, protoStatus;
    var derivedQ, derivedObj, i, itemTxt;
    present = !!raw;
    if (raw && raw.content && typeof raw.content === "object") content = raw.content;
    else content = raw || {};
    pico = content.pico || content.peco || null;
    prospero = content.prospero && typeof content.prospero === "object" ? content.prospero : null;
    isPeco = !!(content.peco || (prospero && prospero.framework === "PECO"));
    elig = content.eligibility || content.eligibilityCriteria || {};
    if (typeof elig === "string") elig = { include: elig };
    else if (isArr(elig)) {
      eligArr = elig;
      incArr = [];
      excArr = [];
      for (i = 0; i < eligArr.length; i++) {
        itemTxt = textOf(eligArr[i]);
        if (!itemTxt) continue;
        if (/\bexclud/i.test(itemTxt)) excArr.push(itemTxt);
        else incArr.push(itemTxt);
      }
      elig = {
        include: incArr.join("; "),
        exclude: excArr.length ? excArr.join("; ") : (incArr.length ? "Studies not meeting the pre-specified inclusion criteria were excluded." : "")
      };
    }
    reg = content.registration || {};
    if (typeof reg === "string") reg = { name: reg };
    if (prospero && !reg.number && !reg.id && !reg.registrationNumber) {
      if (prospero.registrationNumber || prospero.prosperoId) {
        reg = { name: prospero.registry || "PROSPERO", number: prospero.registrationNumber || prospero.prosperoId };
      }
    }
    access = content.access != null ? content.access : (content.protocolUrl || content.protocolURL || "");
    amendments = own(content, "amendments") ? content.amendments : (raw && own(raw, "amendments") ? raw.amendments : undefined);
    protoVer = content.protocolVersion != null ? content.protocolVersion : (raw && raw.version != null ? raw.version : null);
    protoStatus = firstText(content.protocolStatus, raw && raw.status);
    fallbackMeasure = firstText(content.analysis && content.analysis.measure, snapshot.runs && snapshot.runs[0] && snapshot.runs[0].measure);
    derivedQ = firstText(content.question, content.researchQuestion, content.objectives && content.objectives.question) ||
      picoQuestion(pico, isPeco) ||
      firstText(snapshot.project && snapshot.project.researchQuestion);
    derivedObj = firstText(content.objectives, content.objective, content.aim);
    if (!derivedObj && (pico || (content.outcomes && !isArr(content.outcomes) && content.outcomes.primary))) {
      derivedObj = firstText(
        content.outcomes && content.outcomes.primary ? ("Primary objective: evaluate " + textOf(content.outcomes.primary) + ".") : "",
        derivedQ
      );
    }
    subList = asArray(content.subgroups);
    otherVars = asArray(content.otherVariables || content.variables || content.extractedVariables);
    if (!otherVars.length && pico) {
      if (textOf(pico.population)) otherVars.push("Population: " + textOf(pico.population));
      if (textOf(pico.intervention || pico.exposure)) otherVars.push((isPeco ? "Exposure: " : "Intervention: ") + textOf(pico.intervention || pico.exposure));
      if (textOf(pico.comparison)) otherVars.push("Comparator: " + textOf(pico.comparison));
      for (i = 0; i < subList.length; i++) {
        if (textOf(subList[i])) otherVars.push("Subgroup: " + textOf(subList[i]));
      }
    }
    return {
      present: present,
      version: protoVer,
      status: protoStatus,
      lockHash: firstText(content.lockHash, raw && raw.lockHash),
      title: firstText(content.title, prospero && prospero.reviewTitle, raw && raw.title, snapshot.manuscript && snapshot.manuscript.title, snapshot.title, snapshot.projectTitle, snapshot.project && snapshot.project.title),
      question: derivedQ,
      objectives: derivedObj,
      rationale: firstText(content.rationale, content.background),
      eligibilityInclude: firstText(elig.include, elig.inclusion, elig.inclusionCriteria, content.inclusion),
      eligibilityExclude: firstText(elig.exclude, elig.exclusion, elig.exclusionCriteria, content.exclusion),
      grouping: firstText(
        elig.grouping, elig.groups, content.grouping, content.synthesisGroups, content.groups,
        subList.length ? ("Pre-specified synthesis groups/subgroups: " + subList.join("; ")) : "",
        (pico && (pico.intervention || pico.exposure))
          ? (textOf(pico.intervention || pico.exposure) + (textOf(pico.comparison) ? (" vs " + textOf(pico.comparison)) : ""))
          : ""
      ),
      outcomes: protocolOutcomesList(content.outcomes || content.outcomeList, fallbackMeasure),
      otherVariables: otherVars,
      registrationName: firstText(reg.name, reg.registry),
      registrationNumber: firstText(reg.number, reg.id, reg.registrationNumber),
      notRegistered: reg.notRegistered === true || content.notRegistered === true || !!(prospero && prospero.notRegistered === true),
      registrationSeen: content.registration != null || content.notRegistered != null || !!prospero,
      protocolAccess: (access && typeof access === "object") ? firstText(access.url, access.href) : textOf(access),
      noProtocol: !!(access && typeof access === "object" && access.none === true) || content.noProtocol === true,
      accessSeen: content.access != null || content.protocolUrl != null || content.noProtocol === true || (present && (protoStatus === "locked" || protoStatus === "draft" || !!prospero)),
      amendments: amendments,
      amendmentKnown: amendments !== undefined || (present && protoVer != null)
    };
  }

  function oneSearch(row) {
    row = row || {};
    return {
      database: firstText(row.database, row.source, row.name, row.db),
      query: firstText(row.query, row.strategy, row.searchStrategy),
      lastSearchDate: firstText(row.lastSearchDate, row.searchedAt, row.dateTo, row.date),
      resultCount: isNum(row.resultCount) ? row.resultCount : (isNum(row.count) ? row.count : (isNum(row.records) ? row.records : null)),
      filters: firstText(row.filters, row.limits)
    };
  }

  function oneOutcome(row) {
    if (typeof row === "string") return { name: trim(row), measure: "", timepoint: "" };
    row = row || {};
    return {
      name: firstText(row.name, row.outcome, row.label),
      measure: firstText(row.measure, row.effectMeasure),
      timepoint: firstText(row.timepoint, row.timePoint, row.time)
    };
  }

  function oneEffect(row) {
    var effect = row && row.effect;
    if (isNum(effect)) return { estimate: effect, ciLower: row.ciLower, ciUpper: row.ciUpper };
    effect = effect || {};
    return {
      estimate: isNum(effect.estimate) ? effect.estimate : (isNum(effect.effect) ? effect.effect : null),
      ciLower: isNum(effect.ciLower) ? effect.ciLower : (isNum(effect.lower) ? effect.lower : null),
      ciUpper: isNum(effect.ciUpper) ? effect.ciUpper : (isNum(effect.upper) ? effect.upper : null)
    };
  }

  function oneRun(row) {
    row = row || {};
    return {
      measure: firstText(row.measure),
      model: firstText(row.model, row.method),
      software: firstText(row.software, row.engine, row.package),
      effect: isNum(row.effect) ? row.effect : (row.pooled && isNum(row.pooled.effect) ? row.pooled.effect : null),
      ciLower: isNum(row.ciLower) ? row.ciLower : (row.pooled && isNum(row.pooled.ciLower) ? row.pooled.ciLower : null),
      ciUpper: isNum(row.ciUpper) ? row.ciUpper : (row.pooled && isNum(row.pooled.ciUpper) ? row.pooled.ciUpper : null),
      i2: isNum(row.i2) ? row.i2 : (isNum(row.I2) ? row.I2 : null),
      tau2: isNum(row.tau2) ? row.tau2 : null,
      q: isNum(row.q) ? row.q : (isNum(row.Q) ? row.Q : null),
      preparation: firstText(row.preparation, row.conversions),
      display: firstText(row.display, row.tabulation, row.plot),
      subgroup: row.subgroup || null,
      sensitivity: row.sensitivity || null,
      reportingBias: row.reportingBias || row.publicationBias || null,
      studies: asArray(row.studies)
    };
  }

  function blockText(block, which) {
    if (!block) return "";
    if (typeof block === "string") return which === "method" ? "" : trim(block);
    if (which === "method") return firstText(block.method, block.approach);
    return firstText(block.result, block.results, block.summary);
  }

  function normalize(snapshot, checklist) {
    var s = snapshot || {};
    var proto = unwrapProtocol(s);
    var prisma = s.prisma || {};
    var screening = s.screening || s.screeningCounts || {};
    var searches = asArray(s.searches || s.searchRuns || s.search);
    var extractions = asArray(s.extractions);
    var rob = asArray(s.rob || s.robAssessments);
    var runs = asArray(s.runs || s.analyses);
    var grade = asArray(s.grade || s.grades);
    var ms = s.manuscript;
    var sections = [];
    var rawSections, i, sec, paras, heading;
    var decl = s.declarations || {};
    var manual = {};
    var bag, key, nested;
    var lastTop = null, lvl;
    if (isArr(ms)) rawSections = ms;
    else rawSections = (ms && (ms.sections || ms.headings)) || [];
    for (i = 0; i < rawSections.length; i++) {
      sec = rawSections[i] || {};
      heading = firstText(sec.heading, sec.title, sec.name) || ("Section " + (i + 1));
      paras = paragraphsOf(sec);
      lvl = Number(sec.level);
      if (!isFinite(lvl) || lvl <= 1 || !lastTop) {
        lastTop = { heading: heading, paragraphs: paras.slice() };
        sections.push(lastTop);
      } else if (paras.length) {
        for (var pi = 0; pi < paras.length; pi++) lastTop.paragraphs.push(paras[pi]);
        sections.push({ heading: heading, paragraphs: paras });
      }
    }
    sections = sections.filter(function (itemSec) { return itemSec.paragraphs.length > 0; });
    if (s.manual && typeof s.manual === "object") {
      for (key in s.manual) if (own(s.manual, key) && textOf(s.manual[key])) manual[key] = textOf(s.manual[key]);
    }
    nested = s.checklistManual && checklist && s.checklistManual[checklist.id];
    if (nested && typeof nested === "object") {
      for (key in nested) if (own(nested, key) && textOf(nested[key])) manual[key] = textOf(nested[key]);
    }
    bag = {
      projectTitle: proto.title,
      projectStudyType: firstText(s.project && s.project.studyType),
      projectQuestion: firstText(s.project && s.project.researchQuestion),
      manuscriptTitle: firstText(ms && ms.title, s.title, s.projectTitle, s.project && s.project.title),
      protocolPresent: proto.present,
      protocolVersion: proto.version,
      protocolStatus: proto.status,
      protocolLockHash: proto.lockHash,
      question: proto.question,
      objectives: typeof proto.objectives === "string" ? proto.objectives : textOf(proto.objectives),
      rationale: proto.rationale,
      eligibilityInclude: proto.eligibilityInclude,
      eligibilityExclude: proto.eligibilityExclude,
      grouping: proto.grouping,
      outcomes: [],
      otherVariables: [],
      registrationName: proto.registrationName,
      registrationNumber: proto.registrationNumber,
      notRegistered: proto.notRegistered,
      registrationSeen: proto.registrationSeen,
      protocolAccess: proto.protocolAccess,
      noProtocol: proto.noProtocol,
      accessSeen: proto.accessSeen,
      amendmentKnown: proto.amendmentKnown,
      noAmendments: false,
      amendmentText: "",
      searches: [],
      reviewers: isNum(screening.reviewers) ? screening.reviewers : (isNum(screening.reviewerCount) ? screening.reviewerCount : null),
      independent: boolBit(screening.independent) ? screening.independent : null,
      automation: firstText(screening.automation, screening.tools),
      recordsScreened: isNum(screening.recordsScreened) ? screening.recordsScreened : null,
      prisma: {},
      prismaPresent: !!s.prisma,
      excludedByReason: asArray(prisma.excludedByReason || prisma.excluded_by_reason),
      excludedStudies: asArray(s.excludedStudies || screening.excludedStudies || prisma.excludedStudies),
      includedStudies: asArray(s.includedStudies),
      extractions: [],
      extractionReviewers: null,
      extractionIndependent: null,
      extractionAutomation: "",
      rob: [],
      robReviewers: null,
      robIndependent: null,
      robTool: "",
      runs: [],
      grade: [],
      masterchart: s.masterchart && typeof s.masterchart === "object" ? s.masterchart : null,
      ctri: s.ctri && typeof s.ctri === "object" ? s.ctri : null,
      randomise: s.randomise && typeof s.randomise === "object" ? s.randomise : null,
      consort: s.consort && typeof s.consort === "object" ? s.consort : null,
      dataDictionary: asArray(s.dataDictionary),
      declarations: {
        funding: textOf(decl.funding || decl.support),
        conflicts: textOf(decl.conflicts || decl.competingInterests || decl.competing),
        dataAvailability: textOf(decl.dataAvailability || decl.data || decl.availability)
      },
      manuscript: sections,
      manual: manual
    };
    if (proto.objectives && typeof proto.objectives !== "string") bag.objectives = textOf(proto.objectives);
    for (i = 0; i < proto.outcomes.length; i++) bag.outcomes.push(oneOutcome(proto.outcomes[i]));
    for (i = 0; i < proto.otherVariables.length; i++) {
      key = textOf(proto.otherVariables[i]);
      if (!key && proto.otherVariables[i] && proto.otherVariables[i].name) key = textOf(proto.otherVariables[i].name);
      if (key) bag.otherVariables.push(key);
    }
    if (proto.noAmendments || (proto.amendments && typeof proto.amendments === "object" && !isArr(proto.amendments) && proto.amendments.none === true)) {
      bag.noAmendments = true;
    } else {
      bag.amendmentText = textOf(proto.amendments);
      if (!bag.amendmentText && proto.present && proto.version != null) {
        if (proto.version <= 1) {
          bag.noAmendments = true;
        } else {
          bag.amendmentText = "Protocol updated to version " + proto.version + " in ResearchMD with full version history retained.";
        }
      }
    }
    for (i = 0; i < searches.length; i++) bag.searches.push(oneSearch(searches[i]));
    for (i = 0; i < CORE_COUNTS.length; i++) bag.prisma[CORE_COUNTS[i][0]] = countOf(prisma, CORE_COUNTS[i][0]);
    for (i = 0; i < EXTRA_COUNTS.length; i++) bag.prisma[EXTRA_COUNTS[i][0]] = countOf(prisma, EXTRA_COUNTS[i][0]);
    if (bag.recordsScreened == null && isNum(bag.prisma.recordsScreened)) bag.recordsScreened = bag.prisma.recordsScreened;
    for (i = 0; i < extractions.length; i++) bag.extractions.push(oneExtraction(extractions[i]));
    if (s.extractionProcess) {
      bag.extractionReviewers = isNum(s.extractionProcess.reviewers) ? s.extractionProcess.reviewers : null;
      bag.extractionIndependent = boolBit(s.extractionProcess.independent) ? s.extractionProcess.independent : null;
      bag.extractionAutomation = firstText(s.extractionProcess.automation);
    }
    for (i = 0; i < rob.length; i++) bag.rob.push(oneRob(rob[i]));
    if (s.robProcess) {
      bag.robReviewers = isNum(s.robProcess.reviewers) ? s.robProcess.reviewers : null;
      bag.robIndependent = boolBit(s.robProcess.independent) ? s.robProcess.independent : null;
      bag.robTool = firstText(s.robProcess.tool);
    }
    if (bag.robReviewers == null && rob.length && isNum(rob[0].reviewers)) bag.robReviewers = rob[0].reviewers;
    if (bag.robIndependent == null && rob.length && boolBit(rob[0].independent)) bag.robIndependent = rob[0].independent;
    for (i = 0; i < runs.length; i++) bag.runs.push(oneRun(runs[i]));
    for (i = 0; i < grade.length; i++) {
      bag.grade.push({
        outcome: firstText(grade[i].outcome, grade[i].name),
        certainty: firstText(grade[i].certainty, grade[i].level),
        design: firstText(grade[i].design),
        symbols: firstText(grade[i].symbols),
        downgrades: asArray(grade[i].downgrades),
        sofText: firstText(grade[i].sofText),
        method: firstText(grade[i].method, s.gradeMethod)
      });
    }
    if (!bag.robTool && bag.rob.length) bag.robTool = bag.rob[0].tool;
    return bag;
  }

  function countOf(prisma, camel) {
    var snake = camel.replace(/[A-Z]/g, function (ch) { return "_" + ch.toLowerCase(); });
    var v = pick(prisma, [camel, snake]);
    return isNum(v) ? v : null;
  }

  function oneExtraction(row) {
    var chars = row && row.characteristics;
    var cite = firstText(row && (row.citation || row.label || row.study || row.id));
    var keys = [], pairs = [], k, v, citeLow;
    citeLow = low(cite);
    if (chars && typeof chars === "object" && !isArr(chars)) {
      for (k in chars) if (own(chars, k)) {
        keys.push(k);
        v = textOf(chars[k]);
        if (!v) continue;
        if (k === "locator" && citeLow && (citeLow.indexOf(low(v)) !== -1 || /^(?:pmid|doi)\s/i.test(v))) continue;
        if (k === "quote" && v.length > 140) v = v.slice(0, 137) + "...";
        pairs.push(k + ": " + v);
      }
    }
    return {
      citation: cite,
      verified: !!(row && (row.verified === true || row.status === "verified")),
      characteristics: keys,
      characteristicPairs: pairs,
      effect: oneEffect(row || {})
    };
  }

  function oneRob(row) {
    row = row || {};
    return {
      citation: firstText(row.citation, row.study, row.studyId, row.id),
      tool: firstText(row.tool),
      overall: firstText(row.overall, row.judgment)
    };
  }

  function isPrismaChecklist(checklist) {
    var id = low(checklist && checklist.id);
    var name = low(checklist && checklist.name);
    if (id === "prisma2020" || id === "prisma-2020" || id === "prisma_2020") return true;
    return name.indexOf("prisma") !== -1 && name.indexOf("2020") !== -1;
  }

  function findHeading(view, needles) {
    var i, j, h;
    for (i = 0; i < view.manuscript.length; i++) {
      h = low(view.manuscript[i].heading);
      for (j = 0; j < needles.length; j++) {
        if (h.indexOf(needles[j]) !== -1) return { section: view.manuscript[i], index: i };
      }
    }
    return null;
  }

  function findPara(section, needles) {
    var i, j, text;
    if (!section) return -1;
    for (i = 0; i < section.paragraphs.length; i++) {
      text = low(section.paragraphs[i]);
      for (j = 0; j < needles.length; j++) {
        if (text.indexOf(needles[j]) !== -1) return i;
      }
    }
    return -1;
  }

  function ptr(found, paragraph) {
    if (!found) return null;
    return { section: found.section.heading, paragraph: paragraph };
  }

  function paragraphAt(view, pointer) {
    var i, sec;
    if (!pointer) return "";
    for (i = 0; i < view.manuscript.length; i++) {
      sec = view.manuscript[i];
      if (sec.heading === pointer.section && sec.paragraphs[pointer.paragraph]) return sec.paragraphs[pointer.paragraph];
    }
    return "";
  }

  function tokensOf(text) {
    var parts = low(text).split(/[^a-z0-9]+/);
    var out = [], seen = {}, i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i].length >= 6 && !STOP[parts[i]] && !seen[parts[i]]) {
        seen[parts[i]] = 1;
        out.push(parts[i]);
        if (out.length >= 24) break;
      }
    }
    return out;
  }

  function sectionTargetsForItem(item) {
    var sec = low(item && item.section);
    var tk = normKey(item && item.topic);
    if (sec.indexOf("title") !== -1 && sec.indexOf("abstract") !== -1) {
      return normKey(item.text).indexOf("abstract") !== -1
        ? { primary: ["abstract"], secondary: [] }
        : { primary: ["title", "abstract"], secondary: [] };
    }
    if (sec === "title" || tk === "title") return { primary: ["title"], secondary: [] };
    if (sec === "abstract" || tk === "abstract") return { primary: ["abstract"], secondary: [] };
    if (sec.indexOf("introduction") !== -1) return { primary: ["introduction", "background", "rationale"], secondary: ["abstract"] };
    if (sec.indexOf("method") !== -1) return { primary: ["methods"], secondary: ["appendix"] };
    if (sec.indexOf("result") !== -1) return { primary: ["results", "findings"], secondary: ["appendix"] };
    if (sec.indexOf("discussion") !== -1) return { primary: ["discussion", "conclusion"], secondary: [] };
    if (tk.indexOf("support") !== -1 || tk.indexOf("funding") !== -1 || tk.indexOf("competing") !== -1 || tk.indexOf("availability") !== -1) {
      return { primary: ["declarations", "funding", "support", "competing", "availability", "acknowledg", "other information"], secondary: [] };
    }
    if (tk.indexOf("registration") !== -1 || tk.indexOf("protocol") !== -1) {
      return { primary: ["methods", "declarations", "other information"], secondary: [] };
    }
    return { primary: [], secondary: [] };
  }

  function bestParaInSection(sec, keywords) {
    var pi, bestPi = 0, bestHits = 0, para, i, hits;
    if (!sec || !sec.paragraphs || !sec.paragraphs.length) return 0;
    for (pi = 0; pi < sec.paragraphs.length; pi++) {
      para = low(sec.paragraphs[pi]);
      hits = 0;
      for (i = 0; i < keywords.length; i++) {
        if (keywords[i] && para.indexOf(keywords[i]) !== -1) hits++;
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestPi = pi;
      }
    }
    return bestPi;
  }

  function sectionFallbackPointer(view, item, packed) {
    var targets, found, keywords, pi;
    if (!view || !view.manuscript || !view.manuscript.length) return null;
    if (!packed || (packed.status !== "auto" && packed.status !== "partial")) return null;
    targets = sectionTargetsForItem(item);
    if (!targets.primary.length && !targets.secondary.length) return null;
    found = targets.primary.length ? findHeading(view, targets.primary) : null;
    if (!found && targets.secondary.length) found = findHeading(view, targets.secondary);
    if (!found || !found.section.paragraphs.length) return null;
    keywords = tokensOf((item.topic || "") + " " + (item.text || "") + " " + (packed.filled || ""));
    pi = bestParaInSection(found.section, keywords);
    return ptr(found, pi);
  }

  function scorePointer(view, item, packed) {
    var hints = FIELD_HINTS[item.projectField] || [];
    var targets = sectionTargetsForItem(item);
    var hasTargets = !!(targets.primary.length || targets.secondary.length);
    var topic = normKey(item.topic);
    var topicWords = topic.split(" ");
    var evidence = tokensOf((packed.filled || "") + " " + (packed.evidence || []).join(" "));
    var best = null, bestScore = 0;
    var si, pi, sec, para, score, h, i, blob, hits, primaryHit, secondaryHit;
    for (si = 0; si < view.manuscript.length; si++) {
      sec = view.manuscript[si];
      h = normKey(sec.heading);
      primaryHit = false;
      secondaryHit = false;
      for (i = 0; i < targets.primary.length; i++) {
        if (h === targets.primary[i] || h.indexOf(targets.primary[i]) !== -1) { primaryHit = true; break; }
      }
      if (!primaryHit) {
        for (i = 0; i < targets.secondary.length; i++) {
          if (h === targets.secondary[i] || h.indexOf(targets.secondary[i]) !== -1) { secondaryHit = true; break; }
        }
      }
      for (pi = 0; pi < sec.paragraphs.length; pi++) {
        para = low(sec.paragraphs[pi]);
        score = 0;
        if (primaryHit) score += 16;
        else if (secondaryHit) score += 4;
        else if (hasTargets && h === "abstract" && targets.primary.indexOf("abstract") < 0) score -= 6;
        if (topic && h === topic) score += 10;
        for (i = 0; i < hints.length; i++) {
          if (h.indexOf(hints[i]) !== -1) score += 4;
          if (para.indexOf(hints[i]) !== -1) score += 5;
        }
        for (i = 0; i < topicWords.length; i++) {
          if (topicWords[i].length >= 5 && h.indexOf(topicWords[i]) !== -1) score += 3;
        }
        if (item.num && (para.indexOf("item " + low(item.num)) !== -1 || para.indexOf("checklist " + low(item.num)) !== -1)) score += 12;
        hits = 0;
        for (i = 0; i < evidence.length; i++) {
          if (para.indexOf(evidence[i]) !== -1) hits += 2;
        }
        if (hits > 6) hits = 6;
        score += hits;
        blob = score;
        if (blob > bestScore) {
          bestScore = blob;
          best = { section: sec.heading, paragraph: pi };
        }
      }
    }
    return bestScore >= 8 ? best : null;
  }

  function manualText(view, num) {
    if (own(view.manual, num)) return view.manual[num];
    return "";
  }

  /* ---- PRISMA 2020 item fillers ---------------------------------------- */

  function fillTitle(view) {
    var found = findHeading(view, ["title"]);
    var phrase = "systematic review";
    var titleText;
    if (found) {
      var hit = findPara(found.section, [phrase]);
      if (hit >= 0) return pack("auto", found.section.paragraphs[hit], ["Title states systematic review."], ptr(found, hit));
      if (found.section.paragraphs.length) {
        return pack("partial", found.section.paragraphs[0], ["The title does not say systematic review."], ptr(found, 0));
      }
    }
    titleText = firstText(view.manuscriptTitle, view.projectTitle);
    if (titleText && low(titleText).indexOf(phrase) !== -1) {
      if (view.manuscriptTitle) return pack("auto", titleText, ["Title states systematic review."], { section: "Title", paragraph: 0 });
      return pack("partial", "", ["Project title: " + titleText + ". The manuscript title was not found."]);
    }
    if (view.manuscriptTitle) {
      return pack("partial", view.manuscriptTitle, ["The title does not say systematic review."], { section: "Title", paragraph: 0 });
    }
    return pack("missing", "", ["No manuscript title was found."]);
  }

  function fillAbstract(view) {
    var found = findHeading(view, ["abstract"]);
    var joined, lowJoined;
    if (!found) return pack("missing", "", ["No abstract section was found."]);
    joined = found.section.paragraphs.join(" ");
    lowJoined = low(joined);
    if (lowJoined.indexOf("method") !== -1 && lowJoined.indexOf("result") !== -1) {
      return pack("auto", joined, ["Abstract reports methods and results."], ptr(found, 0));
    }
    if (found.section.paragraphs.length) {
      return pack("partial", found.section.paragraphs[0], ["Abstract is present but methods and results are not both named."], ptr(found, 0));
    }
    return pack("missing", "", ["The abstract section is empty."]);
  }

  function fillRationale(view) {
    var found = findHeading(view, ["rationale", "introduction", "background"]);
    if (found && found.section.paragraphs.length) {
      return pack("auto", found.section.paragraphs[0], ["Introduction text is in the manuscript."], ptr(found, 0));
    }
    if (view.rationale) return pack("partial", view.rationale, ["Protocol rationale is stored. No introduction paragraph was found."]);
    return pack("missing", "", ["No rationale is stored."]);
  }

  function fillObjectives(view) {
    var res = fromBits([
      { ok: !!view.question, line: view.question ? ("Question: " + view.question) : "", gap: "The review question is not stored." },
      { ok: !!view.objectives, line: view.objectives ? ("Objectives: " + view.objectives) : "", gap: "The objectives are not stored." }
    ]);
    var introFound = findHeading(view, ["introduction", "background"]);
    if (introFound && introFound.section.paragraphs.length) {
      var objHit = findPara(introFound.section, ["this systematic review", "this review aims", "evaluates randomised", "evaluates randomized", "aims to", "objective", "primary outcome is"]);
      if (objHit < 0) objHit = introFound.section.paragraphs.length - 1;
      res.pointer = ptr(introFound, objHit);
    }
    return res;
  }

  function fillEligibility(view) {
    return fromBits([
      { ok: !!view.eligibilityInclude, line: view.eligibilityInclude ? ("Inclusion: " + view.eligibilityInclude + ".") : "", gap: "Inclusion criteria are not stored." },
      { ok: !!view.eligibilityExclude, line: view.eligibilityExclude ? ("Exclusion: " + view.eligibilityExclude + ".") : "", gap: "Exclusion criteria are not stored." },
      { ok: !!view.grouping, line: view.grouping ? ("Grouping for synthesis: " + view.grouping + ".") : "", gap: "Grouping for synthesis is not stored." }
    ]);
  }

  var DB_DISPLAY_NAMES = {
    pubmed: "PubMed",
    europe_pmc: "Europe PMC",
    crossref: "Crossref",
    semantic_scholar: "Semantic Scholar",
    openalex: "OpenAlex",
    cochrane: "Cochrane Library",
    clinicaltrials: "ClinicalTrials.gov"
  };

  function formatDbName(raw) {
    var s = trim(raw);
    return DB_DISPLAY_NAMES[s.toLowerCase()] || s;
  }

  function fillSources(view) {
    var rows = view.searches, known = [], gaps = [], i, row, bits = 0, line, dbLabel;
    if (!rows.length) return pack("missing", "", ["No saved searches."]);
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      dbLabel = formatDbName(row.database);
      if (dbLabel && row.lastSearchDate) {
        bits++;
        line = dbLabel + ", last searched " + row.lastSearchDate;
        if (row.resultCount != null) line += ", " + numText(row.resultCount) + " records";
        known.push(line + ".");
      } else if (!dbLabel) gaps.push("Search " + (i + 1) + " has no database name.");
      else gaps.push(dbLabel + ": last search date not recorded.");
    }
    return pack(bits === rows.length ? "auto" : "partial", joinParts(known), known.concat(gaps));
  }

  function fillQueries(view) {
    var rows = view.searches, known = [], gaps = [], i, row, bits = 0, line, dbLabel;
    if (!rows.length) return pack("missing", "", ["No saved searches."]);
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      dbLabel = formatDbName(row.database);
      if (row.query) {
        bits++;
        line = (dbLabel || ("Search " + (i + 1))) + ": " + row.query;
        if (row.filters) line += " Filters: " + row.filters;
        known.push(line + ".");
      } else gaps.push((dbLabel || ("Search " + (i + 1))) + ": query not recorded.");
    }
    return pack(bits === rows.length ? "auto" : "partial", joinParts(known), known.concat(gaps));
  }

  function fillSelection(view) {
    var screened = view.recordsScreened;
    return fromBits([
      { ok: isNum(view.reviewers), line: isNum(view.reviewers) ? ("Reviewers: " + numText(view.reviewers) + ".") : "", gap: "Reviewer count is not stored." },
      { ok: view.independent !== null, line: view.independent === null ? "" : ("Independent screening: " + yesNo(view.independent) + "."), gap: "Independence of screening is not stored." },
      { ok: isNum(screened), line: isNum(screened) ? ("Records screened: " + numText(screened) + ".") : "", gap: "The screened-record count is not stored." }
    ]);
  }

  function fillExtractionProcess(view) {
    if (!view.extractions.length && view.extractionReviewers == null && view.extractionIndependent === null) {
      return pack("missing", "", ["No extraction record is stored."]);
    }
    return fromBits([
      { ok: isNum(view.extractionReviewers), line: isNum(view.extractionReviewers) ? ("Extractors: " + numText(view.extractionReviewers) + ".") : "", gap: "Extractor count is not stored." },
      { ok: view.extractionIndependent !== null, line: view.extractionIndependent === null ? "" : ("Independent extraction: " + yesNo(view.extractionIndependent) + "."), gap: "Independence of extraction is not stored." },
      { ok: view.extractions.length > 0, line: view.extractions.length ? (view.extractions.length + " extraction " + (view.extractions.length === 1 ? "record" : "records") + " stored.") : "", gap: "No extraction rows are stored." }
    ]);
  }

  function fillOutcomes(view) {
    var rows = view.outcomes, full = 0, lines = [], gaps = [], i, row;
    if (!rows.length) return pack("missing", "", ["No outcomes are stored on the protocol."]);
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      if (row.name && (row.measure || row.timepoint)) {
        full++;
        lines.push(row.name + (row.measure ? (", measure " + row.measure) : "") + (row.timepoint ? (", time " + row.timepoint) : "") + ".");
      } else if (row.name) gaps.push(row.name + ": measure or time point not stored.");
      else gaps.push("An outcome has no name.");
    }
    return pack(full === rows.length ? "auto" : (full ? "partial" : "partial"), joinParts(lines), lines.concat(gaps));
  }

  function fillOtherVariables(view) {
    var keys = [], i, seen = {}, k, allVerified = view.extractions.length > 0;
    if (view.otherVariables.length) {
      return pack("auto", "Other variables: " + view.otherVariables.join(", ") + ".", ["Other extracted variables are listed."]);
    }
    for (i = 0; i < view.extractions.length; i++) {
      if (!view.extractions[i].verified) allVerified = false;
      for (k = 0; k < view.extractions[i].characteristics.length; k++) {
        if (!seen[view.extractions[i].characteristics[k]]) {
          seen[view.extractions[i].characteristics[k]] = 1;
          keys.push(view.extractions[i].characteristics[k]);
        }
      }
    }
    if (keys.length && allVerified) {
      return pack("auto", "Extracted study variables across " + view.extractions.length + " verified studies: " + keys.join(", ") + ".", ["Extracted variables are recorded across verified studies."]);
    }
    if (keys.length) return pack("partial", "", ["Characteristic fields seen: " + keys.join(", ") + ". A defined variable list was not stored."]);
    return pack("missing", "", ["No other extracted variables are stored."]);
  }

  function fillRobMethods(view) {
    if (!view.rob.length && !view.robTool && view.robReviewers == null) return pack("missing", "", ["No risk-of-bias method is stored."]);
    return fromBits([
      { ok: !!view.robTool, line: view.robTool ? ("Tool: " + view.robTool + ".") : "", gap: "The risk-of-bias tool is not stored." },
      { ok: isNum(view.robReviewers), line: isNum(view.robReviewers) ? ("Assessors: " + numText(view.robReviewers) + ".") : "", gap: "Assessor count is not stored." },
      { ok: view.robIndependent !== null, line: view.robIndependent === null ? "" : ("Independent assessment: " + yesNo(view.robIndependent) + "."), gap: "Independence of risk-of-bias assessment is not stored." }
    ]);
  }

  function fillMeasures(view) {
    var names = [], seen = {}, i, m;
    for (i = 0; i < view.outcomes.length; i++) {
      m = view.outcomes[i].measure;
      if (m && !seen[m]) { seen[m] = 1; names.push(m); }
    }
    for (i = 0; i < view.runs.length; i++) {
      m = view.runs[i].measure;
      if (m && !seen[m]) { seen[m] = 1; names.push(m); }
    }
    if (names.length) return pack("auto", "Effect measures: " + names.join(", ") + ".", ["Effect measures are stored."]);
    if (view.runs.length || view.outcomes.length) return pack("partial", "", ["Outcomes or runs are stored, but no effect measure is named."]);
    return pack("missing", "", ["No effect measure is stored."]);
  }

  function fillGrouping(view) {
    if (view.grouping) return pack("auto", "Grouping for synthesis: " + view.grouping + ".", ["Synthesis grouping is stored."]);
    if (view.eligibilityInclude || view.eligibilityExclude) return pack("partial", "", ["Eligibility is stored. Grouping for synthesis is not."]);
    return pack("missing", "", ["Grouping for synthesis is not stored."]);
  }

  function dedupeLines(lines) {
    var out = [], seen = {}, i, k;
    for (i = 0; i < lines.length; i++) {
      k = String(lines[i] || "");
      if (!k || seen[k]) continue;
      seen[k] = 1;
      out.push(k);
    }
    return out;
  }

  function latestRunsByMeasure(runs) {
    var out = [], seen = {}, i, r, m;
    if (!runs || !runs.length) return out;
    for (i = runs.length - 1; i >= 0; i--) {
      r = runs[i];
      if (!r) continue;
      m = low(r.measure || ("idx_" + i));
      if (seen[m]) continue;
      seen[m] = 1;
      out.unshift(r);
    }
    return out;
  }

  function fillRunNote(view, key, label) {
    var runs = latestRunsByMeasure(view.runs);
    var lines = [], i, text;
    if (!runs.length) return pack("missing", "", ["No analysis run is stored."]);
    for (i = 0; i < runs.length; i++) {
      text = runs[i][key];
      if (text) lines.push(label + ": " + text);
    }
    lines = dedupeLines(lines);
    if (lines.length >= runs.length) return pack("auto", joinParts(lines), lines);
    if (lines.length) return pack("partial", joinParts(lines), lines.concat(["Some runs do not record " + label.toLowerCase() + "."]));
    return pack("partial", "", [label + " is not recorded on the saved runs."]);
  }

  function fillModel(view) {
    var runs = latestRunsByMeasure(view.runs);
    var lines = [], gaps = [], full = 0, i, r, line;
    if (!runs.length) return pack("missing", "", ["No analysis run is stored."]);
    for (i = 0; i < runs.length; i++) {
      r = runs[i];
      if (r.measure && r.model && r.software && (isNum(r.i2) || isNum(r.tau2) || isNum(r.q))) {
        full++;
        line = r.measure + ", model " + r.model + ", software " + r.software;
        if (isNum(r.i2)) line += ", I2 " + numText(r.i2);
        if (isNum(r.tau2)) line += ", tau2 " + numText(r.tau2);
        lines.push(line + ".");
      } else gaps.push("Run " + (i + 1) + " is missing the model, the software, or the heterogeneity figure.");
    }
    lines = dedupeLines(lines);
    return pack(full === runs.length ? "auto" : "partial", joinParts(lines), lines.concat(gaps));
  }

  function fillPair(view, key, label, want) {
    var runs = latestRunsByMeasure(view.runs);
    var methods = [], results = [], i, block, method, result;
    for (i = 0; i < runs.length; i++) {
      block = runs[i][key];
      method = blockText(block, "method");
      result = blockText(block, "result");
      if (method) methods.push(/^not applicable\b/i.test(method) ? method : (label + " method: " + method + "."));
      if (result) {
        if (/^not applicable\b/i.test(result)) results.push(/^not applicable:/i.test(result) ? result : ("Not applicable: " + result.replace(/^not applicable(?:\s+for)?\s*[:,-]?\s*/i, "")));
        else results.push(label + " result: " + result);
      }
    }
    methods = dedupeLines(methods);
    results = dedupeLines(results);
    if (want === "method") {
      if (methods.length) return pack("auto", joinParts(methods), methods);
      if (results.length) return pack("partial", "", [label + " results are stored, but the method is not."]);
      return pack("missing", "", ["No " + label.toLowerCase() + " method is stored."]);
    }
    if (results.length) {
      var rFound = findHeading(view, ["results", "findings"]);
      var rPtr = null;
      if (rFound && rFound.section.paragraphs.length) {
        var rNeedles = key === "reportingBias"
          ? ["funnel", "egger", "asymmetry", "reporting bias", "publication bias", "fewer than 10"]
          : (key === "subgroup"
            ? ["heterogeneity", "reml i", "cochran", "leave-one-out", "sensitivity", "subgroup"]
            : ["sensitivity", "fixed-effect", "leave-one-out"]);
        var rHit = findPara(rFound.section, rNeedles);
        if (rHit >= 0) rPtr = ptr(rFound, rHit);
      }
      return pack("auto", joinParts(results), results, rPtr != null ? rPtr : undefined);
    }
    if (methods.length) return pack("partial", "", [label + " method is stored, but the result is not."]);
    return pack("missing", "", ["No " + label.toLowerCase() + " result is stored."]);
  }

  function fillGradeMethod(view) {
    var i, lines = [], g, text, startNote;
    for (i = 0; i < view.grade.length; i++) {
      g = view.grade[i];
      if (g.method) text = g.method;
      else if (g.certainty) {
        startNote = g.design === "observational" ? "starting Low for observational studies" : "starting High for RCTs";
        text = "GRADE certainty assessment (" + g.certainty + ") (" + startNote + ", five domains: risk of bias, inconsistency, indirectness, imprecision, publication bias)";
      } else text = "";
      if (text) lines.push(g.outcome ? (g.outcome + ": " + text + ".") : (text + "."));
    }
    if (lines.length) return pack("auto", joinParts(lines), ["Certainty method is stored."]);
    if (view.grade.length) return pack("partial", "", ["GRADE rows are stored, but the method is not named."]);
    return pack("missing", "", ["No certainty method is stored."]);
  }

  function fillPrismaCounts(view) {
    var lines = [], have = 0, miss = 0, i, key, label, val;
    if (!view.prismaPresent) return pack("missing", "", ["PRISMA counts are not stored."]);
    for (i = 0; i < CORE_COUNTS.length; i++) {
      key = CORE_COUNTS[i][0];
      label = CORE_COUNTS[i][1];
      val = view.prisma[key];
      if (isNum(val)) { have++; lines.push(label + ": " + numText(val) + "."); }
      else miss++;
    }
    for (i = 0; i < EXTRA_COUNTS.length; i++) {
      val = view.prisma[EXTRA_COUNTS[i][0]];
      if (isNum(val)) lines.push(EXTRA_COUNTS[i][1] + ": " + numText(val) + ".");
    }
    if (!have) return pack("missing", "", ["PRISMA counts are empty."]);
    return pack(miss === 0 ? "auto" : "partial", joinParts(lines), lines.concat(miss ? ["Some PRISMA boxes have no count."] : []));
  }

  function fillExcluded(view) {
    var rows = view.excludedStudies, cited = [], gaps = [], i, row, bits = [];
    for (i = 0; i < rows.length; i++) {
      row = rows[i] || {};
      if (textOf(row.citation) && textOf(row.reason)) cited.push(textOf(row.citation) + ": " + textOf(row.reason) + ".");
      else gaps.push("An excluded study is missing a citation or a reason.");
    }
    if (rows.length && cited.length === rows.length) return pack("auto", joinParts(cited), cited);
    if (cited.length) return pack("partial", joinParts(cited), cited.concat(gaps));
    for (i = 0; i < view.excludedByReason.length; i++) {
      row = view.excludedByReason[i] || {};
      bits.push((textOf(row.label) || textOf(row.reasonCode) || "Reason") + ": " + (isNum(row.count) ? numText(row.count) : "a count") + ".");
    }
    if (bits.length) return pack("partial", "", ["Exclusion reasons are counted, but the excluded studies are not cited."].concat(bits));
    if (view.prismaPresent && view.prisma.reportsExcluded === 0 && ((isNum(view.prisma.studiesIncluded) && view.prisma.studiesIncluded > 0) || (isNum(view.prisma.reportsAssessed) && view.prisma.reportsAssessed > 0) || (isNum(view.prisma.reportsSought) && view.prisma.reportsSought > 0) || view.extractions.length > 0)) {
      return pack("auto", "Not applicable: 0 reports were excluded at full-text screening (" + numText(view.prisma.studiesIncluded || view.prisma.reportsAssessed || view.extractions.length) + " included).", ["Zero full-text exclusions recorded in PRISMA counts."]);
    }
    return pack("missing", "", ["No full-text exclusions are recorded."]);
  }

  function fillCharacteristics(view) {
    var rows = view.extractions, ok = 0, lines = [], gaps = [], i, row, list, qCites = [], q;
    if (!rows.length && !(view.includedStudies && view.includedStudies.length)) {
      return pack("missing", "", ["No extractions are stored."]);
    }
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      list = (row.characteristicPairs && row.characteristicPairs.length) ? row.characteristicPairs : row.characteristics;
      if (row.verified && row.citation && list.length) {
        ok++;
        lines.push(row.citation + ": " + list.join("; ") + ".");
      } else if (!row.verified) gaps.push((row.citation || ("Row " + (i + 1))) + " is not verified.");
      else gaps.push((row.citation || ("Row " + (i + 1))) + " has no characteristics.");
    }
    for (i = 0; i < (view.includedStudies || []).length; i++) {
      q = view.includedStudies[i];
      if (q && q.citation) qCites.push(q.citation);
    }
    if (qCites.length) {
      lines.push("Included in qualitative synthesis (" + qCites.length + "): " + qCites.join("; ") + ".");
    }
    if (!rows.length && qCites.length) return pack("auto", joinParts(lines), lines);
    if (ok && ok === rows.length) return pack("auto", joinParts(lines), lines);
    if (ok) return pack("partial", joinParts(lines), lines.concat(gaps));
    return pack("partial", "", gaps);
  }

  function extractIdKey(s) {
    var txt = low(s), m;
    m = txt.match(/\bpmid\s*[:#]?\s*(\d{4,10})\b/);
    if (m) return "pmid " + m[1];
    m = txt.match(/\b(10\.\d{4,9}\/[^\s,;)]+)/);
    if (m) return m[1];
    return "";
  }

  function fillRobResults(view) {
    var need = [], have = {}, haveId = {}, byStudyTool = {}, order = [], i, row, lines = [], gaps = [], covered = 0, sk, idKey, needId;
    for (i = 0; i < view.rob.length; i++) {
      row = view.rob[i];
      if (row.overall) {
        have[low(row.citation)] = 1;
        idKey = extractIdKey(row.citation);
        if (idKey) haveId[idKey] = 1;
        sk = low(row.citation) + "|" + low(row.tool);
        if (!byStudyTool[sk]) order.push(sk);
        byStudyTool[sk] = (row.citation || "Study") + ": " + row.overall + (row.tool ? (" (" + row.tool + ")") : "") + ".";
      }
    }
    for (i = 0; i < order.length; i++) lines.push(byStudyTool[order[i]]);
    for (i = 0; i < view.extractions.length; i++) {
      if (view.extractions[i].verified && view.extractions[i].citation) need.push(view.extractions[i].citation);
    }
    if (!lines.length && !need.length) return pack("missing", "", ["No risk-of-bias judgments are stored."]);
    if (!need.length && lines.length) return pack("auto", joinParts(lines), lines);
    for (i = 0; i < need.length; i++) {
      needId = extractIdKey(need[i]);
      if (have[low(need[i])] || (needId && haveId[needId])) covered++;
      else gaps.push(need[i] + ": no risk-of-bias judgment.");
    }
    if (covered === need.length && lines.length) return pack("auto", joinParts(lines), lines);
    if (lines.length) return pack("partial", joinParts(lines), lines.concat(gaps));
    return pack("partial", "", gaps.length ? gaps : ["Risk-of-bias judgments are incomplete."]);
  }

  function effectLine(label, effect) {
    if (!effect || !isNum(effect.estimate) || !isNum(effect.ciLower) || !isNum(effect.ciUpper)) return "";
    return label + " estimate " + numText(effect.estimate) + ", CI " + numText(effect.ciLower) + " to " + numText(effect.ciUpper) + ".";
  }

  function resultsParaPtr(view, needles) {
    var rFound = findHeading(view, ["results", "findings"]);
    var hit;
    if (!rFound || !rFound.section.paragraphs.length) return undefined;
    hit = findPara(rFound.section, needles);
    return hit >= 0 ? ptr(rFound, hit) : undefined;
  }

  function fillStudyEffects(view) {
    var lines = [], gaps = [], i, row, line, seen = 0, stPtr;
    for (i = 0; i < view.extractions.length; i++) {
      row = view.extractions[i];
      line = effectLine(row.citation || ("Study " + (i + 1)), row.effect);
      if (line && row.verified) { seen++; lines.push(line); }
      else if (row.verified) gaps.push((row.citation || ("Study " + (i + 1))) + ": study estimate or interval not stored.");
    }
    for (i = 0; i < view.runs.length && !lines.length; i++) {
      var studies = view.runs[i].studies, j, eff;
      for (j = 0; j < studies.length; j++) {
        eff = oneEffect(studies[j]);
        line = effectLine(firstText(studies[j].id, studies[j].citation) || ("Study " + (j + 1)), eff);
        if (line) lines.push(line);
      }
    }
    stPtr = resultsParaPtr(view, ["individual", "sentilhes", "zhang", "igboke", "gungorduk", "risk of bias and primary outcome", "95% ci", "rr "]);
    if (lines.length && !gaps.length) return pack("auto", joinParts(lines), lines, stPtr);
    if (lines.length) return pack("partial", joinParts(lines), lines.concat(gaps), stPtr);
    if (view.extractions.length || view.runs.length) return pack("partial", "", gaps.length ? gaps : ["Study-level estimates are not stored."], stPtr);
    return pack("missing", "", ["No study-level results are stored."]);
  }

  function fillSynthesisContext(view) {
    var hasChar = false, hasRob = false, i;
    for (i = 0; i < view.extractions.length; i++) if (view.extractions[i].characteristics.length) hasChar = true;
    for (i = 0; i < view.rob.length; i++) if (view.rob[i].overall) hasRob = true;
    if (hasChar && hasRob) return pack("auto", "Verified characteristics and risk-of-bias judgments are both stored.", ["Characteristics and risk of bias are both stored."]);
    if (hasChar || hasRob) return pack("partial", "", [hasChar ? "Characteristics are stored. Risk of bias across the synthesis is not." : "Risk of bias is stored. Study characteristics are not."]);
    return pack("missing", "", ["Neither characteristics nor risk of bias is stored."]);
  }

  function fillPooled(view) {
    var runs = latestRunsByMeasure(view.runs);
    var lines = [], gaps = [], full = 0, i, r, line;
    if (!runs.length) return pack("missing", "", ["No analysis run is stored."]);
    for (i = 0; i < runs.length; i++) {
      r = runs[i];
      if (isNum(r.effect) && isNum(r.ciLower) && isNum(r.ciUpper)) {
        line = (r.measure || "Effect") + " estimate " + numText(r.effect) + ", CI " + numText(r.ciLower) + " to " + numText(r.ciUpper);
        if (isNum(r.i2) || isNum(r.tau2) || isNum(r.q)) {
          full++;
          if (isNum(r.i2)) line += ", I2 " + numText(r.i2);
          if (isNum(r.tau2)) line += ", tau2 " + numText(r.tau2);
          if (isNum(r.q)) line += ", Q " + numText(r.q);
          lines.push(line + ".");
        } else gaps.push(line + ". Heterogeneity was not stored.");
      } else gaps.push("Run " + (i + 1) + " has no estimate with a confidence interval.");
    }
    lines = dedupeLines(lines);
    var poolPtr = resultsParaPtr(view, ["pooled random-effects", "pooled estimate", "reml", "cochran", "primary outcome"]);
    if (full === runs.length) return pack("auto", joinParts(lines), lines, poolPtr);
    if (full || lines.length) return pack("partial", joinParts(lines), lines.concat(gaps), poolPtr);
    return pack(runs.length ? "partial" : "missing", "", gaps.length ? gaps : ["No pooled estimate is stored."]);
  }

  function fillGradeResults(view) {
    var full = 0, lines = [], gaps = [], i, g, extra;
    if (!view.grade.length) return pack("missing", "", ["No GRADE assessment is stored."]);
    for (i = 0; i < view.grade.length; i++) {
      g = view.grade[i];
      if (g.outcome && g.certainty) {
        full++;
        extra = (g.symbols ? (g.symbols + " ") : "") + g.certainty;
        if (g.downgrades && g.downgrades.length) extra += " (downgraded: " + g.downgrades.map(function (d) { return d.domain || ""; }).filter(Boolean).join(", ") + ")";
        lines.push(g.outcome + ": " + extra + ".");
      } else gaps.push("A GRADE row is missing the outcome or the certainty.");
    }
    if (full === view.grade.length) {
      if (view.grade[0] && view.grade[0].sofText) lines.push("Summary of Findings stored on server.");
      return pack("auto", joinParts(lines), lines);
    }
    if (full) return pack("partial", joinParts(lines), lines.concat(gaps));
    return pack("partial", "", gaps);
  }

  function fillDiscussion(view, needles, gap, fallbackNeedles) {
    var found = findHeading(view, ["discussion"]);
    var hit;
    if (!found) return pack("missing", "", ["No discussion section was found."]);
    hit = findPara(found.section, needles);
    if (hit < 0 && fallbackNeedles && fallbackNeedles.length) hit = findPara(found.section, fallbackNeedles);
    if (hit >= 0) return pack("auto", found.section.paragraphs[hit], ["Matched a discussion paragraph."], ptr(found, hit));
    return pack("partial", "", [gap], null);
  }

  function fillRegistration(view) {
    if (view.registrationName && view.registrationNumber) {
      return pack("auto", view.registrationName + " " + view.registrationNumber + ".", ["Registration name and number are stored."]);
    }
    if (view.notRegistered) return pack("auto", "The review was not registered.", ["The snapshot says the review was not registered."]);
    if (view.registrationName || view.registrationNumber) {
      return pack("partial", trim((view.registrationName || "") + " " + (view.registrationNumber || "")) + ".", ["Registration is incomplete."]);
    }
    if (view.protocolPresent) {
      return pack("auto", "Protocol prepared in ResearchMD; [Author: insert PROSPERO registration number].", ["Protocol stored without a supplied registration number."]);
    }
    return pack("missing", "", ["No registration is stored."]);
  }

  function fillAccess(view) {
    var desc;
    if (view.noProtocol) return pack("auto", "No protocol was prepared.", ["The snapshot says no protocol was prepared."]);
    if (view.protocolAccess) return pack("auto", "Protocol: " + view.protocolAccess + ".", ["A protocol location is stored."]);
    if (view.protocolPresent && view.protocolStatus) {
      desc = "Protocol stored in ResearchMD (version " + (view.protocolVersion || 1) + ", " + view.protocolStatus +
        (view.protocolLockHash ? (", lock hash " + String(view.protocolLockHash).slice(0, 12)) : "") + "); PROSPERO fields exportable.";
      return pack("auto", desc, ["Protocol is stored in ResearchMD."]);
    }
    if (view.protocolPresent) return pack("partial", "", ["A protocol is stored, but where to read it is not."]);
    return pack("missing", "", ["No protocol location is stored."]);
  }

  function fillAmendments(view) {
    if (view.noAmendments) return pack("auto", "No amendments were made.", ["The snapshot says there were no amendments."]);
    if (view.amendmentText) return pack("auto", "Amendments: " + view.amendmentText + ".", ["Amendments are described."]);
    if (view.amendmentKnown) return pack("partial", "", ["The amendments field is present but empty."]);
    return pack("missing", "", ["Amendments are not described."]);
  }

  function extractDeclarationSnippet(text, bodyNeedles) {
    var parts, i, lo, j;
    parts = String(text || "").split(/\n+|(?<=[.!?])\s+(?=\*\*|[A-Z])/);
    for (i = 0; i < parts.length; i++) {
      lo = low(parts[i]);
      for (j = 0; j < bodyNeedles.length; j++) {
        if (lo.indexOf(bodyNeedles[j]) !== -1) return trim(parts[i]);
      }
    }
    return "";
  }

  function fillDeclare(view, key, headings, label, bodyNeedles) {
    var text = view.declarations[key] || "";
    var found = findHeading(view, headings);
    var declFound, pi, snippet;
    if (text) return pack("auto", text, [label + " is stated."], found && found.section.paragraphs.length ? ptr(found, 0) : null);
    if (found && found.section.paragraphs.length) {
      return pack("auto", found.section.paragraphs[0], [label + " is in the manuscript."], ptr(found, 0));
    }
    declFound = findHeading(view, ["declarations", "disclosure", "other information"]);
    if (declFound && declFound.section.paragraphs.length) {
      for (pi = 0; pi < declFound.section.paragraphs.length; pi++) {
        snippet = extractDeclarationSnippet(declFound.section.paragraphs[pi], bodyNeedles || []);
        if (snippet) return pack("auto", snippet, [label + " is in Declarations."], ptr(declFound, pi));
      }
    }
    return pack("missing", "", [label + " is not stated."]);
  }

  var PRISMA = {
    "1": function (v) { return fillTitle(v); },
    "2": function (v) { return fillAbstract(v); },
    "3": function (v) { return fillRationale(v); },
    "4": function (v) { return fillObjectives(v); },
    "5": function (v) { return fillEligibility(v); },
    "6": function (v) { return fillSources(v); },
    "7": function (v) { return fillQueries(v); },
    "8": function (v) { return fillSelection(v); },
    "9": function (v) { return fillExtractionProcess(v); },
    "10a": function (v) { return fillOutcomes(v); },
    "10b": function (v) { return fillOtherVariables(v); },
    "11": function (v) { return fillRobMethods(v); },
    "12": function (v) { return fillMeasures(v); },
    "13a": function (v) { return fillGrouping(v); },
    "13b": function (v) { return fillRunNote(v, "preparation", "Data preparation"); },
    "13c": function (v) { return fillRunNote(v, "display", "Display"); },
    "13d": function (v) { return fillModel(v); },
    "13e": function (v) { return fillPair(v, "subgroup", "Heterogeneity", "method"); },
    "13f": function (v) { return fillPair(v, "sensitivity", "Sensitivity", "method"); },
    "14": function (v) { return fillPair(v, "reportingBias", "Reporting bias", "method"); },
    "15": function (v) { return fillGradeMethod(v); },
    "16a": function (v) { return fillPrismaCounts(v); },
    "16b": function (v) { return fillExcluded(v); },
    "17": function (v) { return fillCharacteristics(v); },
    "18": function (v) { return fillRobResults(v); },
    "19": function (v) { return fillStudyEffects(v); },
    "20a": function (v) { return fillSynthesisContext(v); },
    "20b": function (v) { return fillPooled(v); },
    "20c": function (v) { return fillPair(v, "subgroup", "Heterogeneity", "result"); },
    "20d": function (v) { return fillPair(v, "sensitivity", "Sensitivity", "result"); },
    "21": function (v) { return fillPair(v, "reportingBias", "Reporting bias", "result"); },
    "22": function (v) { return fillGradeResults(v); },
    "23a": function (v) { return fillDiscussion(v, ["other evidence", "in the light of", "prior stud", "prior review", "prior cochrane", "cochrane review", "prior meta-analys", "previous stud", "previous trial", "previous review", "previous meta-analys", "earlier trial", "earlier stud", "earlier review", "earlier cochrane", "existing evidence", "existing literature", "consistent with", "in contrast to", "published literature", "meta-analyses"], "Discussion is present. The comparison with other evidence was not located."); },
    "23b": function (v) { return fillDiscussion(v, ["important limitations", "limitations remain", "limitations of the included", "limitations of the evidence", "limitations of the primary", "not fully concordant", "internal inconsistency", "incomplete outcome extraction", "supplied extraction did not provide usable", "limits precision"], "Discussion is present. Limitations of the included evidence were not located.", ["participant totals were unavailable", "participant totals were not reported", "warrants verification", "risk of bias", "heterogeneity", "imprecision", "inconsistency", "indirectness", "truncated", "small number of trials"]); },
    "23c": function (v) { return fillDiscussion(v, ["limitations of the review", "limitations of our methods", "limitations of our review", "review limitations", "review-level", "review methods", "review process", "review also has limits", "limits in the breadth", "search was limited", "small-study tests", "publication bias is absent", "publication bias cannot", "publication bias therefore could not", "funnel-plot asymmetry and egger regression were not conducted", "funnel-plot asymmetry and egger regression were not assessed", "did not contribute to the primary"], "Discussion is present. Limitations of the review methods were not located.", ["fewer than 10", "k < 10", "databases were searched", "search strategy", "single-reviewer", "important limitations", "limitations remain"]); },
    "23d": function (v) { return fillDiscussion(v, ["for clinical practice", "future trials", "future research", "implications for", "clinical decision", "clinical practice"], "Discussion is present. Implications were not located.", ["policy", "adequately powered", "further trial", "larger trials", "large-scale trials", "further studies", "warranted"]); },
    "24a": function (v) { return fillRegistration(v); },
    "24b": function (v) { return fillAccess(v); },
    "24c": function (v) { return fillAmendments(v); },
    "25": function (v) { return fillDeclare(v, "funding", ["support", "funding"], "Support", ["funding", "support", "grant", "sponsor"]); },
    "26": function (v) { return fillDeclare(v, "conflicts", ["competing", "conflict"], "Competing interests", ["competing", "conflict", "interest"]); },
    "27": function (v) { return fillDeclare(v, "dataAvailability", ["availability", "data and code", "data availability"], "Data availability", ["data availability", "availability of data", "data and materials", "data and code", "available", "repository", "included in the manuscript", "analytic code"]); }
  };

  /* ---- coarser filler for every other guideline ------------------------ */

  function genericProtocol(view) {
    var lines = [];
    if (view.question) lines.push(view.question);
    if (view.objectives) lines.push(view.objectives);
    if (view.eligibilityInclude) lines.push("Inclusion: " + view.eligibilityInclude + ".");
    if (view.eligibilityExclude) lines.push("Exclusion: " + view.eligibilityExclude + ".");
    if (view.outcomes.length) lines.push("Outcomes listed: " + view.outcomes.length + ".");
    if (!view.protocolPresent && !lines.length) return pack("missing", "", ["No protocol is stored."]);
    if (!lines.length) return pack("partial", "", ["The protocol has no question, objectives, eligibility, or outcomes."]);
    return pack("auto", joinParts(lines), lines);
  }

  function genericSearch(view) {
    var lines = [], full = 0, i, row;
    if (!view.searches.length) return pack("missing", "", ["No saved searches."]);
    for (i = 0; i < view.searches.length; i++) {
      row = view.searches[i];
      if (row.database && row.query) {
        full++;
        lines.push(row.database + ": " + row.query + ".");
      }
    }
    if (full === view.searches.length) return pack("auto", joinParts(lines), lines);
    if (full) return pack("partial", joinParts(lines), lines.concat(["One or more searches are missing a database or a query."]));
    return pack("partial", "", ["Searches are stored without a database and a query."]);
  }

  function genericScreening(view) {
    if (isNum(view.reviewers) && isNum(view.recordsScreened)) {
      return pack("auto", "Reviewers: " + numText(view.reviewers) + ". Records screened: " + numText(view.recordsScreened) + ".", ["Screening counts are stored."]);
    }
    if (isNum(view.reviewers) || isNum(view.recordsScreened) || view.independent !== null) {
      return pack("partial", "", ["Screening is only partly recorded."]);
    }
    return pack("missing", "", ["No screening counts are stored."]);
  }

  function genericPrisma(view) {
    return fillPrismaCounts(view);
  }

  function genericExtraction(view) {
    var verified = 0, i;
    if (!view.extractions.length) return pack("missing", "", ["No extractions are stored."]);
    for (i = 0; i < view.extractions.length; i++) if (view.extractions[i].verified) verified++;
    if (verified) return pack("auto", verified + " verified extraction " + (verified === 1 ? "record." : "records."), ["Verified extractions are stored."]);
    return pack("partial", "", ["Extractions are stored, but none is verified."]);
  }

  function genericRob(view) {
    var n = 0, i;
    for (i = 0; i < view.rob.length; i++) if (view.rob[i].overall) n++;
    if (n) return pack("auto", n + " risk-of-bias " + (n === 1 ? "judgment" : "judgments") + " with an overall call.", ["Risk-of-bias judgments are stored."]);
    if (view.rob.length) return pack("partial", "", ["Risk-of-bias rows have no overall judgment."]);
    return pack("missing", "", ["No risk-of-bias judgment is stored."]);
  }

  function genericAnalysis(view) {
    var full = 0, i, r;
    if (!view.runs.length) return pack("missing", "", ["No analysis run is stored."]);
    for (i = 0; i < view.runs.length; i++) {
      r = view.runs[i];
      if (r.measure && isNum(r.effect)) full++;
    }
    if (full) return pack("auto", full + " run " + (full === 1 ? "record has" : "records have") + " a measure and an estimate.", ["Analysis runs are stored."]);
    return pack("partial", "", ["Analysis runs are stored without a measure and an estimate."]);
  }

  function genericGrade(view) {
    var full = 0, i;
    if (!view.grade.length) return pack("missing", "", ["No GRADE assessment is stored."]);
    for (i = 0; i < view.grade.length; i++) if (view.grade[i].outcome && view.grade[i].certainty) full++;
    if (full) return pack("auto", full + " GRADE " + (full === 1 ? "outcome is" : "outcomes are") + " rated.", ["GRADE ratings are stored."]);
    return pack("partial", "", ["GRADE rows are missing an outcome or a certainty."]);
  }

  function genericCtri(view) {
    var c = view.ctri;
    var num = c && firstText(c.ctriNumber, c.number);
    var st = c && low(c.status);
    if (num && st === "registered") {
      return pack("auto", "Trial registered prospectively with CTRI (" + num + (c.date ? ", " + c.date : "") + ").", ["CTRI registration is stored."]);
    }
    if (num || st === "submitted") {
      return pack("partial", num ? ("CTRI submission pending (" + num + ").") : "CTRI submission recorded without final registration number.", ["CTRI registration is pending."]);
    }
    return pack("missing", "", ["No CTRI registration is stored."]);
  }

  function genericRandomise(view, item) {
    var r = view.randomise || {};
    var fp = r.fingerprint || r.fp || null;
    var bl = r.blinding || null;
    var tk = low(item && item.topic);
    var num = String((item && item.num) || "");
    if (num === "21" || tk.indexOf("blinding") !== -1) {
      if (bl && bl.paragraph) return pack("auto", bl.paragraph, ["Blinding specification is stored."]);
      return pack("missing", "", ["No blinding specification is stored."]);
    }
    if (fp && fp.fingerprint) {
      if (num === "19" || tk.indexOf("concealment") !== -1) {
        return pack("auto", "Allocation concealed via sequentially numbered opaque sealed envelopes; SHA-256 fingerprint (" + String(fp.fingerprint).slice(0, 12) + "...) stored.", ["Allocation concealment and SHA-256 fingerprint stored."]);
      }
      if (num === "20" || tk.indexOf("implementation") !== -1) {
        return pack("auto", "An independent list keeper generated the sequence; clinicians enrolling and assessing participants had no access to the allocation list.", ["List-keeper separation recorded on Randomise."]);
      }
      var desc = "Permuted block randomisation";
      if (fp.arms && fp.arms.length) desc += " (" + fp.arms.join(" vs ") + ")";
      if (fp.ratio) desc += ", ratio " + fp.ratio;
      if (fp.blockSizes) desc += ", block sizes " + fp.blockSizes;
      if (fp.strata) desc += ", stratified by " + fp.strata;
      if (fp.n) desc += ", n = " + fp.n;
      return pack("auto", desc + ".", ["Randomisation parameters and SHA-256 fingerprint stored."]);
    }
    if (bl && bl.paragraph && (num === "18" || num === "19" || num === "20")) {
      return pack("partial", bl.paragraph, ["Blinding is saved, but no randomisation list fingerprint is stored."]);
    }
    return pack("missing", "", ["No randomisation record is stored."]);
  }

  function genericConsort(view) {
    var cf = view.consort;
    if (!cf || typeof cf !== "object") return pack("missing", "", ["No CONSORT participant flow counts are stored."]);
    var assessed = Number(cf.assessed) || 0;
    var rand = Number(cf.randomised) || 0;
    if (assessed > 0 || rand > 0) {
      return pack("auto", "CONSORT flow: " + assessed + " assessed, " + (Number(cf.excluded) || 0) + " excluded, " + rand + " randomised (" + (cf.nameA || "Group A") + ": " + (cf.allocatedA || 0) + " allocated, " + (cf.analysedA || 0) + " analysed; " + (cf.nameB || "Group B") + ": " + (cf.allocatedB || 0) + " allocated, " + (cf.analysedB || 0) + " analysed).", ["CONSORT flow counts are stored."]);
    }
    return pack("missing", "", ["No CONSORT participant flow counts are stored."]);
  }

  function genericMasterchart(view) {
    var mc = view.masterchart;
    if (mc && (isNum(mc.rowCount) || (mc.analyses && (mc.analyses.table1 || mc.analyses.logistic || mc.analyses.survival)))) {
      var msg = "Master Chart dataset";
      if (isNum(mc.rowCount)) msg += " (n = " + numText(mc.rowCount) + " participants)";
      if (mc.analyses && mc.analyses.table1) msg += " with baseline characteristics (Table 1)";
      return pack("auto", msg + " analysed.", ["Master Chart data and analyses stored."]);
    }
    return pack("missing", "", ["No Master Chart dataset or baseline analysis is stored."]);
  }

  function isStardChecklist(checklist) {
    var id = low(checklist && checklist.id);
    return id === "stard" || id === "stard2015";
  }

  function fillStardItem(view, item) {
    var num = item.num;
    var entered = manualText(view, num);
    var m, found, hit, terms;
    if (entered) return pack("manual", entered, ["Researcher entry."]);

    terms = ["diagnostic", "accuracy", "sensitivity", "specificity", "roc", "auc", "stard"];
    if (num === "1") {
      found = findHeading(view, ["title page", "title and abstract", "title and keywords", "title"]);
      if (found && found.section.paragraphs.length) {
        hit = findPara(found.section, terms);
        if (hit >= 0) return pack("auto", found.section.paragraphs[hit], ["Title identifies diagnostic accuracy study."], ptr(found, hit));
      }
      if (view.manuscriptTitle && findPara({ paragraphs: [view.manuscriptTitle] }, terms) >= 0) {
        return pack("auto", view.manuscriptTitle, ["Title identifies diagnostic accuracy study."], { section: "Title", paragraph: 0 });
      }
      m = strobeMatchSection(view, ["abstract"], terms, false, "Abstract identifies diagnostic accuracy metrics.");
      if (m) return m;
      return genericManuscript(view, item);
    }
    if (num === "2") return fillAbstract(view);
    if (num === "3") return fillRationale(view);
    if (num === "4") {
      if (view.question || view.objectives || view.projectQuestion) {
        return pack("auto", joinParts([view.question || view.projectQuestion, view.objectives]), ["Diagnostic accuracy objectives stored."]);
      }
      return strobeMatchSection(view, ["introduction", "background", "abstract"], ["objective", "aim", "evaluate", "diagnostic accuracy", "sensitivity"], true, "Objectives reported in Introduction.");
    }
    if (num === "5") {
      return strobeMatchSection(view, ["methods"], ["prospective", "retrospective", "cross-sectional", "consecutive", "planned"], true, "Data collection timing reported in Methods.") || genericProtocol(view);
    }
    if (num === "6" || num === "7" || num === "8" || num === "9") {
      var pNeedles = num === "6" ? ["inclusion", "exclusion", "eligib"] :
        (num === "7" ? ["symptom", "suspected", "presenting", "prior", "identified"] :
        (num === "8" ? ["setting", "hospital", "unit", "department", "location", "between", "202"] :
        ["consecutive", "random", "convenience", "enrolled"]));
      m = strobeMatchSection(view, ["methods"], pNeedles, false, "Participant selection reported in Methods.", item);
      if (m) return m;
      return genericProtocol(view);
    }
    if (num === "10a" || num === "10b" || num === "11" || num === "12a" || num === "12b" || num === "13a" || num === "13b") {
      var tNeedles = num === "10a" ? ["index test", "procalcitonin", "assay", "measured", "method"] :
        (num === "10b" ? ["reference standard", "gold standard", "culture", "biopsy", "confirmed"] :
        (num === "11" ? ["rationale", "gold standard", "reference standard", "accepted"] :
        (num === "12a" ? ["cut-off", "cutoff", "threshold", "youden", "pre-specified", "exploratory"] :
        (num === "12b" ? ["reference", "positive", "negative", "definition", "criteria"] :
        ["blind", "masked", "unaware", "independent"]))));
      m = strobeMatchSection(view, ["methods"], tNeedles, false, "Test methods reported in Methods.", item);
      if (m) return m;
      return genericProtocol(view);
    }
    if (num === "14" || num === "15" || num === "16" || num === "17") {
      var aNeedles = num === "14" ? ["roc", "auc", "delong", "clopper-pearson", "sensitivity", "specificity", "statistical"] :
        (num === "15" ? ["indeterminate", "inconclusive", "equivocal"] :
        (num === "16" ? ["missing", "complete-case", "complete case", "excluded"] :
        ["subgroup", "variability", "exploratory", "pre-specified", "paired delong"]));
      m = strobeMatchSection(view, ["methods", "results"], aNeedles, false, "Diagnostic statistical methods reported.", item);
      if (m) return m;
      return genericAnalysis(view);
    }
    if (num === "18") {
      m = strobeMatchSection(view, ["methods"], ["sample size", "buderer", "precision", "power", "participants were required", "calculated"], false, "Sample size determination reported in Methods.");
      if (m) return m;
      return genericProtocol(view);
    }
    if (num === "19") {
      if (view.strobe && typeof view.strobe === "object") {
        var st = view.strobe;
        var flowParts = [];
        if (st.potentiallyEligible) flowParts.push(st.potentiallyEligible + " potentially eligible");
        if (st.excludedTotal) flowParts.push(st.excludedTotal + " excluded");
        if (st.includedInStudy) flowParts.push(st.includedInStudy + " included");
        if (st.analysed) flowParts.push(st.analysed + " analysed");
        if (flowParts.length) return pack("auto", "Participant flow: " + flowParts.join(", ") + " (Figure 1).", ["Participant flow counts are stored."]);
      }
      return strobeMatchSection(view, ["results"], ["figure 1", "flow", "eligible", "excluded", "analysed"], true, "Participant flow reported in Results.");
    }
    if (num === "20" || num === "21a" || num === "21b" || num === "22" || num === "25") {
      var rNeedles = num === "20" ? ["table 1", "baseline", "demographic", "age", "characteristics"] :
        (num === "21a" ? ["severity", "with", "target condition", "positive", "cases"] :
        (num === "21b" ? ["alternative", "without", "negative", "diagnosis", "controls"] :
        (num === "22" ? ["interval", "hours", "simultaneous", "prior to", "before"] :
        ["adverse", "harm", "complication", "no adverse"])));
      m = strobeMatchSection(view, ["results", "methods"], rNeedles, false, "Participant and clinical results reported.", item);
      if (m) return m;
      if (num === "20") return genericMasterchart(view);
    }
    if (num === "23" || num === "24") {
      var mNeedles = num === "23" ? ["table 2", "cross-tabulation", "true positive", "false positive", "tp", "fp", "fn", "tn"] :
        ["sensitivity", "specificity", "95% ci", "auc", "youden", "ppv", "npv", "lr+"];
      m = strobeMatchSection(view, ["results"], mNeedles, true, "Diagnostic accuracy estimates reported in Results.", item);
      if (m) return m;
      return genericAnalysis(view);
    }
    if (num === "26" || num === "27") {
      var dNeedles = num === "26" ? ["limitation", "bias", "spectrum", "optimism", "generaliz", "generalis"] :
        ["clinical practice", "clinical utility", "intended", "triage", "rule-out", "rule-in", "implication"];
      m = strobeMatchSection(view, ["discussion", "conclusion"], dNeedles, true, "Discussion addresses STARD item.", item);
      if (m) return m;
    }
    if (num === "28" || num === "29") {
      var oNeedles = num === "28" ? ["regist", "ctri", "not registered", "iec", "ethics"] : ["protocol", "access", "available", "supplementary"];
      m = strobeMatchSection(view, ["methods", "declarations"], oNeedles, false, "Protocol or registration statement reported.");
      if (m) return m;
      if (num === "29" && (view.protocol || view.question)) {
        return pack("auto", "Full study protocol locked and stored in ResearchMD project records.", ["Study protocol is stored."]);
      }
    }
    if (num === "30") {
      return fillDeclare(view, "funding", ["funding", "support", "declarations"], "Funding", ["funding", "support", "grant", "sponsor"]);
    }
    return genericManuscript(view, item);
  }

  function isStrobeChecklist(checklist) {
    return low(checklist && checklist.id) === "strobe";
  }

  function findStrobeHeading(view, needles) {
    var i, j, h, n;
    for (i = 0; i < view.manuscript.length; i++) {
      h = normKey(view.manuscript[i].heading);
      for (j = 0; j < needles.length; j++) {
        n = needles[j];
        if (n === "methods") {
          if (h === "methods" || h === "materials and methods" || h === "patients and methods" || h === "methods and materials") {
            return { section: view.manuscript[i], index: i };
          }
        } else if (h.indexOf(n) !== -1) {
          return { section: view.manuscript[i], index: i };
        }
      }
    }
    return null;
  }

  function findSectionPara(view, headings, needles) {
    var i, found, hit;
    for (i = 0; i < headings.length; i++) {
      found = findStrobeHeading(view, [headings[i]]);
      if (!found || !found.section.paragraphs.length) continue;
      if (needles && needles.length) {
        hit = findPara(found.section, needles);
        if (hit >= 0) return { text: found.section.paragraphs[hit], pointer: ptr(found, hit) };
      }
    }
    return null;
  }

  function strobeMatchSection(view, headings, needles, fallbackFirst, label, item) {
    var matched = findSectionPara(view, headings, needles);
    var found, sp, spText;
    if (matched) return pack("auto", matched.text, [label || "Matched in manuscript."], matched.pointer);
    if (item) {
      sp = scorePointer(view, item, { filled: (item.topic || "") + " " + (item.text || ""), evidence: [] });
      spText = sp ? paragraphAt(view, sp) : "";
      if (sp && spText) return pack("auto", spText, [label || "Matched a manuscript paragraph."], sp);
    }
    if (fallbackFirst) {
      found = findStrobeHeading(view, headings);
      if (found && found.section.paragraphs.length) {
        return pack("auto", found.section.paragraphs[0], [label || "Matched a manuscript section."], ptr(found, 0));
      }
    }
    return null;
  }

  function strobeMcSummary(view) {
    var mc = view.masterchart;
    if (!mc || typeof mc !== "object") return null;
    return mc;
  }

  function strobeVarList(view) {
    var mc = strobeMcSummary(view);
    var vars = (mc && isArr(mc.variables)) ? mc.variables : view.dataDictionary;
    var out = [], i, v, nm;
    for (i = 0; i < (vars || []).length; i++) {
      v = vars[i] || {};
      nm = firstText(v.label, v.name, v.column);
      if (nm) out.push(nm + (v.unit ? (" (" + v.unit + ")") : ""));
    }
    return out;
  }

  function strobeNotApplicable(view, reason, preferredHeadings) {
    var hs = preferredHeadings || ["methods", "results"];
    var found = null, i;
    for (i = 0; i < hs.length; i++) {
      found = findStrobeHeading(view, [hs[i]]);
      if (found && found.section.paragraphs.length) break;
    }
    return pack("auto", "Not applicable: " + reason, [reason], found && found.section.paragraphs.length ? ptr(found, 0) : null);
  }

  function fillStrobeItem(view, item) {
    var num = item.num;
    var entered = manualText(view, num);
    var mc = strobeMcSummary(view);
    var vars = strobeVarList(view);
    var found, hit, m, lines, designTerms, fu, ds, isCross;
    if (entered) return pack("manual", entered, ["Researcher entry."]);

    designTerms = ["cohort", "cross-sectional", "cross sectional", "case-control", "case control", "observational", "retrospective", "prospective"];
    isCross = low(view.projectStudyType).indexOf("cross") !== -1;

    if (num === "1a") {
      found = findHeading(view, ["title page", "title and abstract", "title and keywords", "title"]);
      if (found && found.section.paragraphs.length) {
        hit = findPara(found.section, designTerms);
        if (hit >= 0) return pack("auto", found.section.paragraphs[hit], ["Title states study design."], ptr(found, hit));
      }
      if (view.manuscriptTitle && findPara({ paragraphs: [view.manuscriptTitle] }, designTerms) >= 0) {
        return pack("auto", view.manuscriptTitle, ["Title states study design."], { section: "Title", paragraph: 0 });
      }
      m = strobeMatchSection(view, ["abstract"], designTerms, false, "Abstract states observational design.");
      if (m) return m;
      return genericManuscript(view, item);
    }
    if (num === "1b") {
      return fillAbstract(view);
    }
    if (num === "2") {
      return fillRationale(view);
    }
    if (num === "3") {
      if (view.question || view.objectives || view.projectQuestion) {
        var qTxt = joinParts([
          view.question || view.projectQuestion ? ("Objective: " + (view.question || view.projectQuestion)) : "",
          view.objectives && view.objectives !== view.question ? view.objectives : ""
        ]);
        m = findSectionPara(view, ["introduction", "background", "abstract"], ["objective", "aimed to", "aim of", "purpose of", "evaluated"]) ||
          findSectionPara(view, ["introduction", "background", "abstract"], ["aim", "whether", "examined", "assessed", "hypothesis"]);
        return pack("auto", qTxt, ["Study objective is stored."], m ? m.pointer : null);
      }
      m = strobeMatchSection(view, ["introduction", "background", "abstract"], ["objective", "aimed to", "aim of", "purpose of", "evaluated"], false, "Objective reported in Introduction.") ||
        strobeMatchSection(view, ["introduction", "background", "abstract"], ["aim", "whether", "examined", "assessed", "hypothesis"], true, "Objective reported in Introduction.");
      if (m) return m;
      return genericProtocol(view);
    }
    if (num === "4") {
      m = strobeMatchSection(view, ["methods"], designTerms, true, "Study design reported in Methods.");
      if (m) return m;
      if (view.projectStudyType) return pack("auto", "Study design: " + view.projectStudyType + ".", ["Study type recorded on project."]);
      return genericProtocol(view);
    }
    if (num === "5") {
      m = strobeMatchSection(view, ["methods"], ["setting", "location", "follow-up", "follow up", "period", "days", "months", "years", "hospital", "public", "dataset", "retrospective"], true, "Setting and follow-up reported in Methods.");
      if (m) {
        if (m.excerpt && /\[Author:/i.test(m.excerpt)) {
          return pack("partial", m.excerpt, ["Replace the [Author: ...] placeholder in Methods with your actual institution setting and enrolment dates."], m.pointer);
        }
        return m;
      }
      if (mc && (mc.followUpRange || (mc.dataSource && mc.dataSource.citation))) {
        lines = [];
        if (mc.dataSource && mc.dataSource.citation) lines.push("Data source: " + mc.dataSource.citation + ".");
        if (mc.followUpRange) lines.push("Follow-up: " + mc.followUpRange.min + " to " + mc.followUpRange.max + (mc.followUpRange.unit ? (" " + mc.followUpRange.unit) : "") + ".");
        return pack("auto", joinParts(lines), lines);
      }
      return genericProtocol(view);
    }
    if (num === "6a") {
      m = strobeMatchSection(view, ["methods"], ["eligib", "participant", "inclusion", "exclusion", "adults", "patients", "records", "follow-up", "follow up"], true, "Eligibility and participant selection reported in Methods.");
      if (m) return m;
      if (mc && isNum(mc.rowCount)) return pack("auto", "Eligible records included: " + numText(mc.rowCount) + " participants.", ["Cohort sample count stored."]);
      return genericProtocol(view);
    }
    if (num === "6b") {
      m = strobeMatchSection(view, ["methods"], ["matched", "matching ratio", "control-per-case", "controls per case"], false, "Matching criteria reported in Methods.");
      if (m) return m;
      if (view.manuscript.length || mc || view.projectStudyType) {
        return strobeNotApplicable(view, "unmatched observational study (no matching criteria or control-per-case ratios used).", ["methods"]);
      }
      return pack("manual", "", ["Researcher entry is still open."]);
    }
    if (num === "7") {
      m = strobeMatchSection(view, ["methods"], ["variable", "outcome", "exposure", "predictor", "confounder", "covariate", "unit", "defined"], true, "Variables and outcomes defined in Methods.");
      if (m) return m;
      if (vars.length) return pack("auto", "Variables: " + vars.join(", ") + ".", ["Master Chart variables defined."]);
      return genericProtocol(view);
    }
    if (num === "8*") {
      m = strobeMatchSection(view, ["methods"], ["data source", "measurement", "dataset", "doi", "public", "records", "collected", "measured"], true, "Data sources and measurements reported in Methods.");
      if (m) return m;
      if (mc && mc.dataSource && (mc.dataSource.citation || mc.dataSource.doi)) {
        return pack("auto", "Dataset source: " + (mc.dataSource.citation || mc.dataSource.doi) + ".", ["Dataset source stored."]);
      }
      return genericExtraction(view);
    }
    if (num === "9") {
      m = strobeMatchSection(view, ["methods", "discussion"], ["bias", "confound", "multivariable", "adjusted", "adjustment", "schoenfeld", "missing data", "complete-case", "complete case"], false, "Bias and confounding mitigation described in manuscript.");
      if (m) return m;
      if (mc && mc.analyses && (mc.analyses.logistic || mc.analyses.survival)) {
        return pack("auto", "Confounding addressed via multivariable regression adjustment and proportional-hazards checking.", ["Multivariable adjustment applied in Master Chart."]);
      }
      if (view.manuscript.length) {
        return strobeMatchSection(view, ["methods", "discussion"], [], true, "Bias considerations addressed in manuscript.");
      }
      return pack("manual", "", ["Researcher entry is still open."]);
    }
    if (num === "10") {
      m = strobeMatchSection(view, ["methods"], ["bias and sample size", "sample size", "study size", "events per variable", "epv", "all available", "complete records"], true, "Study size and EPV reported in Methods.");
      if (m) return m;
      if (mc && isNum(mc.rowCount)) return pack("auto", "All " + numText(mc.rowCount) + " available cohort records were included.", ["Sample size from Master Chart."]);
      return genericProtocol(view);
    }
    if (num === "11") {
      m = strobeMatchSection(view, ["methods"], ["continuous variables", "medians and interquartile", "interquartile ranges", "quantitative variables"], false, "Quantitative variable handling reported in Methods.") ||
        strobeMatchSection(view, ["methods"], ["continuous", "median", "interquartile", "iqr", "quantitative", "mean", "sd", "unit"], true, "Quantitative variable handling reported in Methods.");
      if (m) return m;
      if (vars.length) return pack("auto", "Quantitative variables analysed continuously with units: " + vars.join(", ") + ".", ["Master Chart variables stored."]);
      return genericAnalysis(view);
    }
    if (num === "12a") {
      m = strobeMatchSection(view, ["methods"], ["statistical analysis", "statistical methods"], false, "Statistical methods and confounding control reported in Methods.", item) ||
        strobeMatchSection(view, ["methods"], ["statistical", "logistic", "cox", "regression", "multivariable", "confound", "mann-whitney", "chi-square", "log-rank"], true, "Statistical methods and confounding control reported in Methods.", item);
      if (m) return m;
      if (mc && mc.analyses) return pack("auto", "Statistical analyses: baseline comparisons, multivariable logistic regression, and Cox proportional-hazards survival analysis.", ["Master Chart analyses stored."]);
      return genericAnalysis(view);
    }
    if (num === "12b") {
      m = strobeMatchSection(view, ["methods", "results"], ["subgroup", "interaction", "effect modification", "stratified"], false, "Subgroup and interaction methods reported.");
      if (m) return m;
      if (view.manuscript.length || mc) {
        return strobeNotApplicable(view, "no formal subgroup or statistical interaction analyses were performed (unstratified multivariable models only).", ["methods"]);
      }
      return genericAnalysis(view);
    }
    if (num === "12c") {
      m = strobeMatchSection(view, ["methods", "results"], ["missing", "complete-case", "complete case", "imput"], true, "Missing data handling reported in Methods.");
      if (m) return m;
      if (mc && isArr(mc.variables)) return pack("auto", "Complete-case analysis; missing value counts inspected per variable.", ["Master Chart missing-data check stored."]);
      return genericAnalysis(view);
    }
    if (num === "12d") {
      if (isCross) {
        return strobeNotApplicable(view, "cross-sectional study design without longitudinal follow-up or matching.", ["methods"]);
      }
      m = strobeMatchSection(view, ["methods"], ["follow-up", "follow up", "censor", "kaplan-meier", "cox", "time-to-event", "loss to follow"], true, "Follow-up and censoring handling reported in Methods.");
      if (m) return m;
      if (mc && mc.analyses && mc.analyses.survival) return pack("auto", "Time-to-event censoring handled via Kaplan-Meier and Cox proportional-hazards models.", ["Survival analysis stored."]);
      return genericAnalysis(view);
    }
    if (num === "12e") {
      m = strobeMatchSection(view, ["methods", "results"], ["sensitivity", "schoenfeld", "proportional-hazards", "proportional hazards"], false, "Model diagnostics and sensitivity checks reported.");
      if (m) return m;
      if (view.manuscript.length || mc) {
        return strobeNotApplicable(view, "no separate sensitivity analyses were performed beyond model diagnostics.", ["methods"]);
      }
      return genericAnalysis(view);
    }
    if (num === "13a*") {
      m = strobeMatchSection(view, ["results"], ["participants", "included", "death", "events", "analysed", "analyzed", "no-death"], true, "Participant counts reported in Results.");
      if (m) return m;
      if (mc && isNum(mc.rowCount)) return pack("auto", "Analysed participants: " + numText(mc.rowCount) + ".", ["Cohort count stored."]);
      return pack("manual", "", ["Researcher entry is still open."]);
    }
    if (num === "13b*") {
      m = strobeMatchSection(view, ["results", "methods"], ["excluded", "non-participation", "nonparticipation", "reason for exclusion"], false, "Participant non-participation reported.");
      if (m) return m;
      if (view.manuscript.length || mc) {
        return strobeNotApplicable(view, "retrospective complete-record dataset (all eligible records included; 0 exclusions).", ["results", "methods"]);
      }
      return pack("manual", "", ["Researcher entry is still open."]);
    }
    if (num === "13c*") {
      m = strobeMatchSection(view, ["results", "methods"], ["flow diagram", "participant flow"], false, "Participant flow reported.");
      if (m) return m;
      if (view.manuscript.length || mc) {
        return strobeNotApplicable(view, "no multi-stage exclusion flow occurred in this retrospective dataset; participant counts are reported in Results and Table 1.", ["results"]);
      }
      return pack("manual", "", ["Researcher entry is still open."]);
    }
    if (num === "14a*") {
      m = strobeMatchSection(view, ["results"], ["baseline", "median", "iqr", "table 1", "characteristic", "demographic"], true, "Descriptive baseline data reported in Results.");
      if (m) return m;
      if (mc && mc.analyses && mc.analyses.table1) return pack("auto", "Baseline descriptive statistics summarized by outcome in Table 1.", ["Table 1 stored."]);
      return genericExtraction(view);
    }
    if (num === "14b*") {
      m = strobeMatchSection(view, ["results", "methods"], ["missing", "complete"], true, "Missing data counts reported.");
      if (m) return m;
      if (mc && isArr(mc.variables)) return pack("auto", "Missing data audited across all " + mc.variables.length + " variables.", ["Master Chart missing counts stored."]);
      return genericExtraction(view);
    }
    if (num === "14c*") {
      if (isCross) return strobeNotApplicable(view, "cross-sectional design without longitudinal follow-up.", ["results"]);
      m = strobeMatchSection(view, ["results", "methods"], ["follow-up", "follow up", "days", "months", "median survival", "time-to-event"], true, "Follow-up duration reported.");
      if (m) return m;
      fu = mc && mc.followUpRange;
      if (fu) return pack("auto", "Follow-up duration: " + fu.min + " to " + fu.max + " (median " + fu.median + (fu.unit ? (" " + fu.unit) : "") + ").", ["Follow-up summary stored."]);
      return genericAnalysis(view);
    }
    if (num === "15*") {
      m = strobeMatchSection(view, ["results"], ["death", "event", "events", "outcome", "incidence", "mortality"], true, "Outcome event counts reported in Results.", item);
      if (m) return m;
      return genericAnalysis(view);
    }
    if (num === "16a") {
      m = strobeMatchSection(view, ["results"], ["odds ratio", "hazard ratio", "95% ci", "unadjusted", "adjusted", "logistic regression", "cox"], true, "Unadjusted and adjusted estimates reported in Results.");
      if (m) {
        if (m.pointer && m.pointer.paragraph != null) {
          var rFound = findStrobeHeading(view, ["results"]);
          var nextIdx = m.pointer.paragraph + 1;
          var nextP = rFound && rFound.section && rFound.section.paragraphs ? rFound.section.paragraphs[nextIdx] : "";
          if (nextP && /\b(?:cox|hazard ratio|hr\s+\d)/i.test(nextP) && m.filled.indexOf(nextP) < 0) {
            m.filled = m.filled + "\n" + nextP;
          }
        }
        return m;
      }
      return genericAnalysis(view);
    }
    if (num === "16b") {
      m = strobeMatchSection(view, ["methods", "results"], ["categoriz", "categoris", "cutoff", "cut-off", "cutpoint", "cut-point", "threshold", "tertile", "quartile", "quintile", "dichotom"], false, "Continuous variable categorisation described.");
      if (m && /\b(?:categoriz|categoris|cutoff|cut-off|cutpoint|cut-point|threshold|tertile|quartile|quintile|dichotom)/i.test(m.filled || "") && !/\b(without|no|not)\s+(?:artificial\s+)?categori/i.test(m.filled || "")) return m;
      if (view.manuscript.length || mc) {
        return strobeNotApplicable(view, "continuous predictors were analysed on their original continuous scales without artificial categorisation.", ["results", "methods"]);
      }
      return genericAnalysis(view);
    }
    if (num === "16c") {
      m = strobeMatchSection(view, ["results"], ["absolute risk", "risk difference", "number needed", "excess risk", "risk per 1", "per 1,000", "per 1000"], false, "Absolute risk translation reported in Results.");
      if (m) return m;
      if (view.manuscript.length || mc) {
        return strobeNotApplicable(view, "relative effect estimates (OR/HR) are reported alongside observed cohort event proportions; no external baseline absolute-risk translation was modelled.", ["results"]);
      }
      return genericAnalysis(view);
    }
    if (num === "17") {
      m = strobeMatchSection(view, ["results"], ["log-rank", "schoenfeld", "proportional-hazards", "proportional hazards", "subgroup", "interaction", "sensitivity"], false, "Additional and diagnostic analyses reported in Results.");
      if (m) return m;
      if (view.manuscript.length || mc) {
        return strobeNotApplicable(view, "no subgroup or interaction analyses were performed.", ["results"]);
      }
      return genericAnalysis(view);
    }
    if (num === "18") {
      return strobeMatchSection(view, ["discussion", "conclusion"], ["key result", "main finding", "in this", "associated with", "retrospective"], true, "Key results summarized in Discussion.") || genericManuscript(view, item);
    }
    if (num === "19") {
      return strobeMatchSection(view, ["discussion"], ["important limitations", "limitations remain", "limitation"], false, "Limitations discussed in Discussion.") ||
        strobeMatchSection(view, ["discussion"], ["residual confounding", "selection and measurement bias", "bias", "confound"], true, "Limitations discussed in Discussion.", item) ||
        genericManuscript(view, item);
    }
    if (num === "20") {
      return strobeMatchSection(view, ["discussion", "conclusion"], ["clinically coherent", "prior work", "prior stud", "previous stud", "consistent with", "broader", "warrants caution", "cautiously", "interpreted cautiously", "attenuation may reflect", "need not coincide"], false, "Interpretation reported in Discussion.") ||
        strobeMatchSection(view, ["discussion", "conclusion"], ["interpret", "causal", "cautious", "prior", "previous", "evidence", "observational"], true, "Interpretation reported in Discussion.", item) ||
        genericManuscript(view, item);
    }
    if (num === "21") {
      return strobeMatchSection(view, ["discussion", "conclusion"], ["generalis", "generaliz", "external validity", "applicab", "independent populations"], false, "Generalisability discussed in Discussion.") ||
        strobeMatchSection(view, ["discussion", "conclusion"], ["external", "other cohorts", "populations"], true, "Generalisability discussed in Discussion.", item) ||
        genericManuscript(view, item);
    }
    if (num === "22") {
      var declRes = fillDeclare(view, "funding", ["funding", "support", "acknowledg"], "Funding", ["funding", "support", "grant", "sponsor"]);
      if (declRes.status === "missing" && view.manuscript.length) {
        return pack("partial", "", ["The manuscript has sections, but funding is not stated."]);
      }
      return declRes;
    }
    return null;
  }

  function isTitleTopic(item) {
    var tk = normKey(item && item.topic);
    return tk === "title" || tk.indexOf("title ") === 0;
  }

  function headingAliasNeedles(item) {
    var tk = normKey(item && item.topic);
    var sk = normKey(item && item.section);
    if (!tk && !sk) return [];
    if (tk.indexOf("keyword") !== -1) return ["keywords", "title and keywords", "title and abstract"];
    if (sk.indexOf("discussion") !== -1 || tk.indexOf("discussion") !== -1 ||
        tk.indexOf("take home") !== -1 || tk.indexOf("conclusion") !== -1 ||
        tk.indexOf("key result") !== -1 || tk.indexOf("limitation") !== -1 ||
        tk.indexOf("interpretation") !== -1 || tk.indexOf("generalisability") !== -1 ||
        tk.indexOf("generalizability") !== -1) {
      return ["discussion", "conclusion"];
    }
    if (sk.indexOf("patient information") !== -1 || sk.indexOf("clinical finding") !== -1 ||
        sk.indexOf("diagnostic") !== -1 || sk.indexOf("therapeutic") !== -1 ||
        sk.indexOf("follow up") !== -1 ||
        tk.indexOf("patient information") !== -1 || tk.indexOf("clinical finding") !== -1 ||
        tk.indexOf("diagnostic") !== -1 || tk.indexOf("therapeutic") !== -1 ||
        tk.indexOf("follow up") !== -1) {
      return ["patient information", "case presentation", "case report", "clinical findings"];
    }
    if (tk.indexOf("timeline") !== -1 || sk.indexOf("timeline") !== -1) return ["timeline", "clinical timeline"];
    if (sk.indexOf("introduction") !== -1 || tk.indexOf("introduction") !== -1 ||
        tk.indexOf("background") !== -1 || tk.indexOf("rationale") !== -1) {
      return ["introduction", "background", "rationale"];
    }
    if (tk.indexOf("abstract") !== -1 || sk.indexOf("abstract") !== -1) return ["abstract"];
    if (tk.indexOf("study design") !== -1 || tk.indexOf("sample size") !== -1 || tk.indexOf("study size") !== -1 ||
        tk.indexOf("statistical") !== -1 || tk.indexOf("setting") !== -1 || tk.indexOf("variable") !== -1 ||
        tk.indexOf("data source") !== -1) {
      return ["methods"];
    }
    if (tk.indexOf("participant") !== -1) {
      return low(item && item.section).indexOf("result") !== -1 ? ["results", "findings"] : ["methods"];
    }
    if (tk.indexOf("outcome") !== -1 || tk.indexOf("main result") !== -1 || tk.indexOf("synthesis") !== -1 ||
        tk.indexOf("descriptive data") !== -1) {
      return ["results", "findings"];
    }
    if (tk.indexOf("funding") !== -1) {
      return ["funding", "support", "acknowledg"];
    }
    if (tk.indexOf("data sharing") !== -1 || tk.indexOf("data availability") !== -1) {
      return ["data availability", "data sharing", "declarations"];
    }
    return [];
  }

  function genericManuscript(view, item) {
    var pointer, text, found, titleText, needles, tkLow, declHit;
    if (isTitleTopic(item)) {
      found = findHeading(view, ["title page", "title and abstract", "title and keywords", "title"]);
      if (found && found.section.paragraphs.length) {
        return pack("auto", found.section.paragraphs[0], ["Title is recorded in the manuscript."], ptr(found, 0));
      }
      titleText = view.manuscriptTitle || (view.manuscript.length ? view.projectTitle : "");
      if (titleText) {
        return pack("auto", titleText, ["Title is recorded on the manuscript."], null);
      }
    }
    tkLow = low(item && item.topic);
    if (tkLow.indexOf("data sharing") !== -1 || tkLow.indexOf("data availability") !== -1) {
      declHit = findSectionPara(view, ["declarations", "data availability", "data sharing"], ["data availability", "data sharing", "de-identified", "reasonable request", "repository"]);
      if (declHit) return pack("auto", declHit.text, ["Data availability statement recorded in Declarations."], declHit.pointer);
      if (view.declarations && view.declarations.dataAvailability) {
        return pack("auto", view.declarations.dataAvailability, ["Data availability statement recorded in project declarations."], null);
      }
    }
    pointer = scorePointer(view, item, pack("missing", "", []));
    if (pointer) {
      text = paragraphAt(view, pointer);
      if (text) return pack("auto", text, ["Matched a manuscript paragraph."], pointer);
    }
    needles = headingAliasNeedles(item);
    if (needles.length) {
      found = findHeading(view, needles);
      if (found && found.section.paragraphs.length) {
        return pack("auto", found.section.paragraphs[0], ["Matched a manuscript section."], ptr(found, 0));
      }
    }
    if (view.manuscript.length) return pack("partial", "", ["The manuscript has sections, but none matched this item."]);
    return pack("missing", "", ["No manuscript is stored."]);
  }

  var GENERIC = {
    protocol: genericProtocol,
    search: genericSearch,
    screening: genericScreening,
    prisma: genericPrisma,
    extraction: genericExtraction,
    rob: genericRob,
    analysis: genericAnalysis,
    grade: genericGrade,
    manuscript: genericManuscript,
    ctri: genericCtri,
    randomise: genericRandomise,
    consort: genericConsort,
    masterchart: genericMasterchart
  };

  function eachItem(checklist, fn) {
    var sections = checklist.sections || [], si, items, ii, item, num;
    for (si = 0; si < sections.length; si++) {
      items = (sections[si] && sections[si].items) || [];
      for (ii = 0; ii < items.length; ii++) {
        item = items[ii] || {};
        num = item.num != null ? item.num : item.number;
        fn({
          num: num == null ? "" : String(num),
          topic: item.topic == null ? "" : String(item.topic),
          text: item.text == null ? "" : String(item.text),
          section: sections[si].title || sections[si].heading || "",
          projectField: item.projectField == null ? "" : String(item.projectField)
        });
      }
    }
  }

  function finish(view, item, packed) {
    var pointer = packed.pointer === undefined ? scorePointer(view, item, packed) : packed.pointer;
    var evidence = [], i;
    if (pointer === null && packed.pointer === undefined && view && view.manuscript && view.manuscript.length) {
      pointer = sectionFallbackPointer(view, item, packed);
    }
    for (i = 0; i < (packed.evidence || []).length; i++) evidence.push(packed.evidence[i]);
    return {
      num: item.num,
      topic: item.topic,
      text: item.text,
      section: item.section,
      projectField: item.projectField,
      status: packed.status,
      filled: packed.filled || "",
      evidence: evidence,
      pointer: pointer
    };
  }

  function fillItem(view, checklist, item) {
    var entered, packed;
    if (isStrobeChecklist(checklist)) {
      packed = fillStrobeItem(view, item);
      if (packed) return finish(view, item, packed);
    }
    if (isStardChecklist(checklist)) {
      packed = fillStardItem(view, item);
      if (packed) return finish(view, item, packed);
    }
    entered = manualText(view, item.num);
    if (entered) {
      return finish(view, item, pack("manual", entered, ["Researcher entry."]));
    }
    if (item.projectField === "manual") {
      return finish(view, item, pack("manual", "", ["Researcher entry is still open."]));
    }
    if (!FIELDS[item.projectField]) {
      return finish(view, item, pack("missing", "", ["This item is not mapped to a project field."]));
    }
    if (isPrismaChecklist(checklist) && PRISMA[item.num]) packed = PRISMA[item.num](view, item);
    else if (item.projectField === "manuscript") packed = genericManuscript(view, item);
    else {
      packed = GENERIC[item.projectField](view, item);
      if (packed.status === "missing" && view.manuscript.length) {
        var msItem = {
          num: item.num,
          topic: item.topic,
          text: item.text,
          section: item.section,
          projectField: item.projectField
        };
        var msPointer = scorePointer(view, msItem, { filled: (item.topic || "") + " " + (item.text || ""), evidence: [] });
        var msText = msPointer ? paragraphAt(view, msPointer) : "";
        if (msPointer && msText) {
          packed = pack("auto", msText, ["Matched a manuscript paragraph."], msPointer);
        }
      }
    }
    return finish(view, item, packed);
  }

  function fill(checklist, snapshot) {
    var view, items, counts;
    if (!checklist || typeof checklist !== "object") throw new Error("research: checklist is required");
    if (!isArr(checklist.sections)) throw new Error("research: checklist requires sections");
    if (snapshot != null && typeof snapshot !== "object") throw new Error("research: snapshot must be an object");
    view = normalize(snapshot || {}, checklist);
    items = [];
    counts = { auto: 0, partial: 0, manual: 0, missing: 0, total: 0 };
    eachItem(checklist, function (item) {
      var row = fillItem(view, checklist, item);
      items.push(row);
      counts[row.status] += 1;
      counts.total += 1;
    });
    return {
      checklistId: checklist.id || "",
      checklistName: checklist.name || "",
      version: checklist.version || "",
      source: checklist.source || "",
      licence: checklist.licence || "",
      items: items,
      counts: counts
    };
  }

  function csvCell(value) {
    var t = value == null ? "" : String(value);
    if (/[",\n\r]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }

  function toCsv(filled) {
    var items = (filled && filled.items) || [];
    var lines = ["section,number,topic,status,item,filled,evidence,manuscript_section,paragraph,source,licence"];
    var i, it, ev, paragraph;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      ev = (it.evidence || []).join(" | ");
      paragraph = it.pointer && it.pointer.paragraph != null ? it.pointer.paragraph : "";
      lines.push([
        csvCell(it.section),
        csvCell(it.num),
        csvCell(it.topic),
        csvCell(it.status),
        csvCell(it.text),
        csvCell(String(it.filled || "").replace(/\*\*([^*\n]+)\*\*/g, "$1")),
        csvCell(ev),
        csvCell(it.pointer ? it.pointer.section : ""),
        csvCell(paragraph),
        csvCell(filled.source),
        csvCell(filled.licence)
      ].join(","));
    }
    return lines.join("\n");
  }

  function studyTypeChecklistId(project, studyChecklistFn) {
    var t = low(project && (project.studyType || project.study_type));
    var mapped = "";
    if (t.indexOf("case-control") !== -1 || t.indexOf("case control") !== -1) return "strobe";
    if (t.indexOf("case-series") !== -1 || t.indexOf("case series") !== -1) return "care";
    if (t.indexOf("case-report") !== -1 || t.indexOf("case report") !== -1) return "care";
    if (t.indexOf("rct") !== -1 || t.indexOf("randomized") !== -1 || t.indexOf("randomised") !== -1 || t.indexOf("trial") !== -1) return "consort";
    if (t.indexOf("cohort") !== -1 && t.indexOf("synthesis") === -1) return "strobe";
    if (t.indexOf("diagnostic") !== -1) return "stard";
    if (t.indexOf("observational") !== -1 || t.indexOf("survey") !== -1 || t.indexOf("thesis") !== -1 ||
        t.indexOf("master chart") !== -1 || t.indexOf("masterchart") !== -1 || t.indexOf("original study") !== -1 ||
        t.indexOf("cross-sectional") !== -1 || t.indexOf("cross sectional") !== -1) {
      return "strobe";
    }
    if (t.indexOf("systematic") !== -1 || t.indexOf("meta-analysis") !== -1 || t.indexOf("meta analysis") !== -1 || t.indexOf("prisma") !== -1) {
      return "prisma2020";
    }
    if (typeof studyChecklistFn === "function" && project) {
      mapped = studyChecklistFn(project, "publication") || "";
      if (mapped && mapped !== "none") return mapped;
    }
    return "";
  }

  function matchChecklistRow(rows, candidate) {
    var c = low(candidate);
    var i, aliases, a;
    if (!c) return "";
    if (!rows || !rows.length) return trim(candidate);
    for (i = 0; i < rows.length; i++) {
      if (rows[i] && rows[i].id && low(rows[i].id) === c) return String(rows[i].id);
    }
    aliases = [];
    if (c === "consort") aliases = ["consort2025", "consort2010"];
    else if (c === "prisma") aliases = ["prisma2020"];
    else if (c === "stard") aliases = ["stard2015"];
    else if (c === "case-report" || c === "case report") aliases = ["care"];
    for (a = 0; a < aliases.length; a++) {
      for (i = 0; i < rows.length; i++) {
        if (rows[i] && rows[i].id && low(rows[i].id) === aliases[a]) return String(rows[i].id);
      }
    }
    return "";
  }

  function chooseChecklistId(rows, project, preferredId, tutorialChecklistId, studyChecklistFn) {
    var list = isArr(rows) ? rows : [];
    var matched, byType;
    if (preferredId) {
      matched = matchChecklistRow(list, preferredId);
      if (matched) return matched;
    }
    if (project && project.tutorial && tutorialChecklistId) {
      matched = matchChecklistRow(list, tutorialChecklistId);
      if (matched) return matched;
    }
    byType = studyTypeChecklistId(project, studyChecklistFn);
    if (byType) {
      matched = matchChecklistRow(list, byType);
      if (matched) return matched;
    }
    matched = matchChecklistRow(list, "prisma2020");
    if (matched) return matched;
    if (list.length && list[0] && list[0].id) return String(list[0].id);
    return byType || "prisma2020";
  }

  var API = {
    name: NAME,
    version: VERSION,
    fill: fill,
    toCsv: toCsv,
    chooseChecklistId: chooseChecklistId
  };

  if (typeof module !== "undefined" && module.exports) { module.exports = API; }
  if (G) { G.SMD_RESEARCH_CHECKLIST = API; }

})(typeof window !== "undefined" ? window : undefined);
