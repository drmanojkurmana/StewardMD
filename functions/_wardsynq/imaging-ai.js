/* functions/_wardsynq/imaging-ai.js - PACS-AI's model results, brought to the study they belong to.
 *
 *   GET  imaging-ai-results?studyId=<ImagingStudy id>   the latest AI results, read live, labelled draft
 *   POST imaging-ai-report { studyId, serviceRequestId } file them as a PRELIMINARY report
 *
 * THE BROWSER NAMES A RECORD, NOT A STUDY UID (dicom-viewer.js's rule): the StudyInstanceUID
 * comes from this hospital's own ImagingStudy row, read through the caller's governed read.
 *
 * AI OUTPUT IS NEVER A REPORT BY ITSELF. Reading it changes nothing. Filing it writes a
 * preliminary DiagnosticReport whose findings are the models' own words under an AI DRAFT
 * heading and whose impression is EMPTY: the impression is the radiologist's sentence
 * (radiology-report.js), and a final report supersedes the draft as a new version. Filing is
 * refused when a human report already stands on the order, preliminary or final: an AI sync
 * must never overwrite a person's reading. Filing the same model runs twice changes nothing.
 *
 * WRONG-PATIENT PROTECTION. The study must answer the order it is filed under: linked by
 * serviceRequestId, or quoting the order's id as its accession number (the linkage
 * imaging-viewer.js already uses), and the patients must agree when both are known. Anything
 * else is refused in words, because an AI result on the wrong chart is worse than none.
 *
 * AUDIT. Reading AI results is audited as imaging.ai.open; filing rides reportImaging's own
 * audited write and names the model runs on the record (report.aiSource).
 */

import { resolveClinicalActor } from "./actor.js";
import { RecordService } from "./service.js";
import { AuthError, PermissionError } from "../_connect/permission.js";
import { GovernanceError } from "../../wardsynq/wardsynq-actors.js";
import { activeConnectors, openConnectorSecrets } from "./connectors.js";
import { latestAiResults, aiFindingsText } from "./pacs-ai.js";
import { reportImaging, reportIdFor } from "./radiology-report.js";

const str = (v) => (v == null ? "" : String(v).trim());
const UID = /^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*))*$/;
const isUid = (v) => typeof v === "string" && v.length <= 64 && UID.test(v);
const DISCLAIMER = "AI draft from PACS-AI. Not a radiologist's report. A doctor must confirm every line before acting on it.";

async function open(request, env, ctx, need) {
  const mig = ctx.migration;
  if (!mig || mig.mode === "off") return { error: { ok: false, status: 404, error: "not_enabled" } };
  const studyId = str(ctx.studyId);
  if (!studyId) return { error: { ok: false, status: 422, error: "study_required", detail: "studyId (the ImagingStudy record) is required." } };
  let svc;
  try {
    const r = await resolveClinicalActor(request, env, mig.tenantId, need, ctx.actorDeps);
    svc = new RecordService({ repository: ctx.recordDeps.repository, pseudonym: ctx.recordDeps.pseudonym, tenant: r.tenant, actor: r.actor, role: r.role, roleSource: r.source });
  } catch (e) {
    const status = e instanceof AuthError ? 401 : e instanceof PermissionError ? 403 : 502;
    return { error: { ok: false, status, error: status === 401 ? "auth" : status === 403 ? "permission" : "error" } };
  }
  let study;
  try { study = await svc.governed.get(svc.actor, "ImagingStudy", studyId); }
  catch (e) {
    if (e instanceof PermissionError || e instanceof GovernanceError) return { error: { ok: false, status: 403, error: "permission" } };
    return { error: { ok: false, status: 502, error: "record_read_failed" } };
  }
  if (!study) return { error: { ok: false, status: 404, error: "study_not_found", detail: "No such imaging study at this hospital." } };
  if (!isUid(str(study.studyUid))) return { error: { ok: false, status: 422, error: "study_uid_missing", detail: "This study has no StudyInstanceUID on record, so PACS-AI cannot be asked for it." } };
  let conn;
  try { conn = (await activeConnectors(svc.repository, svc.tenantId, "dicom"))[0] || null; }
  catch { return { error: { ok: false, status: 502, error: "record_read_failed" } }; }
  if (!conn || conn.provider !== "pacsai") {
    return { error: { ok: false, status: 409, error: "no_pacs_ai", detail: "No PACS-AI connector is configured for this hospital (Admin > Integrations > Imaging). AI results need one; scan viewing does not." } };
  }
  return { svc, study, conn, secrets: await openConnectorSecrets(env, conn) };
}

async function fetchResults(o, ctx) {
  const r = await latestAiResults({ settings: o.conn.settings || {}, secrets: o.secrets, fetchImpl: ctx.fetchImpl, resolveHost: ctx.resolveHost }, o.study.studyUid);
  if (!r.ok) return { error: { ok: false, status: 502, error: "pacs_ai_" + (r.reason || "error"), detail: r.detail, httpStatus: r.httpStatus || null } };
  return { results: r.results };
}

/** GET imaging-ai-results. ctx: { migration, actorDeps, recordDeps, studyId, fetchImpl?, resolveHost? } */
async function imagingAiResults(request, env, ctx) {
  const o = await open(request, env, ctx, "record:read");
  if (o.error) return o.error;
  const f = await fetchResults(o, ctx);
  if (f.error) return f.error;
  try {
    await o.svc.repository.auditOnly(o.svc.tenantId, await o.svc._audit("imaging.ai.open", {
      scope: { studyId: o.study.id, studyUid: o.study.studyUid, models: f.results.map((r) => r.modelName), completed: f.results.filter((r) => r.status === "completed").length },
      patientId: o.study.patientId || null }));
  } catch { return { ok: false, status: 502, error: "record_write_failed", detail: "The AI results could not be shown because the opening could not be logged." }; }
  return { ok: true, disclaimer: DISCLAIMER,
    study: { id: o.study.id, studyUid: o.study.studyUid, modality: o.study.modality || null },
    results: f.results };
}

/** POST imaging-ai-report. ctx: { migration, actorDeps, recordDeps, studyId, serviceRequestId, formFCheck?, fetchImpl?, resolveHost? } */
async function imagingAiReport(request, env, ctx) {
  const serviceRequestId = str(ctx.serviceRequestId);
  if (!serviceRequestId) return { ok: false, status: 422, error: "request_required", detail: "serviceRequestId (the imaging order) is required." };
  const o = await open(request, env, ctx, "record:write");
  if (o.error) return o.error;

  let sr;
  try { sr = await o.svc.get("ServiceRequest", serviceRequestId); }
  catch { return { ok: false, status: 502, error: "record_read_failed" }; }
  if (!sr) return { ok: false, status: 404, error: "request_not_found", detail: "No such imaging order at this hospital." };

  /* The study must answer THIS order, and the patients must agree. No approximation. */
  const linked = str(o.study.serviceRequestId) === serviceRequestId || (str(o.study.accessionNumber) && str(o.study.accessionNumber) === serviceRequestId);
  if (!linked) return { ok: false, status: 422, error: "study_order_mismatch", detail: "This study is not matched to that order (its accession number is not the order's id), so its AI results were not filed. Match the study to the order first." };
  if (o.study.patientId && sr.patientId && str(o.study.patientId) !== str(sr.patientId)) {
    return { ok: false, status: 422, error: "study_patient_mismatch", detail: "This study belongs to a different patient than the order, so its AI results were not filed." };
  }

  const f = await fetchResults(o, ctx);
  if (f.error) return f.error;
  const done = f.results.filter((r) => r.status === "completed");
  if (!done.length) return { ok: false, status: 409, error: "no_ai_results", detail: "PACS-AI has no completed AI result for this study yet. Nothing was filed." };
  const jobIds = done.map((r) => r.jobId).filter(Boolean).sort();

  /* A human reading already standing is never overwritten by an AI sync. The same AI runs
   * filed again change nothing; newer runs supersede the older AI draft as a new version. */
  const reportId = reportIdFor(serviceRequestId);
  let current = null;
  try { current = reportId ? await o.svc.get("DiagnosticReport", reportId) : null; } catch { current = null; }
  if (current && !(current.aiSource && current.aiSource.provider === "pacs-ai")) {
    return { ok: false, status: 409, error: "report_exists", detail: `A ${current.status || "human"} report already stands on this order, so the AI draft was not filed over it. The AI results can still be read beside the study.`, reportId, version: current.version };
  }
  if (current && JSON.stringify((current.aiSource.jobIds || []).slice().sort()) === JSON.stringify(jobIds)) {
    return { ok: true, unchanged: true, reportId, version: current.version, status: current.status,
      detail: "These exact AI model runs are already filed as the preliminary draft. Nothing changed." };
  }

  const r = await reportImaging(request, env, { ...ctx, serviceRequestId,
    findings: aiFindingsText(f.results), impression: "", status: "preliminary",
    modality: o.study.modality || null,
    aiSource: { provider: "pacs-ai", studyUid: o.study.studyUid, jobIds,
      models: done.map((m) => ({ name: m.modelName, version: m.modelVersion, modality: m.modality, completedAt: m.completedAt })) } });
  if (!r.ok) return r;
  return { ...r, aiDraft: true, disclaimer: DISCLAIMER,
    detail: "Filed as a preliminary AI draft with no impression. The radiologist's final report supersedes it." };
}

export { imagingAiResults, imagingAiReport, DISCLAIMER };
