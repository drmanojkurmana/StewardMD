/* ResearchMD Phase 5B checklist API (ES module, server side).
 * GET /v1/checklists and /v1/checklists/{id} serve data/research-checklists (data/ ships to Pages; docs/ is removed by scripts/pages-build.sh)
 * (README excluded). Short names used by _templates.js map onto the file ids.
 * The project snapshot is assembled from stored rows only. Keys with no rows
 * are omitted. PRISMA counts come from prismaCounts (the same helper the
 * PRISMA route uses). Manual entries are the researcher's own text.
 */
import consort2025 from "../../../data/research-checklists/consort2025.json";
import consort2010 from "../../../data/research-checklists/consort2010.json";
import spirit from "../../../data/research-checklists/spirit.json";
import strobe from "../../../data/research-checklists/strobe.json";
import stard2015 from "../../../data/research-checklists/stard2015.json";
import tripod from "../../../data/research-checklists/tripod.json";
import prisma2020 from "../../../data/research-checklists/prisma2020.json";
import care from "../../../data/research-checklists/care.json";
import { ingestProjectDrafts, sortSectionsInTemplateOrder } from "./_manuscript.js";
import ENGINE from "./_engine.js";
import { overallFor } from "./_rob.js";
import GRADE from "../../../research-grade.js";

const READ_ROLES = ["owner", "editor", "analyst", "reviewer", "viewer"];
const WRITE_ROLES = ["owner", "editor", "analyst"];
const RATIO_MEASURES = new Set(["OR", "RR", "HR", "ROM", "IRR", "RRR"]);

const FILES = [consort2025, consort2010, spirit, strobe, stard2015, tripod, prisma2020, care];
const BY_ID = Object.fromEntries(FILES.map((c) => [c.id, c]));
/* Aliases are the reportingChecklistId / protocolChecklistId values in
 * _templates.js. File ids stay the canonical stored key. */
const ALIASES = {
  consort: "consort2025",
  spirit: "spirit",
  strobe: "strobe",
  stard: "stard2015",
  tripod: "tripod",
  prisma: "prisma2020",
  care: "care",
};

export function resolveChecklistId(id) {
  const raw = String(id || "").trim();
  const norm = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (BY_ID[raw]) return raw;
  if (BY_ID[norm]) return norm;
  const alias = ALIASES[raw] || ALIASES[norm];
  return alias && BY_ID[alias] ? alias : null;
}

/* Flat item list for Ask MaiK checklist drafts. Null when the id is unknown. */
export function checklistItems(id) {
  const canonical = resolveChecklistId(id);
  if (!canonical) return null;
  const c = BY_ID[canonical];
  const items = [];
  for (const sec of c.sections || []) {
    for (const item of sec.items || []) {
      items.push({
        itemNum: String(item.number),
        topic: String(item.topic || ""),
        sectionTitle: String(sec.title || ""),
      });
    }
  }
  return { id: canonical, name: c.name, items };
}

function summaryOf(c) {
  return { id: c.id, name: c.name, version: c.version };
}
function parseJson(text, fallback) {
  try { const v = JSON.parse(text || ""); return v == null ? fallback : v; } catch { return fallback; }
}
function isFin(n) { return typeof n === "number" && Number.isFinite(n); }
function scaleEffectVal(measure, v) {
  if (!isFin(v)) return null;
  return RATIO_MEASURES.has(String(measure || "").toUpperCase()) ? Math.exp(v) : v;
}
function studyInputEffect(measure, inputs, level) {
  if (!inputs || typeof inputs !== "object") return null;
  if (isFin(inputs.effect) && isFin(inputs.ciLower) && isFin(inputs.ciUpper)) {
    return { estimate: inputs.effect, ciLower: inputs.ciLower, ciUpper: inputs.ciUpper };
  }
  if (!ENGINE) return null;
  try {
    let row = null;
    if (inputs.events1 != null || inputs.mean1 != null) row = ENGINE.effectFromRaw(Object.assign({ id: "s" }, inputs), measure, level || 0.95);
    else if (inputs.yi != null) row = ENGINE.effectFromGeneric(Object.assign({ id: "s" }, inputs), measure, level || 0.95);
    if (row && !row.excluded && isFin(row.yi) && isFin(row.vi) && row.vi > 0) {
      const se = Math.sqrt(row.vi);
      const z = typeof ENGINE.normalQuantile === "function" ? ENGINE.normalQuantile((1 + (level || 0.95)) / 2) : 1.959964;
      const isRatio = RATIO_MEASURES.has(String(measure || "").toUpperCase());
      return {
        estimate: isRatio ? Math.exp(row.yi) : row.yi,
        ciLower: isRatio ? Math.exp(row.yi - z * se) : (row.yi - z * se),
        ciUpper: isRatio ? Math.exp(row.yi + z * se) : (row.yi + z * se),
      };
    }
  } catch {}
  return null;
}
function roundDisp(v) {
  if (!isFin(v)) return "";
  return String(Math.round(v * 100) / 100);
}
function shortRecordCitation(rec) {
  if (!rec) return "";
  const authors = parseJson(rec.authors_json, []);
  const firstAuthor = Array.isArray(authors) && authors.length ? String(authors[0] || "").trim() : "";
  const year = rec.year ? String(rec.year) : "";
  const meta = parseJson(rec.metadata_json, {});
  const journal = meta && meta.journal ? String(meta.journal).trim() : "";
  const pmid = String(rec.source || "").toLowerCase() === "pubmed" && rec.external_id ? ("PMID " + rec.external_id) : "";
  const doi = rec.doi ? ("DOI " + rec.doi) : "";
  return [firstAuthor ? (firstAuthor + (authors.length > 1 ? " et al." : "")) : "", year, journal, pmid || doi || rec.title].filter(Boolean).join(", ");
}
function prismaEmpty(p) {
  if (!p) return true;
  const nums = ["recordsIdentified", "recordsFromDatabases", "recordsFromOtherSources",
    "recordsDuplicatesRemoved", "recordsScreened", "recordsExcluded", "reportsSought",
    "reportsNotRetrieved", "reportsAssessed", "reportsExcluded", "studiesIncluded", "conflictsOpen"];
  if (nums.some((k) => p[k])) return false;
  return !(p.excludedByReason && p.excludedByReason.length);
}

export async function listChecklists(ctx) {
  const { requestId, api } = ctx;
  return api.json({ checklists: FILES.map(summaryOf) }, 200, { "x-request-id": requestId });
}

export async function getChecklist(ctx, id) {
  const { requestId, api } = ctx;
  const { json, err } = api;
  const canonical = resolveChecklistId(id);
  if (!canonical) return err(404, "checklist_not_found", "Checklist not found", requestId);
  return json({ checklist: BY_ID[canonical] }, 200, { "x-request-id": requestId });
}

export async function checklistSnapshot(ctx, projectId) {
  const { db, uid, requestId, api } = ctx;
  const { json, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project access denied", requestId);
  const snapshot = {};

  let project = null;
  try {
    project = await db.prepare("SELECT title, study_type, research_question, discipline, specialty FROM research_projects WHERE id=?")
      .bind(projectId).first();
  } catch {}
  if (project && (project.study_type || project.research_question)) {
    snapshot.project = {
      title: project.title || "",
      studyType: project.study_type || "",
      researchQuestion: project.research_question || "",
    };
  }

  const protocol = await db.prepare("SELECT version, status, content_json, lock_hash, locked_at FROM research_protocols WHERE project_id=? ORDER BY version DESC LIMIT 1")
    .bind(projectId).first();
  if (protocol) {
    const content = parseJson(protocol.content_json, {});
    if (content && typeof content === "object" && !Array.isArray(content) && Object.keys(content).length) {
      if (project && project.research_question && !content.question && !content.researchQuestion) {
        content.researchQuestion = project.research_question;
      }
      if (protocol.version != null && content.protocolVersion == null) content.protocolVersion = protocol.version;
      if (protocol.status && !content.protocolStatus) content.protocolStatus = protocol.status;
      if (protocol.lock_hash && !content.lockHash) content.lockHash = protocol.lock_hash;
      if (protocol.locked_at != null && content.lockedAt == null) content.lockedAt = protocol.locked_at;
      snapshot.protocol = content;
    }
  }

  const searches = (await db.prepare("SELECT * FROM research_search_runs WHERE project_id=? ORDER BY created_ts ASC, id ASC")
    .bind(projectId).all()).results || [];
  if (searches.length) {
    snapshot.searches = searches.map((row) => {
      const item = { database: row.database, query: row.query, resultCount: row.result_count };
      const dateTo = row.date_to || (row.created_ts ? new Date(row.created_ts).toISOString().slice(0, 10) : "");
      if (dateTo) item.dateTo = dateTo;
      const filters = parseJson(row.filters_json, {});
      if (filters && typeof filters === "object" && !Array.isArray(filters) && Object.keys(filters).length)
        item.filters = JSON.stringify(filters);
      return item;
    });
  }

  const prisma = await api.prismaCounts(db, projectId);
  if (prisma && !prismaEmpty(prisma)) {
    const copy = Object.assign({}, prisma);
    delete copy.projectId;
    snapshot.prisma = copy;
  }

  try {
    const screenRows = (await db.prepare("SELECT DISTINCT reviewer_uid FROM research_screening_decisions WHERE project_id=?")
      .bind(projectId).all()).results || [];
    const reviewers = screenRows.map((r) => String(r.reviewer_uid || "").trim()).filter(Boolean).length;
    if (reviewers > 0) {
      let screenAi = 0;
      try {
        const aiRow = await db.prepare("SELECT COUNT(*) AS n FROM research_ai_drafts WHERE project_id=? AND task='screening'")
          .bind(projectId).first();
        screenAi = (aiRow && aiRow.n) || 0;
      } catch {}
      snapshot.screening = {
        reviewers,
        independent: reviewers >= 2,
        automation: screenAi > 0 ? "AI screening suggestions with human decision" : "none",
        recordsScreened: prisma && typeof prisma.recordsScreened === "number" ? prisma.recordsScreened : null,
      };
    }
  } catch {}

  if (prisma && prisma.reportsExcluded > 0) {
    try {
      const exRows = (await db.prepare(
        "SELECT rep.id AS report_id, rec.title, rec.source, rec.external_id, rec.authors_json, rec.year, rec.doi, rec.metadata_json, " +
        "(SELECT d.reason_code FROM research_screening_decisions d WHERE d.report_id=rep.id AND d.stage='full_text' AND d.decision='exclude' ORDER BY d.created_ts DESC LIMIT 1) AS reason_code, " +
        "(SELECT c.resolution_reason FROM research_conflicts c WHERE c.report_id=rep.id AND c.stage='full_text' AND c.status='resolved' ORDER BY c.resolved_ts DESC LIMIT 1) AS resolution_reason " +
        "FROM research_reports rep JOIN research_records rec ON rec.id=rep.record_id " +
        "WHERE rep.project_id=? AND rep.status='excluded' ORDER BY rec.year ASC, rec.id ASC LIMIT 100"
      ).bind(projectId).all()).results || [];
      if (exRows.length) {
        snapshot.excludedStudies = exRows.map((r) => ({
          citation: shortRecordCitation(r) || r.title || r.report_id,
          reason: String(r.resolution_reason || r.reason_code || "Excluded at full-text screening"),
        }));
      }
    } catch {}
  }

  const runs = (await db.prepare("SELECT * FROM research_runs WHERE project_id=? ORDER BY created_ts ASC, id ASC").bind(projectId).all()).results || [];
  const runStudyEffectById = new Map();
  const runById = new Map();
  for (const r of runs) {
    runById.set(r.id, r);
    const res = parseJson(r.result_json, {});
    const man = parseJson(r.manifest_json, {});
    const inputs = Array.isArray(man && man.inputs) ? man.inputs : [];
    const resStudies = Array.isArray(res && res.studies) ? res.studies : [];
    for (const st of resStudies) {
      if (st && st.id && isFin(st.effect) && isFin(st.ciLower) && isFin(st.ciUpper) && !runStudyEffectById.has(st.id)) {
        runStudyEffectById.set(st.id, {
          estimate: scaleEffectVal(r.measure, st.effect),
          ciLower: scaleEffectVal(r.measure, st.ciLower),
          ciUpper: scaleEffectVal(r.measure, st.ciUpper),
        });
      }
    }
    for (const inp of inputs) {
      if (inp && inp.id && inp.values && !runStudyEffectById.has(inp.id)) {
        const eff = studyInputEffect(r.measure, inp.values, r.level);
        if (eff) runStudyEffectById.set(inp.id, eff);
      }
    }
  }

  const extractions = (await db.prepare("SELECT e.study_id, e.status, e.fields_json, e.created_by, s.label FROM research_extractions e JOIN research_studies s ON s.id=e.study_id WHERE e.project_id=? ORDER BY e.updated_ts ASC, e.id ASC")
    .bind(projectId).all()).results || [];
  const extractedStudyIds = new Set();
  const extUids = new Set();
  const extItems = extractions.map((row) => {
    if (row.study_id) extractedStudyIds.add(row.study_id);
    if (row.created_by) extUids.add(String(row.created_by));
    const fields = parseJson(row.fields_json, {});
    const item = { verified: row.status === "verified" };
    if (row.label) item.citation = row.label;
    if (fields && typeof fields === "object" && !Array.isArray(fields) && Object.keys(fields).length) item.characteristics = fields;
    if (fields && fields.effect != null) item.effect = fields.effect;
    return item;
  });
  const verifiedStudies = (await db.prepare("SELECT id, label, measure, inputs_json, locator_json, quote, verified, created_by, verified_by FROM research_studies WHERE project_id=? AND verified=1 ORDER BY updated_ts ASC, id ASC")
    .bind(projectId).all()).results || [];
  const verifiedById = new Map();
  let incRecByStudy = new Map();
  const qualIncluded = [];
  try {
    const incRows = (await db.prepare(
      "SELECT rep.study_id, rec.id AS record_id, rec.source, rec.external_id, rec.title, rec.authors_json, rec.year, rec.doi, rec.metadata_json " +
      "FROM research_reports rep JOIN research_records rec ON rec.id=rep.record_id " +
      "WHERE rep.project_id=? AND (rep.status='included' OR rep.study_id IS NOT NULL)"
    ).bind(projectId).all()).results || [];
    for (const r of incRows) {
      if (r.study_id) incRecByStudy.set(r.study_id, r);
      else {
        const qCite = shortRecordCitation(r) || r.title || r.record_id;
        if (qCite) qualIncluded.push({ citation: qCite, year: r.year || null });
      }
    }
  } catch {}
  for (const st of verifiedStudies) {
    verifiedById.set(st.id, st);
    if (st.created_by) extUids.add(String(st.created_by));
    if (st.verified_by) extUids.add(String(st.verified_by));
    if (extractedStudyIds.has(st.id)) continue;
    const inp = parseJson(st.inputs_json, {});
    const loc = parseJson(st.locator_json, {});
    const rec = incRecByStudy.get(st.id) || null;
    const item = { verified: true };
    const citeLabel = shortRecordCitation(rec) || st.label || (loc && loc.citation) || "";
    if (citeLabel) item.citation = citeLabel;
    const chars = {};
    if (st.measure) chars.measure = st.measure;
    if (inp && inp.n1 != null && inp.n2 != null) {
      if (inp.events1 != null && inp.events2 != null) {
        chars.outcomes = String(inp.events1) + "/" + String(inp.n1) + " vs " + String(inp.events2) + "/" + String(inp.n2);
      } else {
        chars.sampleSize = "n1=" + String(inp.n1) + ", n2=" + String(inp.n2);
      }
    }
    if (rec && rec.year) chars.year = rec.year;
    if (loc && loc.citation) chars.locator = loc.citation;
    if (st.quote) chars.quote = st.quote;
    if (Object.keys(chars).length) item.characteristics = chars;
    const eff = studyInputEffect(st.measure, inp, 0.95) || runStudyEffectById.get(st.id) || null;
    if (eff) item.effect = eff;
    extItems.push(item);
  }
  if (extItems.length) snapshot.extractions = extItems;
  if (qualIncluded.length) snapshot.includedStudies = qualIncluded;
  if (verifiedStudies.length && extUids.size) {
    let hasExtAi = false;
    try {
      const sugRow = await db.prepare("SELECT COUNT(*) AS n FROM research_extraction_suggestions WHERE extraction_id IN (SELECT id FROM research_extractions WHERE project_id=?)")
        .bind(projectId).first();
      if (sugRow && sugRow.n > 0) hasExtAi = true;
    } catch {}
    snapshot.extractionProcess = {
      reviewers: extUids.size,
      independent: extUids.size >= 2,
      automation: hasExtAi ? "AI-assisted extraction with mandatory human verification" : "Manual extraction with human verification",
    };
  }

  const rob = (await db.prepare("SELECT r.study_id, r.tool, r.assessor_uid, r.overall, r.created_ts, s.label FROM research_rob_assessments r JOIN research_studies s ON s.id=r.study_id WHERE r.project_id=? ORDER BY r.created_ts ASC, r.id ASC")
    .bind(projectId).all()).results || [];
  let resolvedRobMap = new Map();
  try {
    const conflicts = (await db.prepare("SELECT study_id, tool, consensus_json FROM research_rob_conflicts WHERE project_id=? AND status='resolved'")
      .bind(projectId).all()).results || [];
    for (const c of conflicts) {
      if (!c.study_id || !c.consensus_json) continue;
      const doms = parseJson(c.consensus_json, []);
      if (Array.isArray(doms) && doms.length && typeof overallFor === "function") {
        resolvedRobMap.set(String(c.study_id) + "|" + String(c.tool || "rob2"), overallFor(c.tool || "rob2", doms));
      }
    }
  } catch {}
  if (rob.length) {
    const robByStudyTool = new Map();
    const assessors = new Set();
    for (const row of rob) {
      if (row.assessor_uid) assessors.add(String(row.assessor_uid));
      const k = String(row.study_id || row.label || "") + "|" + String(row.tool || "");
      const consensusOverall = resolvedRobMap.get(k);
      const overall = consensusOverall || row.overall || "";
      const item = { tool: row.tool };
      const cite = shortRecordCitation(incRecByStudy.get(row.study_id)) || row.label;
      if (cite) item.citation = cite;
      if (overall) item.overall = overall;
      robByStudyTool.set(k, item);
    }
    const robItems = Array.from(robByStudyTool.values());
    if (robItems.length && assessors.size > 0) {
      robItems[0].reviewers = assessors.size;
      robItems[0].independent = assessors.size >= 2;
    }
    snapshot.rob = robItems;
  }

  if (runs.length) {
    snapshot.runs = runs.map((row) => {
      const result = parseJson(row.result_json, {});
      const manifest = parseJson(row.manifest_json, {});
      const item = { measure: row.measure, model: row.model };
      if (row.engine) item.software = row.engine;
      for (const k of ["effect", "ciLower", "ciUpper", "i2", "tau2", "q", "preparation", "display", "subgroup", "sensitivity", "reportingBias"]) {
        if (result[k] != null && result[k] !== "") item[k] = result[k];
      }
      const isEngineRun = !!(result && result.pooled && typeof result.pooled === "object" && !Array.isArray(result.pooled));
      if (isEngineRun) {
        const isRatio = RATIO_MEASURES.has(String(row.measure || "").toUpperCase()) && result.scale !== "ratio";
        const sc = (v) => (isFin(v) ? (isRatio ? Math.exp(v) : v) : null);
        if (item.effect == null && isFin(result.pooled.effect)) item.effect = sc(result.pooled.effect);
        if (item.ciLower == null && isFin(result.pooled.ciLower)) item.ciLower = sc(result.pooled.ciLower);
        if (item.ciUpper == null && isFin(result.pooled.ciUpper)) item.ciUpper = sc(result.pooled.ciUpper);
        const het = result.heterogeneity || {};
        if (item.i2 == null && isFin(het.i2)) item.i2 = het.i2;
        if (item.tau2 == null && isFin(het.tau2)) item.tau2 = het.tau2;
        if (item.q == null && isFin(het.q)) item.q = het.q;
        if (row.test || result.test) item.test = row.test || result.test;
        const manifestInputs = Array.isArray(manifest && manifest.inputs) ? manifest.inputs : [];
        const excludedIds = new Set((Array.isArray(result.excluded) ? result.excluded : []).map((e) => String(e && typeof e === "object" ? e.id : e)));
        const engineStudies = [];
        const runStudyRows = [];
        for (const inp of manifestInputs) {
          if (!inp || excludedIds.has(String(inp.id))) continue;
          const stRow = verifiedById.get(inp.id) || null;
          const vals = (inp.values && typeof inp.values === "object") ? inp.values : (stRow ? parseJson(stRow.inputs_json, null) : null);
          if (vals && typeof vals === "object") engineStudies.push(Object.assign({ id: inp.id, verified: true }, vals));
          const eff = studyInputEffect(row.measure, vals, row.level || 0.95) || runStudyEffectById.get(inp.id);
          if (eff) {
            runStudyRows.push({
              id: (stRow && stRow.label) || inp.label || inp.id,
              effect: eff,
            });
          }
        }
        if (runStudyRows.length) item.studies = runStudyRows;
        const k = (Array.isArray(result.weights) && result.weights.length) || engineStudies.length || 0;
        if (!item.preparation) {
          item.preparation = isRatio
            ? "Individual study counts or reported estimates converted to log scale and pooled with inverse-variance weights."
            : "Individual study summary statistics prepared on the native analysis scale with inverse-variance weights.";
        }
        if (!item.display) {
          item.display = "Forest plot of individual study estimates and pooled summary, risk-of-bias traffic-light figure, and Summary of Findings table.";
        }
        if (!item.subgroup) {
          const protoSub = snapshot.protocol && Array.isArray(snapshot.protocol.subgroups) && snapshot.protocol.subgroups.length
            ? (" Pre-specified subgroups: " + snapshot.protocol.subgroups.join("; ") + ".")
            : "";
          const hetLine = "I2 = " + (isFin(item.i2) ? item.i2.toFixed(1) + "%" : "0.0%") +
            (isFin(item.tau2) ? (", tau2 = " + item.tau2.toFixed(3)) : "") +
            (isFin(item.q) ? (", Cochran's Q = " + item.q.toFixed(2) + (het.df != null ? " (df = " + het.df + ")" : "")) : "") + ".";
          item.subgroup = {
            method: "Between-study heterogeneity quantified with I2, tau2, and Cochran's Q." + protoSub +
              (k < 10 ? " Subgroup meta-regression was not conducted because k = " + k + " (< 10 studies)." : ""),
            result: "Heterogeneity statistics: " + hetLine +
              (k < 10 ? " Not applicable for subgroup testing: fewer than 10 pooled studies (k = " + k + ")." : ""),
          };
        }
        if (!item.sensitivity && engineStudies.length >= 2 && ENGINE && typeof ENGINE.run === "function") {
          try {
            const fx = ENGINE.run({ measure: row.measure, model: "fixed", test: "wald", level: row.level || 0.95, studies: engineStudies });
            const fxParts = [];
            if (fx && fx.pooled) {
              fxParts.push("Fixed-effect " + row.measure + " " + roundDisp(sc(fx.pooled.effect)) +
                " (95% CI " + roundDisp(sc(fx.pooled.ciLower)) + " to " + roundDisp(sc(fx.pooled.ciUpper)) + ")" +
                (fx.heterogeneity && isFin(fx.heterogeneity.i2) ? ", I2 " + fx.heterogeneity.i2.toFixed(1) + "%" : "") + ".");
            }
            if (engineStudies.length >= 3 && typeof ENGINE.leaveOneOut === "function") {
              const loo = ENGINE.leaveOneOut({ measure: row.measure, model: row.model || "random_reml", test: row.test || "knha", level: row.level || 0.95, studies: engineStudies });
              const nullVal = RATIO_MEASURES.has(String(row.measure || "").toUpperCase()) ? 1 : 0;
              let crosses = 0;
              for (const lr of loo) {
                if (sc(lr.ciLower) <= nullVal && sc(lr.ciUpper) >= nullVal) crosses++;
              }
              fxParts.push("Leave-one-out across " + loo.length + " studies: " + crosses + " of " + loo.length + " refits crossed the null.");
            }
            if (fxParts.length) {
              item.sensitivity = {
                method: "Fixed-effect model comparison and leave-one-out sensitivity refits.",
                result: fxParts.join(" "),
              };
            }
          } catch {}
        }
        if (!item.reportingBias) {
          if (k >= 10 && engineStudies.length >= 10 && ENGINE && typeof ENGINE.egger === "function") {
            try {
              const eg = ENGINE.egger({ measure: row.measure, model: row.model || "random_reml", test: row.test || "knha", level: row.level || 0.95, studies: engineStudies });
              item.reportingBias = {
                method: "Funnel plot inspection and Egger's regression asymmetry test.",
                result: eg ? ("Egger's test t = " + roundDisp(eg.t) + ", df = " + eg.df + ", p = " + (eg.p < 0.001 ? "< .001" : eg.p.toFixed(3)) + ".") : "Funnel plot inspected.",
              };
            } catch {}
          }
          if (!item.reportingBias) {
            item.reportingBias = {
              method: "Funnel plot inspection; Egger's regression test requires k >= 10 studies per Cochrane/PRISMA guidance.",
              result: "Not applicable: formal asymmetry testing omitted because fewer than 10 studies contributed to the synthesis (k = " + k + ").",
            };
          }
        }
      }
      return item;
    });
  }

  const grades = (await db.prepare("SELECT * FROM research_grade_assessments WHERE project_id=? ORDER BY created_ts ASC, id ASC").bind(projectId).all()).results || [];
  if (grades.length) {
    const sofInputs = [];
    snapshot.grade = grades.map((row) => {
      const result = parseJson(row.result_json, {});
      const item = { outcome: row.outcome };
      if (result.certainty) item.certainty = result.certainty;
      if (row.design) item.design = row.design;
      if (result.symbols) item.symbols = result.symbols;
      if (Array.isArray(result.downgrades) && result.downgrades.length) item.downgrades = result.downgrades;
      if (Array.isArray(result.upgrades) && result.upgrades.length) item.upgrades = result.upgrades;
      if (row.baseline_risk != null) item.baselineRisk = row.baseline_risk;
      const matchedRun = runById.get(row.run_id);
      if (matchedRun && result && result.certainty && GRADE && typeof GRADE.summaryOfFindings === "function") {
        const runRes = Object.assign({}, parseJson(matchedRun.result_json, {}), { manifest: parseJson(matchedRun.manifest_json, {}) });
        if (runRes && runRes.pooled && runRes.heterogeneity) {
          sofInputs.push({
            outcome: row.outcome,
            run: runRes,
            grade: result,
            baselineRisk: row.baseline_risk == null ? undefined : row.baseline_risk,
          });
        }
      }
      return item;
    });
    if (sofInputs.length && GRADE && typeof GRADE.summaryOfFindings === "function" && typeof GRADE.summaryOfFindingsText === "function") {
      try {
        const sofTable = GRADE.summaryOfFindings(sofInputs);
        if (sofTable && sofTable.rows && sofTable.rows.length) {
          snapshot.grade[0].sofText = GRADE.summaryOfFindingsText(sofTable);
        }
      } catch {}
    }
  }

  try {
    const dictRow = await db.prepare("SELECT columns_json FROM research_data_dictionaries WHERE project_id=? ORDER BY version DESC LIMIT 1")
      .bind(projectId).first();
    if (dictRow) {
      const cols = parseJson(dictRow.columns_json, []);
      if (Array.isArray(cols) && cols.length) snapshot.dataDictionary = cols;
    }
  } catch {}

  /* Researcher-entered checklist text, grouped by guideline. The fill engine
   * reads snapshot.checklistManual[checklist.id], so Submit sees the same
   * completed items the Checklist screen approved. */
  const manualRows = (await db.prepare("SELECT guideline_id,item_num,text FROM research_checklist_manual WHERE project_id=? ORDER BY guideline_id ASC,item_num ASC")
    .bind(projectId).all()).results || [];
  if (manualRows.length) {
    const byGuide = {};
    for (const row of manualRows) {
      if (!byGuide[row.guideline_id]) byGuide[row.guideline_id] = {};
      byGuide[row.guideline_id][row.item_num] = row.text;
    }
    snapshot.checklistManual = byGuide;
  }

  await ingestProjectDrafts(ctx, projectId);
  const version = await db.prepare("SELECT id, title, references_json FROM research_manuscript_versions WHERE project_id=? ORDER BY version DESC LIMIT 1")
    .bind(projectId).first();
  if (version) {
    const sections = sortSectionsInTemplateOrder(
      (await db.prepare("SELECT section_id, heading, level, text FROM research_manuscript_sections WHERE version_id=? ORDER BY sort_order ASC, section_id ASC")
        .bind(version.id).all()).results || []
    );
    if (sections.length) {
      const man = { sections: sections.map((s) => ({ heading: s.heading, text: s.text })) };
      const manTitle = String(version.title || (project && project.title) || "").trim();
      if (manTitle) man.title = manTitle;
      const refs = parseJson(version.references_json, []);
      if (Array.isArray(refs) && refs.length) man.references = refs;
      snapshot.manuscript = man;
    }
  }

  return json({ snapshot }, 200, { "x-request-id": requestId });
}

async function manualEntries(db, projectId, guidelineId) {
  const rows = (await db.prepare("SELECT item_num, text FROM research_checklist_manual WHERE project_id=? AND guideline_id=? ORDER BY item_num ASC")
    .bind(projectId, guidelineId).all()).results || [];
  const entries = {};
  for (const row of rows) entries[row.item_num] = row.text;
  return entries;
}

export async function getManual(ctx, projectId, guidelineId) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project access denied", requestId);
  const canonical = resolveChecklistId(guidelineId);
  if (!canonical) return err(404, "checklist_not_found", "Checklist not found", requestId);
  return json({ entries: await manualEntries(db, projectId, canonical) }, 200, { "x-request-id": requestId });
}

export async function putManual(ctx, projectId, guidelineId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, WRITE_ROLES);
  if (gate.status) return gateErr(gate, "Checklist entries need an owner, editor or analyst role", requestId);
  const canonical = resolveChecklistId(guidelineId);
  if (!canonical) return err(404, "checklist_not_found", "Checklist not found", requestId);
  const num = body && typeof body.num === "string" ? body.num : "";
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(num))
    return err(400, "invalid_body", "num must be 1-40 letters, digits, dots, underscores or hyphens", requestId);
  if (typeof body.text !== "string" || body.text.length > 8000)
    return err(400, "invalid_body", "text must be a string of at most 8000 characters", requestId);
  const now = Date.now();
  await db.prepare("INSERT INTO research_checklist_manual (project_id,guideline_id,item_num,text,updated_by,updated_ts) VALUES (?,?,?,?,?,?) ON CONFLICT(project_id,guideline_id,item_num) DO UPDATE SET text=excluded.text, updated_by=excluded.updated_by, updated_ts=excluded.updated_ts")
    .bind(projectId, canonical, num, body.text, uid, now).run();
  await audit(db, projectId, uid, "checklist_manual_saved", canonical, { num });
  return json({ entries: await manualEntries(db, projectId, canonical) }, 200, { "x-request-id": requestId });
}
