/* StewardMD - BugCompass decision engine (bug-compass-engine.js).
 * Exposes window.BC_ENGINE. Pure ES5, NO DOM access, deterministic.
 * Implements plan §4: resolve, union, hazards, battle, rank, finishThem, titles, moods. */
(function (root) {
  "use strict";

  var STATUS_SCORE = {
    expected: 4,
    variable: 3,
    unknown: 2,
    contraindicated_at_site: 1,
    not_expected: 0
  };
  /* Worst-case precedence for unrefined parent targets (§4.1 step 4) */
  var WORST_PRECEDENCE = {
    not_expected: 5,
    contraindicated_at_site: 4,
    variable: 3,
    unknown: 2,
    expected: 1
  };
  var AWARE_TIER = { A: 1, W: 2, R: 3 };
  var MOOD_BY_STATUS = {
    expected: "sad",
    variable: "dizzy",
    contraindicated_at_site: "shielded",
    not_expected: "smug",
    unknown: "fog"
  };

  var matrixMemo = {};
  var titleMemo = {};
  function clearMemo() { matrixMemo = {}; titleMemo = {}; }
  try {
    if (root.document && root.document.addEventListener) {
      root.document.addEventListener("smd:abg-ready", clearMemo);
    }
  } catch (e) {}

  function S() { return root.BC_SAFETY; }
  function ABGData() { return (root.ABG && root.ABG._data) || { COVERAGE: [], COLS: [] }; }
  function Store() { return root.ABG_STORE || null; }

  function abgDataEnabled(ctx) {
    if (ctx && typeof ctx.abgDataOn === "boolean") return ctx.abgDataOn;
    try {
      if (root.SMD_ABG_FLAGS && typeof root.SMD_ABG_FLAGS.data === "function") return root.SMD_ABG_FLAGS.data();
    } catch (e) {}
    return true;
  }

  var HARD_BUGS = {
    mrsa: 1,
    esbl: 1,
    cre: 1,
    escappm: 1,
    pseud: 1,
    acineto: 1,
    efaecium: 1,
    steno: 1
  };

  function findCoverageEntry(drugIdOrAgent) {
    var safety = S();
    var data = ABGData();
    var rows = data.COVERAGE || [];
    var agentName = safety.getAgent(drugIdOrAgent) || drugIdOrAgent;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].agent === agentName) return { row: rows[i], index: i };
    }
    return { row: null, index: -1 };
  }

  function findCoverageRow(drugIdOrAgent) {
    return findCoverageEntry(drugIdOrAgent).row;
  }

  /* Fixed breadth title ladder per drug (independent of battle efficacy). */
  function titleFor(drugIdOrAgent) {
    var safety = S();
    var meta = safety.getMeta(drugIdOrAgent);
    var drugId = meta ? meta.id : drugIdOrAgent;
    if (drugId && titleMemo[drugId]) return titleMemo[drugId];

    var entry = findCoverageEntry(drugId || drugIdOrAgent);
    var row = entry.row;
    var rowIndex = entry.index;
    var score = 0;
    var hasCre = false;

    if (row && row.cov) {
      for (var k in row.cov) {
        if (!row.cov.hasOwnProperty(k)) continue;
        var v = row.cov[k];
        var base = v === 2 ? 1 : v === 1 ? 0.5 : 0;
        score += HARD_BUGS[k] ? base * 2 : base;
      }
      hasCre = row.cov.cre === 1 || row.cov.cre === 2;
    }

    var aw = safety.getAware(drugId) || (meta && meta.aware) || "W";
    var rank = "Squire";
    if (aw === "R" && hasCre) rank = "Emperor";
    else if (score >= 12) rank = "King";
    else if (score >= 9) rank = "Prince";
    else if (score >= 7) rank = "Duke";
    else if (score >= 5) rank = "Knight";
    else if (score >= 3.5) rank = "Soldier";

    var isFemale = rowIndex >= 0 && (rowIndex % 2 === 1);
    var word = rank;
    if (isFemale) {
      if (rank === "Emperor") word = "Empress";
      else if (rank === "King") word = "Queen";
      else if (rank === "Prince") word = "Princess";
      else if (rank === "Duke") word = "Duchess";
    }
    var img = "media/bugcompass/warriors/" + rank.toLowerCase() + "-" + (isFemale ? "f" : "m") + ".webp";
    var res = { rank: rank, word: word, img: img };
    if (drugId && row) titleMemo[drugId] = res;
    return res;
  }

  function getTargetInfo(targetId) {
    var safety = S();
    if (safety.SUB_TARGETS[targetId]) return safety.SUB_TARGETS[targetId];
    var cols = ABGData().COLS || [];
    for (var i = 0; i < cols.length; i++) {
      if (cols[i].id === targetId) return cols[i];
    }
    return { id: targetId, label: targetId, group: "other" };
  }

  function allTargetIds() {
    var cols = ABGData().COLS || [];
    var out = [];
    for (var i = 0; i < cols.length; i++) out.push(cols[i].id);
    return out;
  }

  function targetIdsForDrugMatch(targetId) {
    var safety = S();
    var sub = safety.SUB_TARGETS[targetId];
    if (sub) return [targetId, sub.parent];
    return [targetId];
  }

  function scopeDisplayLabel(scopeId) {
    var st = Store();
    if (st && st.loaded && st.loaded() && st.scopeLabel) {
      try {
        var lbl = st.scopeLabel(scopeId);
        if (lbl) return lbl;
      } catch (e) {}
    }
    if (scopeId === "india") return "India pooled";
    if (scopeId === "local") return "My hospital";
    return scopeId || "India pooled";
  }

  function parseYearFromPeriod(periodOrYear) {
    if (typeof periodOrYear === "number") return periodOrYear;
    if (!periodOrYear) return null;
    var m = String(periodOrYear).match(/(20\d{2}|19\d{2})/g);
    if (!m || !m.length) return null;
    return parseInt(m[m.length - 1], 10);
  }

  function lookupLocal(drugId, targetId, ctx) {
    var safety = S();
    var meta = safety.getMeta(drugId);
    if (!meta) return null;
    var orgKey = targetId;
    var orgName = safety.ORG_MAP.hasOwnProperty(orgKey) ? safety.ORG_MAP[orgKey] : null;
    var scope = (ctx && ctx.scope) || "india";

    /* Hook for unit/engine tests (ctx.localOverride) */
    if (ctx && ctx.localOverride) {
      var ov = null;
      if (typeof ctx.localOverride === "function") {
        ov = ctx.localOverride(orgName, meta.local, targetId, meta.id);
      } else {
        ov = ctx.localOverride[targetId + "|" + meta.id] ||
             (orgName ? ctx.localOverride[orgName + "|" + meta.local] : null) ||
             null;
      }
      if (ov) {
        return normalizeLocalRecord(ov, scope, ctx);
      }
    }

    if (!abgDataEnabled(ctx)) return null;
    if (!orgName) return null;
    var st = Store();
    if (!st || !st.loaded || !st.loaded() || !st.susceptibility) return null;
    var res = null;
    try {
      res = st.susceptibility(orgName, meta.local, { scope: scope });
    } catch (e) {
      res = null;
    }
    if (!res || res.intrinsic || typeof res.s !== "number") return null;
    return normalizeLocalRecord(res, scope, ctx);
  }

  function normalizeLocalRecord(res, scope, ctx) {
    var n = res.n != null ? res.n : null;
    var period = res.period || (res.year ? String(res.year) : null);
    var refYear = (ctx && ctx.currentYear) || new Date().getFullYear();
    var dataYear = parseYearFromPeriod(period || res.year);
    var stale = !!(dataYear && (refYear - dataYear > 3));
    var lowN = !!(res.lowN || (n != null && n < 30) || n == null);
    var failed = !!(res.failed || res.passed === false);
    var warning = null;
    if (failed) {
      warning = "Local check failed; built-in spectrum kept";
    } else if (lowN) {
      warning = "Low isolate count (" + (n != null ? "n=" + n : "n not given") + " < 30); built-in spectrum kept";
    } else if (stale) {
      warning = "Local data older than 3 years (" + period + "); built-in spectrum kept";
    }
    return {
      s: res.s,
      n: n,
      period: period,
      scope: scope,
      scopeLabel: res.scopeLabel || scopeDisplayLabel(scope),
      lowN: lowN,
      stale: stale,
      failed: failed,
      usable: !failed && !lowN && !stale,
      warning: warning
    };
  }

  function resolveLeaf(drugId, targetId, ctx) {
    var safety = S();
    var meta = safety.getMeta(drugId);
    if (!meta) {
      return {
        drugId: drugId,
        targetId: targetId,
        status: "unknown",
        reasons: ["unknown_drug"],
        reasonTexts: ["Unknown antibiotic"],
        localPct: null,
        n: null,
        period: null,
        scopeLabel: null,
        ruleIds: [],
        localWarning: null,
        unrefined: false
      };
    }

    var site = (ctx && ctx.site) || "general";
    var scope = (ctx && ctx.scope) || "india";
    var useLocal = !!(ctx && ctx.useLocal);
    var mustKill = (ctx && ctx.mustKill !== undefined) ? !!ctx.mustKill : true;
    var regLen = (ctx && ctx.regimenIds) ? ctx.regimenIds.length : 1;
    var isMono = regLen <= 1;

    var reasons = [];
    var reasonTexts = [];
    var ruleIds = [];
    var status = null;
    var i, r;

    /* Step 1: SITE_DISQUALIFIERS -> contraindicated_at_site */
    for (i = 0; i < safety.SITE_DISQUALIFIERS.length; i++) {
      r = safety.SITE_DISQUALIFIERS[i];
      if (r.drugs.indexOf(meta.id) !== -1 && r.sites.indexOf(site) !== -1) {
        if (r.monoOnly && !isMono) continue;
        status = "contraindicated_at_site";
        reasons.push(r.code);
        reasonTexts.push(r.reason);
        ruleIds.push(r.id);
        break;
      }
    }

    /* Step 2: CLINICAL_INVALIDATIONS (forced status or cap) */
    var capToVariable = null;
    var matchIds = targetIdsForDrugMatch(targetId);
    if (!status) {
      for (i = 0; i < safety.CLINICAL_INVALIDATIONS.length; i++) {
        r = safety.CLINICAL_INVALIDATIONS[i];
        if (r.drugs.indexOf(meta.id) === -1) continue;
        if (r.sites && r.sites.indexOf(site) === -1) continue;
        if (r.monoOnly && !isMono) continue;
        var targetMatches = r.targets === "*";
        if (!targetMatches) {
          for (var m = 0; m < matchIds.length; m++) {
            if (r.targets.indexOf(matchIds[m]) !== -1) { targetMatches = true; break; }
          }
        }
        if (!targetMatches) continue;
        if (r.status) {
          status = r.status;
          reasons.push(r.code);
          reasonTexts.push(r.reason);
          ruleIds.push(r.id);
          break;
        }
        if (r.capStatus === "variable") {
          capToVariable = r;
        }
      }
    }

    /* Step 3: Patient isolate AST hook (v1.1) */
    var astOverride = false;
    if (!status && ctx && ctx.isolateAst && ctx.isolateAst[targetId] && ctx.isolateAst[targetId][meta.id]) {
      var ast = String(ctx.isolateAst[targetId][meta.id]).toUpperCase();
      if (ast === "S") { status = "expected"; reasons.push("ast_s"); reasonTexts.push("Patient isolate reported Susceptible"); astOverride = true; }
      else if (ast === "I" || ast === "SDD") { status = "variable"; reasons.push("ast_i"); reasonTexts.push("Patient isolate reported Intermediate / SDD"); astOverride = true; }
      else if (ast === "R") { status = "not_expected"; reasons.push("ast_r"); reasonTexts.push("Patient isolate reported Resistant"); astOverride = true; }
    }

    /* Step 4: Baseline grid + SUB_TARGETS overrides */
    if (!status) {
      var sub = safety.SUB_TARGETS[targetId];
      if (sub && sub.overrides && sub.overrides[meta.id]) {
        status = sub.overrides[meta.id];
        ruleIds.push("sub:" + targetId);
      } else {
        var lookupId = sub ? sub.parent : targetId;
        var ukKey = meta.id + "|" + lookupId;
        if (safety.UNKNOWN_CELLS[ukKey]) {
          status = "unknown";
          reasons.push("unknown_evidence");
          reasonTexts.push(safety.UNKNOWN_CELLS[ukKey]);
        } else {
          var row = findCoverageRow(meta.id);
          if (!row) {
            status = "unknown";
            reasons.push("no_row");
            reasonTexts.push("Not found in reference spectrum");
          } else {
            var val = row.cov ? row.cov[lookupId] : 0;
            if (val === 2) status = "expected";
            else if (val === 1) {
              status = "variable";
              reasons.push("grid_variable");
              reasonTexts.push(row.note || "Variable or partial activity in reference spectrum");
            } else {
              status = "not_expected";
              reasons.push(inferGapCode(meta.id, lookupId));
              reasonTexts.push(row.note || "Not active against this target in reference spectrum");
            }
          }
        }
      }
    }

    /* Apply cap from clinical invalidation (e.g. rifampicin never alone, AG monotherapy GPC) */
    if (capToVariable && status === "expected") {
      status = "variable";
      reasons.unshift(capToVariable.code);
      reasonTexts.unshift(capToVariable.reason);
      ruleIds.push(capToVariable.id);
    }

    /* Step 5: Local data lookup (always attached; gate only when useLocal && mustKill && !astOverride) */
    var localRec = lookupLocal(meta.id, targetId, ctx);
    var localPct = localRec ? localRec.s : null;
    var localN = localRec ? localRec.n : null;
    var localPeriod = localRec ? localRec.period : null;
    var localScopeLabel = localRec ? localRec.scopeLabel : scopeDisplayLabel(scope);
    var localWarning = localRec ? localRec.warning : null;

    if (useLocal && mustKill && !astOverride && localRec && localRec.usable && status === "expected") {
      if (localRec.s < 50) {
        status = "not_expected";
        reasons.unshift("local_low");
        reasonTexts.unshift("Only " + Math.round(localRec.s) + "% susceptible in " + localScopeLabel + " (n=" + localRec.n + ")");
        ruleIds.push("local_gate_low");
      } else if (localRec.s < 80) {
        status = "variable";
        reasons.unshift("local_moderate");
        reasonTexts.unshift(Math.round(localRec.s) + "% susceptible in " + localScopeLabel + " (n=" + localRec.n + ")");
        ruleIds.push("local_gate_mod");
      }
    }

    if (!reasons.length) {
      if (status === "expected") { reasons.push("covered"); reasonTexts.push("Expected activity in reference spectrum"); }
      else if (status === "variable") { reasons.push("grid_variable"); reasonTexts.push("Variable activity"); }
      else if (status === "not_expected") { reasons.push(inferGapCode(meta.id, targetId)); reasonTexts.push("Not active"); }
      else { reasons.push("unknown"); reasonTexts.push("Insufficient evidence"); }
    }

    return {
      drugId: meta.id,
      targetId: targetId,
      status: status,
      reasons: reasons,
      reasonTexts: reasonTexts,
      localPct: localPct,
      n: localN,
      period: localPeriod,
      scopeLabel: localScopeLabel,
      ruleIds: ruleIds,
      localWarning: localWarning,
      unrefined: false
    };
  }

  function inferGapCode(drugId, targetId) {
    if (targetId === "esbl") return "esbl";
    if (targetId === "escappm") return "ampc";
    if (targetId === "cre_kpc") return "kpc";
    if (targetId === "cre_oxa48") return "oxa48";
    if (targetId === "cre_mbl") return "mbl";
    if (targetId === "cre") return "cre";
    if (targetId === "mrsa") return "mrsa";
    if (targetId === "vre" || targetId === "efaecium") return "vre";
    if (targetId === "atyp") return "no_wall";
    return "intrinsic";
  }

  function resolve(drugIdOrAgent, targetId, ctx) {
    var safety = S();
    var meta = safety.getMeta(drugIdOrAgent);
    var drugId = meta ? meta.id : drugIdOrAgent;
    ctx = ctx || {};

    var useMemo = !ctx.localOverride && !ctx.isolateAst && (!ctx.regimenIds || ctx.regimenIds.length <= 1);
    var site = ctx.site || "general";
    var scope = ctx.scope || "india";
    var useLocal = !!ctx.useLocal;
    var mustKill = (ctx.mustKill !== undefined) ? !!ctx.mustKill : true;
    var dataOn = abgDataEnabled(ctx);
    var mKey = useMemo ? (scope + "|" + site + "|" + (useLocal ? 1 : 0) + "|" + (mustKill ? 1 : 0) + "|" + (dataOn ? 1 : 0) + "|" + drugId + "|" + targetId) : null;
    if (mKey && matrixMemo[mKey]) return matrixMemo[mKey];

    var out;
    var children = safety.PARENT_CHILDREN[targetId];
    if (children && children.length) {
      /* Unrefined parent: worst case across children (§3.6 & §4.1 step 4) */
      var childRes = [];
      var worst = null;
      for (var i = 0; i < children.length; i++) {
        var r = resolveLeaf(drugId, children[i], ctx);
        childRes.push(r);
        if (!worst || WORST_PRECEDENCE[r.status] > WORST_PRECEDENCE[worst.status]) {
          worst = r;
        }
      }
      /* Keep parent local % if any (e.g. efaecium has store data even when unrefined) */
      var parentLocal = lookupLocal(drugId, targetId, ctx);
      var reasons = worst.reasons.slice();
      var reasonTexts = worst.reasonTexts.slice();
      if (reasons[0] !== "type_not_known") {
        reasons.push("type_not_known");
      }
      reasonTexts.unshift("Type not known: assuming the toughest (" + getTargetInfo(worst.targetId).short + ")");
      out = {
        drugId: drugId,
        targetId: targetId,
        status: worst.status,
        reasons: reasons,
        reasonTexts: reasonTexts,
        localPct: parentLocal ? parentLocal.s : worst.localPct,
        n: parentLocal ? parentLocal.n : worst.n,
        period: parentLocal ? parentLocal.period : worst.period,
        scopeLabel: parentLocal ? parentLocal.scopeLabel : worst.scopeLabel,
        ruleIds: worst.ruleIds.slice(),
        localWarning: parentLocal ? parentLocal.warning : worst.localWarning,
        unrefined: true,
        typeNotKnown: true,
        childResults: childRes
      };
    } else {
      out = resolveLeaf(drugId, targetId, ctx);
    }

    if (mKey) matrixMemo[mKey] = out;
    return out;
  }

  function uniqueDrugIds(drugIds) {
    var safety = S();
    var seen = {}, out = [];
    for (var i = 0; i < (drugIds || []).length; i++) {
      var m = safety.getMeta(drugIds[i]);
      var id = m ? m.id : drugIds[i];
      if (id && !seen[id]) { seen[id] = 1; out.push(id); }
    }
    return out;
  }

  function matchingSynergies(drugIds, targets) {
    var safety = S();
    var ids = uniqueDrugIds(drugIds);
    var out = [];
    for (var i = 0; i < safety.SYNERGY_RECORDS.length; i++) {
      var rec = safety.SYNERGY_RECORDS[i];
      var hasAllDrugs = true;
      for (var d = 0; d < rec.drugs.length; d++) {
        if (ids.indexOf(rec.drugs[d]) === -1) { hasAllDrugs = false; break; }
      }
      if (!hasAllDrugs) continue;
      if (!targets || !targets.length) {
        out.push(rec);
        continue;
      }
      var hasTarget = false;
      for (var t = 0; t < targets.length; t++) {
        if (rec.targets.indexOf(targets[t]) !== -1) { hasTarget = true; break; }
      }
      if (hasTarget) out.push(rec);
    }
    return out;
  }

  function joinDrugNames(names) {
    if (!names || !names.length) return "";
    if (names.length === 1) return names[0];
    if (names.length === 2) return names[0] + " and " + names[1];
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  function stripHazardPrefix(text) {
    return String(text || "").replace(/^(?:Do not combine|Don't combine|Kidney alarm|Safety warning|Safety note)\s*:\s*/i, "");
  }

  var curSite = "general";
  function formatGroupedHazard(rule, drugNames) {
    var namesList = joinDrugNames(drugNames);
    var many = drugNames.length > 2;
    var title, body;
    if (rule.id === "ph_double_bl") {
      title = "Don't combine these";
      body = namesList + (many
        ? " are all beta-lactams (the penicillin and cephalosporin family). Extra ones kill nothing new and add side effects."
        : " are both beta-lactams (the penicillin and cephalosporin family). The second one kills nothing new and adds side effects.");
    } else if (rule.id === "ph_same_class") {
      title = "Don't combine same family";
      body = namesList + (many
        ? " are all from the same family and work the same way. Extra ones add side effects, not kills."
        : " are from the same family and work the same way. Pick one.");
    } else if (rule.id === "ph_double_anaer") {
      title = "Don't double up on anaerobes";
      body = namesList + (many
        ? " all kill anaerobes (bugs that live without air). Extra ones add side effects, not kills."
        : " both kill anaerobes (bugs that live without air). The second one adds side effects, not kills.");
    } else if (rule.id === "ph_redundant_gpc") {
      title = "Don't combine Gram-positive drugs";
      body = namesList + " do the same job on Gram-positive bugs. Pick one.";
    } else if (rule.id === "ph_vanc_piptazo") {
      title = "Kidney alarm";
      body = "Vancomycin plus Pip-Taz raises the risk of kidney injury. Cefepime or meropenem is a safer partner.";
    } else if (rule.id === "ph_nephro_combo") {
      title = "Kidney alarm";
      body = namesList + " together can harm the kidneys. Combine only if there is no other choice.";
    } else if (rule.title) {
      title = rule.title;
      body = (rule.body || "").replace("{drugs}", namesList);
    } else {
      title = rule.severity === "hard_exclude" ? "Don't combine these" : "Safety caution";
      body = stripHazardPrefix(rule.text);
    }
    return {
      title: title,
      body: body,
      text: title + ": " + body
    };
  }

  function hazards(drugIds, targets) {
    var safety = S();
    var ids = uniqueDrugIds(drugIds);
    var tIds = [];
    for (var ti = 0; ti < (targets || []).length; ti++) {
      tIds.push(typeof targets[ti] === "string" ? targets[ti] : targets[ti].id);
    }
    var groupsByRule = {};
    var groupOrder = [];
    var rawHighWarningCount = 0;
    for (var i = 0; i < ids.length; i++) {
      for (var j = i + 1; j < ids.length; j++) {
        var a = safety.getMeta(ids[i]);
        var b = safety.getMeta(ids[j]);
        if (!a || !b) continue;
        for (var h = 0; h < safety.PAIR_HAZARDS.length; h++) {
          var rule = safety.PAIR_HAZARDS[h];
          if (rule.match(a, b, tIds, curSite)) {
            if (rule.severity === "high_warning") rawHighWarningCount++;
            var grp = groupsByRule[rule.id];
            if (!grp) {
              grp = {
                rule: rule,
                pairs: [],
                drugSet: {}
              };
              groupsByRule[rule.id] = grp;
              groupOrder.push(rule.id);
            }
            grp.pairs.push([a.id, b.id]);
            grp.drugSet[a.id] = 1;
            grp.drugSet[b.id] = 1;
          }
        }
      }
    }

    var list = [];
    var highWarnings = [];
    var hardExcludes = [];
    for (var gi = 0; gi < groupOrder.length; gi++) {
      var g = groupsByRule[groupOrder[gi]];
      var drugs = [];
      var drugNames = [];
      for (var di = 0; di < ids.length; di++) {
        if (g.drugSet[ids[di]]) {
          drugs.push(ids[di]);
          var dm = safety.getMeta(ids[di]);
          drugNames.push(dm ? dm.short : ids[di]);
        }
      }
      var copy = formatGroupedHazard(g.rule, drugNames);
      var item = {
        pair: g.pairs[0],
        pairs: g.pairs,
        drugs: drugs,
        drugNames: drugNames,
        severity: g.rule.severity,
        ruleId: g.rule.id,
        type: g.rule.type,
        title: copy.title,
        body: copy.body,
        text: copy.text
      };
      list.push(item);
      if (g.rule.severity === "hard_exclude") hardExcludes.push(item);
      else if (g.rule.severity === "high_warning") highWarnings.push(item);
    }

    var syns = matchingSynergies(ids, tIds);
    return {
      hazards: list,
      highWarnings: highWarnings,
      hardExcludes: hardExcludes,
      rawHighWarningCount: rawHighWarningCount,
      synergies: syns
    };
  }

  function tauntFromReason(code, targetId, res) {
    var info = getTargetInfo(targetId);
    if (code === "local_low" && res && res.localPct != null) {
      return "Only " + Math.round(res.localPct) + "% of us in your area fall for that (n=" + (res.n || "?") + ")";
    }
    if (code === "esbl") return "ESBL shield, ha!";
    if (code === "ampc") return "AmpC shield switched on!";
    if (code === "kpc") return "KPC carbapenemase fortress";
    if (code === "oxa48") return "OXA-48 fortress holds";
    if (code === "mbl") return "MBL metallo-shield: avibactam bounces off";
    if (code === "cre") return "Carbapenemase fortress";
    if (code === "mrsa") return "Methicillin? Cute.";
    if (code === "vre") return "VanA/VanB shield, try again";
    if (code === "no_wall") return "No cell wall to hit";
    if (code === "site_surfactant") return "Lung surfactant destroys that weapon";
    if (code === "site_csf") return "Can't cross the blood-brain barrier";
    if (code === "site_urine_only") return "Stays in the bladder, can't reach me here";
    if (code === "site_low_levels" || code === "site_low_urine") return "Doesn't reach levels at this site";
    if (code === "merino") return "MERINO risk in bacteraemia";
    if (code === "local_moderate" && res && res.localPct != null) return "Only " + Math.round(res.localPct) + "% local susceptibility (n=" + (res.n || "?") + ")";
    if (code === "synergy_only") return "Needs a cell-wall partner";
    if (code === "never_alone") return "Never use alone";
    if (code === "intrinsic") return "I was born immune to that";
    return "Not covered by this regimen (" + (info.short || info.label) + ")";
  }

  function union(drugIds, targetId, ctx) {
    var ids = uniqueDrugIds(drugIds);
    var subCtx = {};
    if (ctx) {
      for (var k in ctx) if (ctx.hasOwnProperty(k)) subCtx[k] = ctx[k];
    }
    subCtx.regimenIds = ids;

    if (!ids.length) {
      return {
        targetId: targetId,
        status: "not_expected",
        mood: "smug",
        reasons: ["empty_cart"],
        reasonTexts: ["No antibiotic selected"],
        taunt: "Nobody is fighting me yet",
        localPct: null,
        n: null,
        period: null,
        scopeLabel: scopeDisplayLabel(subCtx.scope || "india"),
        synergy: null,
        unrefined: !!(S().PARENT_CHILDREN[targetId]),
        perDrug: []
      };
    }

    var perDrug = [];
    for (var i = 0; i < ids.length; i++) {
      perDrug.push(resolve(ids[i], targetId, subCtx));
    }

    var syns = matchingSynergies(ids, [targetId]);
    var syn = syns.length ? syns[0] : null;

    var status = "not_expected";
    if (syn && syn.unionStatus === "expected") {
      /* Verify none of the synergy drugs are site-disqualified */
      var synSiteBlocked = false;
      for (var sd = 0; sd < perDrug.length; sd++) {
        if (syn.drugs.indexOf(perDrug[sd].drugId) !== -1 && perDrug[sd].status === "contraindicated_at_site") {
          synSiteBlocked = true;
          break;
        }
      }
      if (!synSiteBlocked) status = "expected";
    }

    if (status !== "expected") {
      var hasExp = false, hasVar = false, hasSite = false, hasUnk = false;
      for (var j = 0; j < perDrug.length; j++) {
        var st = perDrug[j].status;
        if (st === "expected") hasExp = true;
        else if (st === "variable") hasVar = true;
        else if (st === "contraindicated_at_site") hasSite = true;
        else if (st === "unknown") hasUnk = true;
      }
      if (hasExp) status = "expected";
      else if (hasVar) status = "variable";
      else if (hasSite) status = "contraindicated_at_site";
      else if (hasUnk) status = "unknown";
      else status = "not_expected";
    }

    /* Pick representative reasons and best local % among matching-status drugs */
    var reasons = [];
    var reasonTexts = [];
    var bestLocal = null;
    for (var p = 0; p < perDrug.length; p++) {
      var dr = perDrug[p];
      if (dr.status === status || (syn && status === "expected")) {
        for (var ri = 0; ri < dr.reasons.length; ri++) {
          if (reasons.indexOf(dr.reasons[ri]) === -1) reasons.push(dr.reasons[ri]);
        }
        for (var rti = 0; rti < dr.reasonTexts.length; rti++) {
          if (reasonTexts.indexOf(dr.reasonTexts[rti]) === -1) reasonTexts.push(dr.reasonTexts[rti]);
        }
        if (dr.localPct != null && (bestLocal == null || dr.localPct > bestLocal.localPct)) {
          bestLocal = dr;
        }
      }
    }
    if (!bestLocal) {
      for (var p2 = 0; p2 < perDrug.length; p2++) {
        if (perDrug[p2].localPct != null && (bestLocal == null || perDrug[p2].localPct > bestLocal.localPct)) {
          bestLocal = perDrug[p2];
        }
      }
    }
    if (syn && status === "expected") {
      reasons.unshift("synergy");
      reasonTexts.unshift(syn.label + ": " + syn.reason);
    }

    var firstCode = reasons[0] || "intrinsic";
    var taunt = (status === "expected") ? "Defeated" : tauntFromReason(firstCode, targetId, bestLocal);
    var unrefined = false;
    for (var u = 0; u < perDrug.length; u++) if (perDrug[u].unrefined) unrefined = true;

    return {
      targetId: targetId,
      status: status,
      mood: MOOD_BY_STATUS[status] || "smug",
      reasons: reasons,
      reasonTexts: reasonTexts,
      taunt: taunt,
      localPct: bestLocal ? bestLocal.localPct : null,
      n: bestLocal ? bestLocal.n : null,
      period: bestLocal ? bestLocal.period : null,
      scopeLabel: (bestLocal && bestLocal.scopeLabel) || scopeDisplayLabel(subCtx.scope || "india"),
      localWarning: bestLocal ? bestLocal.localWarning : null,
      synergy: syn,
      unrefined: unrefined,
      perDrug: perDrug
    };
  }

  function normalizeTargets(targets) {
    if (!targets || !targets.length) {
      var all = allTargetIds(), out = [];
      for (var i = 0; i < all.length; i++) out.push({ id: all[i], must: true });
      return out;
    }
    var list = [], seen = {};
    for (var j = 0; j < targets.length; j++) {
      var item = typeof targets[j] === "string" ? { id: targets[j], must: true } : { id: targets[j].id, must: targets[j].must !== false };
      if (!seen[item.id]) { seen[item.id] = 1; list.push(item); }
    }
    return list;
  }

  function battle(drugIds, targets, ctx) {
    curSite = (ctx && ctx.site) || "general";
    var ids = uniqueDrugIds(drugIds);
    var normTargets = normalizeTargets(targets);
    var targetIdList = normTargets.map(function (t) { return t.id; });
    var haz = hazards(ids, targetIdList);
    var lanes = { defeated: [], wounded: [], shielded: [], survivors: [], fog: [] };
    var results = [];
    var mustSurvivors = 0;

    for (var i = 0; i < normTargets.length; i++) {
      var t = normTargets[i];
      var info = getTargetInfo(t.id);
      var tCtx = {};
      if (ctx) {
        for (var k in ctx) if (ctx.hasOwnProperty(k)) tCtx[k] = ctx[k];
      }
      tCtx.mustKill = t.must;
      var u = union(ids, t.id, tCtx);
      var entry = {
        targetId: t.id,
        label: info.label || t.id,
        short: info.short || info.label || t.id,
        group: info.group || "other",
        must: t.must,
        status: u.status,
        mood: u.mood,
        taunt: u.taunt,
        reasons: u.reasons,
        reasonTexts: u.reasonTexts,
        localPct: u.localPct,
        n: u.n,
        period: u.period,
        scopeLabel: u.scopeLabel,
        localWarning: u.localWarning,
        synergy: u.synergy,
        unrefined: u.unrefined,
        perDrug: u.perDrug
      };
      results.push(entry);
      if (u.status === "expected") lanes.defeated.push(entry);
      else if (u.status === "variable") lanes.wounded.push(entry);
      else if (u.status === "contraindicated_at_site") lanes.shielded.push(entry);
      else if (u.status === "unknown") lanes.fog.push(entry);
      else {
        lanes.survivors.push(entry);
        if (t.must) mustSurvivors++;
      }
    }

    var ft = (ids.length && lanes.survivors.length && !(ctx && ctx.skipFinishThem))
      ? finishThem(ids, normTargets, ctx)
      : { mode: "none", totalSurvivors: lanes.survivors.length, suggestions: [] };

    return {
      drugIds: ids,
      targets: normTargets,
      results: results,
      lanes: lanes,
      counts: {
        defeated: lanes.defeated.length,
        wounded: lanes.wounded.length,
        shielded: lanes.shielded.length,
        survivors: lanes.survivors.length,
        fog: lanes.fog.length,
        total: normTargets.length,
        mustSurvivors: mustSurvivors
      },
      hazards: haz.hazards,
      highWarnings: haz.highWarnings,
      hardExcludes: haz.hardExcludes,
      synergies: haz.synergies,
      finishThem: ft,
      site: (ctx && ctx.site) || "general",
      scope: (ctx && ctx.scope) || "india",
      scopeLabel: scopeDisplayLabel((ctx && ctx.scope) || "india"),
      useLocal: !!(ctx && ctx.useLocal),
      abgDataOn: abgDataEnabled(ctx)
    };
  }

  /* Ranking-only stand-in when no drug in the regimen has a local number for this bug (chips stay
     honest): MSSA is beta-lactam-susceptible by definition; otherwise borrow the WEAKEST number of the
     same family for that bug, so an untested drug never outranks a tested one (amp-sulbactam on
     Klebsiella borrows amox-clav). */
  function proxyLocalPct(drugIds, targetId, tCtx) {
    var safety = S();
    if (targetId !== "mssa" && !(safety.ORG_MAP || {})[targetId]) return null;
    var best = null;
    for (var i = 0; i < drugIds.length; i++) {
      var m = safety.getMeta(drugIds[i]);
      if (!m || union([m.id], targetId, tCtx).status !== "expected") continue;
      var p = null;
      if (targetId === "mssa" && m.bl) p = 100;
      else if (m.family) {
        for (var agent in safety.META) {
          var m2 = safety.META[agent];
          if (!safety.META.hasOwnProperty(agent) || m2.id === m.id || m2.family !== m.family) continue;
          var u2 = union([m2.id], targetId, tCtx);
          if (u2.localPct != null && !u2.localWarning && (p == null || u2.localPct < p)) p = u2.localPct;
        }
      }
      if (p != null && (best == null || p > best)) best = p;
    }
    return best;
  }

  function evaluateCandidate(drugIds, normTargets, ctx) {
    curSite = (ctx && ctx.site) || "general";
    var safety = S();
    var tIds = normTargets.map(function (t) { return t.id; });
    var haz = hazards(drugIds, tIds);
    var resList = [];
    var mustExpected = 0, mustFailed = 0, niceExpected = 0;
    var allExpected = 0, allVariable = 0;
    var minLocalPct = null;
    var minLocalTarget = null;
    var anyHighWarning = haz.rawHighWarningCount != null ? haz.rawHighWarningCount : haz.highWarnings.length;
    var nephroCount = 0;
    var maxAware = 1;
    var names = [];

    for (var d = 0; d < drugIds.length; d++) {
      var meta = safety.getMeta(drugIds[d]);
      if (!meta) continue;
      names.push(meta.short);
      if (meta.nephro) nephroCount++;
      var aw = safety.getAware(meta.id) || "W";
      var tier = AWARE_TIER[aw] || 2;
      /* Carbapenem-sparing: WHO lists carbapenems as Watch, but stewardship ranks them just below Reserve. */
      if (meta.family === "carbapenem" && tier < 2.5) tier = 2.5;
      if (tier > maxAware) maxAware = tier;
    }

    for (var i = 0; i < normTargets.length; i++) {
      var t = normTargets[i];
      var tCtx = {};
      if (ctx) {
        for (var k in ctx) if (ctx.hasOwnProperty(k)) tCtx[k] = ctx[k];
      }
      tCtx.mustKill = t.must;
      var u = union(drugIds, t.id, tCtx);
      resList.push({ target: t, union: u });
      if (u.status === "expected") {
        allExpected++;
        if (t.must) mustExpected++; else niceExpected++;
      } else if (u.status === "variable") {
        allVariable++;
      } else if (t.must) {
        mustFailed++;
      }
      var lp = u.localPct;
      if (lp == null && t.must && u.status === "expected") lp = proxyLocalPct(drugIds, t.id, tCtx);
      if (t.must && lp != null && !u.localWarning) {
        if (minLocalPct == null || lp < minLocalPct) {
          minLocalPct = lp;
          minLocalTarget = getTargetInfo(t.id).short || getTargetInfo(t.id).label || t.id;
        }
      }
    }

    var firepower = normTargets.length ? (2 * allExpected + allVariable) / (2 * normTargets.length) : 0;
    var mustTargetsCount = 0;
    for (var m = 0; m < normTargets.length; m++) if (normTargets[m].must) mustTargetsCount++;
    var allMustExpected = (mustTargetsCount > 0 && mustExpected === mustTargetsCount) || (mustTargetsCount === 0 && allExpected === normTargets.length);

    var primaryTitle = drugIds.length ? titleFor(drugIds[0]) : { rank: "Squire", word: "Squire", img: "media/bugcompass/warriors/squire-m.webp" };
    var title = primaryTitle.word;
    var titles = drugIds.map(function (id) { return titleFor(id); });

    var squadType = null;
    if (drugIds.length > 1) {
      if (haz.synergies.length) squadType = "Synergistic";
      else {
        /* Check whether union strictly improves over each single drug */
        var singleMaxExp = 0, singleMaxVar = 0;
        for (var s = 0; s < drugIds.length; s++) {
          var se = 0, sv = 0;
          for (var r = 0; r < resList.length; r++) {
            var pd = resList[r].union.perDrug[s];
            if (pd && pd.status === "expected") se++;
            else if (pd && pd.status === "variable") sv++;
          }
          if (se > singleMaxExp || (se === singleMaxExp && sv > singleMaxVar)) {
            singleMaxExp = se;
            singleMaxVar = sv;
          }
        }
        squadType = (allExpected > singleMaxExp || (allExpected === singleMaxExp && allVariable > singleMaxVar)) ? "Complementary" : "Overlapping";
      }
    }

    return {
      drugIds: drugIds.slice(),
      name: names.join(" + "),
      title: title,
      titles: titles,
      firepower: firepower,
      mustExpected: mustExpected,
      mustFailed: mustFailed,
      minLocalPct: minLocalPct,
      minLocalTarget: minLocalTarget,
      safetyPenalty: anyHighWarning + nephroCount,
      highWarnings: haz.highWarnings,
      nephroCount: nephroCount,
      maxAware: maxAware,
      drugCount: drugIds.length,
      everyday: drugIds.every(function (d) { return !!(S().EVERYDAY || {})[d]; }),
      niceExpected: niceExpected,
      allExpected: allExpected,
      allVariable: allVariable,
      allMustExpected: allMustExpected,
      synergies: haz.synergies,
      squadType: squadType,
      results: resList,
      wise: false,
      royalGuard: false,
      rankingExplanation: []
    };
  }

  /* >=80% is one band (reliable: safety and stewardship decide). Below 80% the weakest local
     number decides in 10-point steps, so 37% beats 17% when every option is poor (India Klebsiella).
     shortcut: hard 10-point edges (39 vs 40 differ), upgrade to a tolerance if owners report flips. */
  function localBand(p) { return p == null ? 0 : p >= 80 ? 10 : Math.floor(p / 10) + 1; }
  function compareCandidates(a, b) {
    /* Owner 2026-12-13: everyday antibiotics first; specialist and last-resort below. */
    if (!!a.everyday !== !!b.everyday) return a.everyday ? -1 : 1;
    /* Plan §4.4 fixed 8-step tuple: */
    /* 1. Must-kill expected (max) */
    if (b.mustExpected !== a.mustExpected) return b.mustExpected - a.mustExpected;
    /* 2. Must-kill failed: not_expected / contraindicated_at_site / unknown (min) */
    if (a.mustFailed !== b.mustFailed) return a.mustFailed - b.mustFailed;
    /* 2b. WHO Reserve = last resort: an option without a Reserve drug ranks first when it is
       just as complete on steps 1-2 (local data must not push colistin & co. to the top). */
    var ra = a.maxAware >= 3 ? 1 : 0, rb = b.maxAware >= 3 ? 1 : 0;
    if (ra !== rb) return ra - rb;
    /* 3. Lowest local % across must-kill targets with data (max) */
    /* Compared by band (>=80 / 50-79 / <50 / no data) so two reliable options fall through to
       safety and stewardship instead of the higher raw % always winning (plan §4.4, T3). */
    var la = localBand(a.minLocalPct), lb = localBand(b.minLocalPct);
    if (lb !== la) return lb - la;
    /* 4. high_warning hazards + avoidable nephrotoxic drugs (min) */
    if (a.safetyPenalty !== b.safetyPenalty) return a.safetyPenalty - b.safetyPenalty;
    /* 5. Highest AWaRe tier in regimen (A=1, W=2, R=3) (min) */
    if (a.maxAware !== b.maxAware) return a.maxAware - b.maxAware;
    /* 6. Number of drugs (min) */
    if (a.drugCount !== b.drugCount) return a.drugCount - b.drugCount;
    /* 7. Nice-to-kill expected (max) */
    if (b.niceExpected !== a.niceExpected) return b.niceExpected - a.niceExpected;
    /* 8. Stable alphabetical tie-break */
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  }

  function explainAgainst(cand, leader, rankIndex) {
    if (rankIndex === 0) {
      if (cand.allMustExpected) {
        return ["Wise pick: covers all must-kill targets with the cleanest local resistance, safety and AWaRe profile"];
      }
      return ["Closest available regimen: covers " + cand.mustExpected + " must-kill target(s)"];
    }
    if (leader.mustExpected !== cand.mustExpected) {
      return ["Covers fewer must-kill targets than " + leader.name + " (" + cand.mustExpected + " vs " + leader.mustExpected + ")"];
    }
    if (cand.mustFailed !== leader.mustFailed) {
      return ["More uncovered or site-blocked targets than " + leader.name];
    }
    if ((cand.maxAware >= 3) !== (leader.maxAware >= 3)) {
      return ["Reserve antibiotic: keep for confirmed resistance; " + leader.name + " covers the same bugs without one"];
    }
    var la = cand.minLocalPct == null ? -1 : cand.minLocalPct;
    var ll = leader.minLocalPct == null ? -1 : leader.minLocalPct;
    if (localBand(cand.minLocalPct) !== localBand(leader.minLocalPct)) {
      if (la < 0) return ["Ranked below " + leader.name + ": no local susceptibility data on must-kill target"];
      return ["Lower local susceptibility than " + leader.name + " (" + Math.round(la) + "% vs " + Math.round(ll) + "%)"];
    }
    if (cand.safetyPenalty !== leader.safetyPenalty) {
      return ["Ranked below " + leader.name + ": carries nephrotoxicity or pair-hazard penalty"];
    }
    if (cand.maxAware !== leader.maxAware) {
      var label = cand.maxAware === 3 ? "Reserve" : cand.maxAware === 2.5 ? "Watch (carbapenem)" : cand.maxAware === 2 ? "Watch" : "Access";
      return ["Ranked below " + leader.name + ": higher WHO AWaRe tier (" + label + ")"];
    }
    if (cand.drugCount !== leader.drugCount) {
      return ["Ranked below " + leader.name + ": requires " + cand.drugCount + " drugs instead of " + leader.drugCount];
    }
    return ["Tied on must-kill coverage and stewardship criteria with " + leader.name];
  }

  function singleDominatesPair(singleCand, pairCand) {
    for (var i = 0; i < singleCand.results.length; i++) {
      var sSt = STATUS_SCORE[singleCand.results[i].union.status] || 0;
      var pSt = STATUS_SCORE[pairCand.results[i].union.status] || 0;
      if (pSt > sSt) return false;
    }
    return true;
  }

  function rank(targets, ctx) {
    curSite = (ctx && ctx.site) || "general";
    ctx = ctx || {};
    var normTargets = normalizeTargets(targets);
    if (!normTargets.length) {
      return { candidates: [], singles: [], pairs: [], triples: [], pickedTargets: [], mustTargets: [], hasUnrefined: false };
    }
    var targetIdList = normTargets.map(function (t) { return t.id; });
    var safety = S();
    var allDrugs = Object.keys(safety.BY_ID);
    var activeSingleIds = [];
    var singleById = {};
    var i, j;

    /* 1. Find all single drugs with >= 1 expected/variable on picked targets */
    for (i = 0; i < allDrugs.length; i++) {
      var dId = allDrugs[i];
      var cand = evaluateCandidate([dId], normTargets, ctx);
      if (cand.allExpected > 0 || cand.allVariable > 0) {
        activeSingleIds.push(dId);
        singleById[dId] = cand;
      }
    }

    var candidates = [];
    for (i = 0; i < activeSingleIds.length; i++) {
      candidates.push(singleById[activeSingleIds[i]]);
    }

    /* 2. Generate 2-drug squads and prune (§4.4) */
    for (i = 0; i < activeSingleIds.length; i++) {
      for (j = i + 1; j < activeSingleIds.length; j++) {
        var pairIds = [activeSingleIds[i], activeSingleIds[j]];
        var haz = hazards(pairIds, targetIdList);
        if (haz.hardExcludes.length) continue;
        var pairCand = evaluateCandidate(pairIds, normTargets, ctx);
        if (!haz.synergies.length) {
          if (singleDominatesPair(singleById[activeSingleIds[i]], pairCand) ||
              singleDominatesPair(singleById[activeSingleIds[j]], pairCand)) {
            continue;
          }
        }
        candidates.push(pairCand);
      }
    }

    /* 2b. Synergy squads even when a partner fails alone (caz-avi + aztreonam for NDM/MBL) */
    var seenPair = {};
    for (i = 0; i < candidates.length; i++) seenPair[candidates[i].drugIds.slice().sort().join("+")] = true;
    var syn = safety.SYNERGY_RECORDS || [];
    for (i = 0; i < syn.length; i++) {
      var rec = syn[i], hit = false;
      for (j = 0; j < rec.targets.length; j++) if (targetIdList.indexOf(rec.targets[j]) >= 0) hit = true;
      if (!hit || !safety.BY_ID[rec.drugs[0]] || !safety.BY_ID[rec.drugs[1]]) continue;
      var synKey = rec.drugs.slice().sort().join("+");
      if (seenPair[synKey] || hazards(rec.drugs, targetIdList).hardExcludes.length) continue;
      seenPair[synKey] = true;
      candidates.push(evaluateCandidate(rec.drugs.slice(), normTargets, ctx));
    }

    /* 3. Optional 3-drug squads when requested */
    if (ctx.includeTriples) {
      var topSingles = candidates.filter(function (c) { return c.drugCount === 1; }).sort(compareCandidates).slice(0, 12);
      for (i = 0; i < topSingles.length; i++) {
        for (j = i + 1; j < topSingles.length; j++) {
          for (var k = j + 1; k < topSingles.length; k++) {
            var triIds = [topSingles[i].drugIds[0], topSingles[j].drugIds[0], topSingles[k].drugIds[0]];
            var thaz = hazards(triIds, targetIdList);
            if (thaz.hardExcludes.length) continue;
            var triCand = evaluateCandidate(triIds, normTargets, ctx);
            /* Must improve over its 2-drug subsets unless synergistic */
            if (triCand.mustExpected > Math.max(topSingles[i].mustExpected, topSingles[j].mustExpected, topSingles[k].mustExpected)) {
              candidates.push(triCand);
            }
          }
        }
      }
    }

    candidates.sort(compareCandidates);

    var wiseTaken = false;
    var leader = candidates[0] || null;
    var mustTargets = normTargets.filter(function (t) { return t.must; });
    for (i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (!wiseTaken && c.allMustExpected && c.maxAware < 3) {
        c.wise = true;
        wiseTaken = true;
      }
      if (!c.wise && c.maxAware >= 2.5) {
        c.royalGuard = true;
      }
      c.rankingExplanation = explainAgainst(c, leader, i);
      if (i > 0 && c.wise === false && c.royalGuard) {
        c.rankingExplanation.push("Royal Guard: Watch/Reserve powerhouse; hold for when the wise pick fails");
      }
    }

    var singles = [], pairs = [], triples = [];
    for (i = 0; i < candidates.length; i++) {
      if (candidates[i].drugCount === 1) singles.push(candidates[i]);
      else if (candidates[i].drugCount === 2) pairs.push(candidates[i]);
      else triples.push(candidates[i]);
    }

    var hasUnrefined = false;
    for (i = 0; i < normTargets.length; i++) {
      if (safety.PARENT_CHILDREN[normTargets[i].id]) hasUnrefined = true;
    }

    return {
      candidates: candidates,
      singles: singles,
      pairs: pairs,
      triples: triples,
      pickedTargets: normTargets,
      mustTargets: mustTargets,
      hasUnrefined: hasUnrefined,
      scope: ctx.scope || "india",
      scopeLabel: scopeDisplayLabel(ctx.scope || "india"),
      site: ctx.site || "general",
      useLocal: !!ctx.useLocal
    };
  }

  function finishThem(cartIds, targets, ctx) {
    curSite = (ctx && ctx.site) || "general";
    var ids = uniqueDrugIds(cartIds);
    var normTargets = normalizeTargets(targets);
    var targetIdList = normTargets.map(function (t) { return t.id; });
    var noFtCtx = {};
    if (ctx) {
      for (var k in ctx) if (ctx.hasOwnProperty(k)) noFtCtx[k] = ctx[k];
    }
    noFtCtx.skipFinishThem = true;
    var base = battle(ids, normTargets, noFtCtx);
    var survivors = base.lanes.survivors;
    if (!survivors.length) {
      return { mode: "none", totalSurvivors: 0, suggestions: [] };
    }

    var safety = S();
    var allDrugs = Object.keys(safety.BY_ID);
    var survivorIds = survivors.map(function (s) { return s.targetId; });
    var suggestions = [];
    var i, dId, nextIds, haz, cand;

    if (ids.length < 3) {
      for (i = 0; i < allDrugs.length; i++) {
        dId = allDrugs[i];
        if (ids.indexOf(dId) !== -1) continue;
        nextIds = ids.concat([dId]);
        haz = hazards(nextIds, targetIdList);
        if (haz.hardExcludes.length) continue;
        var killedIds = [];
        for (var si = 0; si < survivorIds.length; si++) {
          var u = union(nextIds, survivorIds[si], noFtCtx);
          if (u.status === "expected") killedIds.push(survivorIds[si]);
        }
        if (!killedIds.length) continue;
        cand = evaluateCandidate(nextIds, normTargets, noFtCtx);
        suggestions.push({
          mode: "add",
          drugId: dId,
          addDrug: dId,
          addDrugs: [dId],
          killedCount: killedIds.length,
          totalSurvivors: survivors.length,
          killedIds: killedIds,
          aware: safety.getAware(dId),
          short: safety.getMeta(dId).short,
          cand: cand,
          label: "Add " + safety.getMeta(dId).short + " (" + safety.awareLabel(safety.getAware(dId)) + ") -> kills " + killedIds.length + " of " + survivors.length + " survivors"
        });
      }
      if (suggestions.length) {
        suggestions.sort(function (a, b) {
          if (b.killedCount !== a.killedCount) return b.killedCount - a.killedCount;
          return compareCandidates(a.cand, b.cand);
        });
        return { mode: "add", totalSurvivors: survivors.length, suggestions: suggestions.slice(0, 3) };
      }
      /* No add-on works (e.g. Pip-Taz + clindamycin vs CRE: every CRE-covering
         add-on is a second beta-lactam, which hazards() hard-excludes).
         Fall through to swaps so the answer is "swap Pip-Taz out", not silence. */
    }

    /* 3+ drugs in cart, or no add-on covers the survivors -> suggest swaps */
    for (var idx = 0; idx < ids.length; idx++) {
      var remId = ids[idx];
      for (i = 0; i < allDrugs.length; i++) {
        dId = allDrugs[i];
        if (ids.indexOf(dId) !== -1) continue;
        nextIds = ids.slice();
        nextIds[idx] = dId;
        haz = hazards(nextIds, targetIdList);
        if (haz.hardExcludes.length) continue;
        var swKilled = [];
        for (var s2 = 0; s2 < survivorIds.length; s2++) {
          var u2 = union(nextIds, survivorIds[s2], noFtCtx);
          if (u2.status === "expected") swKilled.push(survivorIds[s2]);
        }
        cand = evaluateCandidate(nextIds, normTargets, noFtCtx);
        if (cand.allExpected <= base.counts.defeated) continue;
        suggestions.push({
          mode: "swap",
          removeDrug: remId,
          addDrug: dId,
          addDrugs: [dId],
          drugId: dId,
          killedCount: swKilled.length,
          totalSurvivors: survivors.length,
          killedIds: swKilled,
          aware: safety.getAware(dId),
          short: safety.getMeta(dId).short,
          cand: cand,
          label: "Swap " + safety.getMeta(remId).short + " for " + safety.getMeta(dId).short + " -> kills " + swKilled.length + " of " + survivors.length + " survivors"
        });
      }
    }
    /* Synergy-pair swaps: some escaped bugs are only covered by a pair
       (CRE/NDM: ceftazidime-avibactam + aztreonam, two separate products in
       India). Swap one cart drug out for the pair instead of missing it. */
    var synRecs = safety.SYNERGY_RECORDS || [];
    for (var sIdx = 0; sIdx < synRecs.length; sIdx++) {
      var pair = synRecs[sIdx].drugs || [];
      if (pair.length !== 2) continue;
      for (var rIdx = 0; rIdx < ids.length; rIdx++) {
        var pairRem = ids[rIdx];
        var pairNext = ids.filter(function (x) { return x !== pairRem; });
        var pairAdd = [];
        for (var pIdx = 0; pIdx < pair.length; pIdx++) {
          if (pairNext.indexOf(pair[pIdx]) === -1) { pairNext.push(pair[pIdx]); pairAdd.push(pair[pIdx]); }
        }
        if (!pairAdd.length || pairNext.length > 4) continue;
        haz = hazards(pairNext, targetIdList);
        if (haz.hardExcludes.length) continue;
        var pairKilled = [];
        for (var pk = 0; pk < survivorIds.length; pk++) {
          if (union(pairNext, survivorIds[pk], noFtCtx).status === "expected") pairKilled.push(survivorIds[pk]);
        }
        if (!pairKilled.length) continue;
        cand = evaluateCandidate(pairNext, normTargets, noFtCtx);
        if (cand.allExpected <= base.counts.defeated) continue;
        var pairShorts = pairAdd.map(function (x) { return safety.getMeta(x).short; });
        suggestions.push({
          mode: "swap",
          removeDrug: pairRem,
          addDrug: pairAdd[0],
          addDrugs: pairAdd.slice(),
          drugId: pairAdd[0],
          killedCount: pairKilled.length,
          totalSurvivors: survivors.length,
          killedIds: pairKilled,
          aware: safety.getAware(pairAdd[0]),
          short: pairShorts.join(" + "),
          cand: cand,
          label: "Swap " + safety.getMeta(pairRem).short + " for " + pairShorts.join(" + ") + " -> kills " + pairKilled.length + " of " + survivors.length + " survivors"
        });
      }
    }
    suggestions.sort(function (a, b) {
      if (b.cand.allExpected !== a.cand.allExpected) return b.cand.allExpected - a.cand.allExpected;
      if (b.killedCount !== a.killedCount) return b.killedCount - a.killedCount;
      return compareCandidates(a.cand, b.cand);
    });
    return { mode: "swap", totalSurvivors: survivors.length, suggestions: suggestions.slice(0, 3) };
  }

  var API = {
    resolve: resolve,
    union: union,
    hazards: hazards,
    battle: battle,
    rank: rank,
    finishThem: finishThem,
    titleFor: titleFor,
    clearMemo: clearMemo,
    getTargetInfo: getTargetInfo,
    allTargetIds: allTargetIds,
    STATUS_SCORE: STATUS_SCORE,
    MOOD_BY_STATUS: MOOD_BY_STATUS
  };

  root.BC_ENGINE = API;
})(typeof window !== "undefined" ? window : globalThis);
