/* functions/_wardsynq/migrate-discharge.js — closing an inpatient stay, and the discharge summary.
 *
 * Admission without discharge means every ward stay stays open forever and the ward list only grows.
 * This closes the loop: the Encounter goes to "finished" with a real periodEnd, and the stay gets a
 * discharge summary that a clinician signs.
 *
 * THE AUTO MAKER IS AN ASSEMBLER, NOT A WRITER. `assembleDischargeSummary` is PURE and every line it
 * produces is copied from a resource already in the record: the admission Encounter, the recorded
 * Observations, the MedicationOrders and the MedicationAdministrations that actually happened, the
 * documented allergies, the investigations requested, the notes written. It does not summarise, it
 * does not infer, and it does not phrase anything a clinician did not record.
 *
 * That is deliberate and it is the whole safety argument for having an auto maker at all. A
 * generated NARRATIVE - "the patient improved and was discharged in stable condition" - is a
 * clinical claim, and a discharge summary is the document the next doctor reads when this admission
 * is the only history they have. An assembler can be wrong only by omission, which is visible; a
 * generator can be wrong by invention, which is not. Where a section has no data it says so in
 * words rather than disappearing, so a reader can tell "nothing was recorded" from "nothing
 * happened".
 *
 * AI IS NOT WIRED IN HERE, and that is a decision rather than an omission. WardSynQ already has the
 * path for it (an AI origin writes as an `ai:` actor capped at DRAFT, `aiDrafted: true`, never the
 * signer) so a model-written narrative could be added later without weakening anything. It is not
 * added today because nothing in this file may produce a clinical sentence no human recorded.
 *
 * SIGNING IS SEPARATE, as it is for the OPD assessment: the draft is written unsigned, and a
 * clinician with a credential signs it as its own version. An unsigned summary is a draft, and the
 * record says so.
 */

import { Encounter, ClinicalNote } from "../../wardsynq/wardsynq-model.js";
import { GovernanceError } from "../../wardsynq/wardsynq-actors.js";
import { VersionConflictError } from "./repository.js";
import { resolveClinicalActor } from "./actor.js";
import { RecordService, isExternalRecord } from "./service.js";
import { AuthError, PermissionError } from "../_connect/permission.js";
import { VITAL_CODES, displayUnit } from "./migrate-vitals.js";
import { problemLine, problemsForSummary } from "./migrate-problem.js";
import { diagnosisFor } from "./patient-record.js";
import { reconciliationIdFor, reconciliationForSummary } from "./med-reconciliation.js";
import { ADMISSION_CLASSES, freeMasterBed, releaseBedClaim, stopOrderVersion, CONTINUED_AT_HOME } from "./migrate-inpatient.js";
import { endDeviceLinks } from "./migrate-device.js";
import { chargesForPatient, unbilledItems } from "./charge-capture.js";
import { reconciliationOf } from "../../wardsynq/wardsynq-invoice.js";
import { invoicesForStay } from "./invoice.js";
import { birthForSummary, birthSectionText } from "./migrate-maternity.js";

const str = (v) => (v == null ? "" : String(v).trim());
const NOT_RECORDED = "Not recorded.";
/* An investigation as the reader needs it: what was asked for and what came back. The request's own
 * status stays "active" after a result is released (lab-result.js and radiology-report.js attach a
 * DiagnosticReport and leave the request alone), so a line built from the request alone said
 * "Complete blood count (active)" an hour after a critical haemoglobin was released, and the result
 * appeared nowhere (LT-31). The report decides, exactly as pendingRequests() already does. */
const RESULTED = ["final", "corrected"];
function reportFor(s, reports) {
  const mine = (reports || []).filter((r) => r && r.serviceRequestId === s.id && r.status !== "cancelled");
  return mine.find((r) => RESULTED.includes(r.status)) || mine[0] || null;
}
function resultValues(report, observations) {
  if (report.category === "imaging" || report.impression || report.findings) {
    return report.impression ? `Impression: ${report.impression}` : report.findings ? `Findings: ${report.findings}` : "";
  }
  const ids = new Set(report.resultObservationIds || []);
  const vals = (observations || []).filter((o) => o && ids.has(o.id))
    .map((o) => `${o.display || o.code} ${o.value}${o.unit ? " " + displayUnit(o.unit) : ""}${o.sourceCritical ? " (critical)" : ""}`);
  return vals.length ? vals.join(", ") : str(report.conclusion);
}
function investigationLine(s, reports, observations) {
  const name = s.display || s.code;
  const report = reportFor(s, reports);
  if (!report) return `${name} (${s.status === "active" ? "requested, no result yet" : s.status})`;
  const vals = resultValues(report, observations);
  const when = report.reportedAt ? `, reported ${report.reportedAt}` : "";
  return `${name} (${RESULTED.includes(report.status) ? "result" : report.status + " result"}${when})${vals ? ": " + vals : ""}`;
}

/** Builds the governed service, or a shaped refusal. Never throws. */
async function openService(request, env, ctx, need) {
  try {
    const resolved = await resolveClinicalActor(request, env, ctx.migration.tenantId, need, ctx.actorDeps);
    const svc = new RecordService({
      repository: ctx.recordDeps.repository, pseudonym: ctx.recordDeps.pseudonym,
      tenant: resolved.tenant, actor: resolved.actor, role: resolved.role, roleSource: resolved.source,
    });
    return { svc, resolved };
  } catch (e) {
    const status = e instanceof AuthError ? 401 : e instanceof PermissionError ? 403 : 502;
    return { error: { ok: false, status, error: e instanceof AuthError ? "auth" : e instanceof PermissionError ? "permission" : "error", detail: str(e && e.message) } };
  }
}

function writeFailure(e, extra) {
  if (e instanceof GovernanceError) return { ok: false, status: 403, error: "governance", reasons: e.reasons.map((r) => r.code), ...extra };
  if (e instanceof VersionConflictError) return { ok: false, status: 409, error: "version_conflict", detail: e.detail, ...extra };
  return { ok: false, status: 502, error: "record_write_failed", detail: str(e && e.message), ...extra };
}

const dischargeSummaryIdFor = (encounterId) =>
  `wsq-dcs-${String(encounterId || "").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** Whole days between two ISO instants, or null when either is missing/unparseable. */
function lengthOfStayDays(fromIso, toIso) {
  const a = Date.parse(str(fromIso)), b = Date.parse(str(toIso));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}

/** A vitals set as one readable line, from Observations recorded at the same instant. */
function vitalsLine(observations) {
  const byCode = new Map();
  for (const key of Object.keys(VITAL_CODES)) byCode.set(VITAL_CODES[key].code, { key, spec: VITAL_CODES[key] });
  const parts = [];
  for (const o of observations) {
    const hit = byCode.get(o.code);
    if (!hit) continue;
    parts.push(`${hit.spec.display} ${o.value}${o.unit ? " " + displayUnit(o.unit) : ""}`);
  }
  return parts.join(", ");
}

/**
 * PURE. The discharge summary, assembled from the record.
 *
 * @param {{encounter, patient, observations, orders, administrations, allergies, serviceRequests,
 *   notes, problems, dischargedAt}} r everything already read from the record
 */
function assembleDischargeSummary(r) {
  const enc = r.encounter || {};
  const loc = enc.location || {};
  const los = lengthOfStayDays(enc.periodStart, r.dischargedAt || enc.periodEnd);

  const admission = [
    `Ward: ${str(loc.ward) || "not recorded"}${loc.bed ? `, bed ${loc.bed}` : ""}.`,
    `Admitted: ${str(enc.periodStart) || "not recorded"}.`,
    `Discharged: ${str(r.dischargedAt || enc.periodEnd) || "not recorded"}.`,
    los === null ? "Length of stay: not calculable." : `Length of stay: ${los} day${los === 1 ? "" : "s"}.`,
    enc.reason ? `Reason for admission: ${enc.reason}` : null,
  ].filter(Boolean).join("\n");

  // Vitals: the FIRST and LAST recorded sets only. A discharge summary is not a flowsheet, and
  // pasting every reading in would bury the two a reader actually wants.
  // Vital signs only: a laboratory result is an Observation too, and taking the first of those as
  // "on admission" printed a laboratory time with "no numeric values".
  const vitalCodes = new Set(Object.keys(VITAL_CODES).map((k) => VITAL_CODES[k].code));
  const obs = [...(r.observations || [])].filter((o) => o && vitalCodes.has(o.code)).sort((a, b) =>
    String((a.meta && a.meta.effectiveAt) || "").localeCompare(String((b.meta && b.meta.effectiveAt) || "")));
  const at = (o) => String((o.meta && o.meta.effectiveAt) || "");
  const firstAt = obs.length ? at(obs[0]) : null;
  const lastAt = obs.length ? at(obs[obs.length - 1]) : null;
  const firstLine = firstAt ? vitalsLine(obs.filter((o) => at(o) === firstAt)) : "";
  const lastLine = lastAt && lastAt !== firstAt ? vitalsLine(obs.filter((o) => at(o) === lastAt)) : "";
  const vitals = !obs.length ? NOT_RECORDED
    : [`On admission (${firstAt}): ${firstLine || "no numeric values"}`,
       lastLine ? `Latest (${lastAt}): ${lastLine}` : null].filter(Boolean).join("\n");

  // Medicines: what was ORDERED, and separately what was actually GIVEN. Those are different facts
  // and a summary that conflates them is how a dose nobody gave becomes part of the history.
  const orders = r.orders || [];
  const given = (r.administrations || []).filter((a) => a && a.status === "administered");
  const givenByOrder = new Map();
  for (const a of given) givenByOrder.set(a.orderId, (givenByOrder.get(a.orderId) || 0) + 1);
  const medsOrdered = orders.length
    ? orders.map((o) => {
        const d = o.dose ? `${o.dose.value} ${o.dose.unit}` : "no dose recorded";
        const n = givenByOrder.get(o.id) || 0;
        return `${o.drug} - ${d}${o.route ? ", " + o.route : ""}${o.frequency ? ", " + o.frequency : ""} (${o.status}); doses administered on this admission: ${n}`;
      }).join("\n")
    : NOT_RECORDED;
  /* Owner decision 2026-10-04: the medicines the discharging clinician chose to continue at home, copied from the
   * finished Encounter (dischargePatient). Shown first because it is what the patient leaves with. A stay discharged
   * before this existed has no list and its section reads as it always did. */
  const takeHome = enc.status === "finished" && Array.isArray(enc.takeHomeMedications) ? enc.takeHomeMedications : null;
  const medications = !takeHome ? medsOrdered
    : `${takeHome.length ? `To continue at home (chosen at discharge):\n${takeHome.map(takeHomeLine).join("\n")}`
      : "To continue at home: none. Every medicine ordered on this admission was stopped at discharge."}\n\nOn this admission:\n${medsOrdered}`;

  const allergies = (r.allergies || []).length
    ? r.allergies.map((a) => `${a.substance}${a.reportedText ? ` (reported as: ${a.reportedText})` : ""} - severity ${a.severity || "unknown"}, ${a.verifiedBy ? "verified" : "unverified"}`).join("\n")
    : "None documented on this admission.";

  const investigations = (r.serviceRequests || []).length
    ? r.serviceRequests.map((sr) => investigationLine(sr, r.reports, r.observations)).join("\n")
    : NOT_RECORDED;

  // Assessment/plan are COPIED from what a clinician actually wrote, never composed.
  const clinical = [...(r.notes || [])]
    .filter((n) => n && n.noteType !== "discharge-summary" && n.sections)
    .sort((a, b) => String((b.meta && b.meta.recordedAt) || "").localeCompare(String((a.meta && a.meta.recordedAt) || "")))[0];
  // Diagnoses come from the PROBLEM LIST, not from prose. Before the problem list existed this
  // section could only ever be whatever a clinician happened to type into an assessment note.
  const diagnoses = problemsForSummary(r.problems) || NOT_RECORDED;
  const assessment = clinical && str(clinical.sections.assessment) ? str(clinical.sections.assessment) : NOT_RECORDED;
  const plan = clinical && str(clinical.sections.plan) ? str(clinical.sections.plan) : NOT_RECORDED;

  return {
    admission,
    diagnoses,
    allergies,
    vitals,
    investigations,
    medications,
    /* What the patient was taking BEFORE they came in, and what was decided about each. A discharge
     * summary that lists only the inpatient orders tells the GP what we started and nothing about
     * what we stopped - which is exactly how a home anticoagulant disappears at the boundary
     * between two teams. Undecided medicines are named outright rather than omitted: a summary that
     * showed only the decided ones would read as a completed reconciliation. */
    homeMedicines: reconciliationForSummary(r.reconciliation) || NOT_RECORDED,
    assessment,
    plan,
    /* Only on a birth stay (a MATERNITY stay, or a newborn's own): the delivery, each newborn and its APGAR at 1, 5
     * and 10 minutes, or the newborn's own APGAR. Every other summary has no such section rather than a "Not recorded." */
    ...(r.birth === false ? { birth: "The delivery and newborn record could not be read. Do not read this as not recorded." }
      : r.birth ? { birth: birthSectionText(r.birth) } : {}),
    // Stated on the document itself, because a reader has to know what they are holding.
    provenance:
      "Assembled automatically from this admission's clinical record: the admission encounter, "
      + "recorded observations, medication orders and administrations, documented allergies, "
      + "investigation requests and clinician notes. Nothing here is generated or inferred; a section "
      + "reading \"Not recorded.\" means no such entry exists in the record. Review and sign before use.",
  };
}

/** PURE. One take-home medicine as the summary prints it. */
function takeHomeLine(m) {
  const d = m.dose && m.dose.value != null ? `${m.dose.value} ${m.dose.unit || ""}`.trim() : "no dose recorded";
  return `${m.drug} - ${d}${m.route ? ", " + m.route : ""}${m.frequency ? ", " + m.frequency : ""}`;
}
/** PURE. What the finished Encounter keeps of an order continued at home: the prescription, not the chart. */
function takeHomeEntry(o) {
  return { orderId: o.id, drug: o.drug, drugCode: o.drugCode || null, drugCodeSystem: o.drugCodeSystem || null,
    dose: o.dose || null, route: o.route || null, frequency: o.frequency || null };
}

/**
 * PURE. D5: the diagnoses and investigations sections as entries, so the patient portal can withhold ONE
 * entry (a differential, a result still under review, a sensitive test) instead of the whole section.
 *
 * Each entry names the record it came from and is the same line the section text carries. `text` is the
 * section text the entries describe: the portal uses the entries only while the stored section still
 * equals it, so a section a clinician rewrote is free text again and is withheld whole, as before.
 * Nothing here decides what is withheld; that is judged when the patient reads it (portal-view.js).
 *
 * @param r the same inputs assembleDischargeSummary took; sections: what it returned
 */
function structuredSections(r, sections) {
  const rows = (r.problems || []).filter(Boolean);
  const ordered = [...rows.filter((c) => c.clinicalStatus === "active"), ...rows.filter((c) => c.clinicalStatus !== "active")];
  return {
    diagnoses: { text: sections.diagnoses, items: ordered.map((c) => ({
      conditionId: c.id, group: c.clinicalStatus === "active" ? "active" : "closed",
      /* Whether it was a diagnosis when this line was written. A differential stays withheld even after it is confirmed: the line still says differential. */
      diagnosis: !!diagnosisFor(c), text: problemLine(c) })) },
    investigations: { text: sections.investigations, items: (r.serviceRequests || []).filter(Boolean).map((s) => ({
      serviceRequestId: s.id, code: s.code || null, text: investigationLine(s, r.reports, r.observations) })) },
  };
}

/**
 * Everything one stay's summary, pending list and discharge checklist are made from. Only this
 * admission's activity, and only native records (a fed-in external Medication* / ServiceRequest /
 * report must never appear as ours). The problem list is the PATIENT's, not this admission's: a
 * chronic diagnosis carried in from before the stay belongs on the summary too.
 *
 * `failed` names every source that could not be read. The summary has always shown such a source
 * as empty; the discharge checklist must not, because an unread list of open orders is not an
 * empty one.
 */
async function readStay(svc, encounterId, patientIdHint) {
  let encounter;
  try { encounter = await svc.get("Encounter", encounterId); }
  catch (e) { return { error: { ok: false, status: 502, error: "record_read_failed", detail: str(e && e.message) } }; }
  if (!encounter) return { error: { ok: false, status: 404, error: "encounter_not_found", encounterId } };
  const patientId = str(patientIdHint) || encounter.patientId;
  const failed = [];
  const soft = (name, p, empty) => p.catch(() => { failed.push(name); return empty; });
  const [patient, observations, orders, administrations, allergies, serviceRequests, reports, notes, problems, reconciliation, stored] = await Promise.all([
    soft("Patient", svc.get("Patient", patientId), null),
    soft("Observation", svc.byPatient("Observation", patientId), []),
    soft("MedicationOrder", svc.byPatient("MedicationOrder", patientId), []),
    soft("MedicationAdministration", svc.byPatient("MedicationAdministration", patientId), []),
    soft("AllergyIntolerance", svc.byPatient("AllergyIntolerance", patientId), []),
    soft("ServiceRequest", svc.byPatient("ServiceRequest", patientId), []),
    soft("DiagnosticReport", svc.byPatient("DiagnosticReport", patientId), []),
    soft("ClinicalNote", svc.byPatient("ClinicalNote", patientId), []),
    soft("Condition", svc.byPatient("Condition", patientId), []),
    svc.get("MedicationReconciliation", reconciliationIdFor(encounterId, "admission")).catch(() => null),
    svc.get("ClinicalNote", dischargeSummaryIdFor(encounterId)).catch(() => null),
  ]);
  // A delivery, its newborns and their APGAR, or a newborn's own APGAR. false = could not be read, never "none".
  const birth = await birthForSummary(svc, encounter).catch(() => { failed.push("ApgarScore"); return false; });
  const native = (rows) => (rows || []).filter((r) => r && !isExternalRecord(r));
  const mine = (rows) => (rows || []).filter((x) => x && (x.encounterId === encounterId || x.id === encounterId));
  const myOrders = mine(native(orders));
  return {
    encounter, stored, failed,
    inputs: {
      encounter, patient,
      observations: mine(observations),
      orders: myOrders,
      administrations: native(administrations).filter((a) => myOrders.some((o) => o.id === a.orderId)),
      allergies: allergies || [],
      serviceRequests: mine(native(serviceRequests)),
      reports: native(reports),
      notes: mine(notes),
      problems: problems || [],
      reconciliation,
      birth,
    },
  };
}

/**
 * Reads the stay and writes an UNSIGNED discharge-summary note.
 * ctx: { migration, encounterId, patientId, dischargedAt?, sections?, actorDeps, recordDeps }
 * `sections` (optional) overrides assembled sections field-by-field, so a clinician can correct the
 * draft without losing the parts they did not touch.
 */
async function draftDischargeSummary(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", written: 0 };

  const encounterId = str(ctx.encounterId);
  if (!encounterId) return { ...base, ok: false, status: 422, error: "encounter_required", written: 0 };

  const { svc, resolved, error } = await openService(request, env, ctx, "record:write");
  if (error) return { ...base, ...error, written: 0 };

  const stay = await readStay(svc, encounterId, ctx.patientId);
  if (stay.error) return { ...base, ...stay.error, written: 0 };
  const { encounter } = stay;
  const inputs = { ...stay.inputs, dischargedAt: ctx.dischargedAt || encounter.periodEnd || null };
  const assembled = assembleDischargeSummary(inputs);

  const id = dischargeSummaryIdFor(encounterId);
  let current;
  try { current = await svc.get("ClinicalNote", id); }
  catch (e) { return { ...base, ok: false, status: 502, error: "record_read_failed", detail: str(e && e.message), written: 0 }; }
  if (current && current.signedBy) {
    return { ...base, ok: false, status: 409, error: "already_signed", detail: "this discharge summary is signed; a correction is a new signed version, not a redraft", noteId: id, version: current.version };
  }

  const { sections, editedSections } = mergeSections(assembled, current, ctx.sections);
  const candidate = ClinicalNote({
    id, patientId: encounter.patientId, encounterId,
    noteType: "discharge-summary",
    sections,
    authorId: resolved.actor.id,
    aiDrafted: false,          // assembled from the record, not generated
    signedBy: null,            // a draft until a clinician signs it
    source: { system: "wardsynq-native", sourceId: `discharge-summary:${id}` },
  });
  // Which sections a human wrote. Bolted on, the convention every sibling migration uses for a field
  // the canonical model has no slot for. Without it nothing can tell a clinician's words apart from
  // assembled text, and the summary would have to either claim everything is sourced or claim
  // nothing is.
  candidate.editedSections = editedSections;
  candidate.structured = structuredSections(inputs, assembled);
  /* A MEDICO-LEGAL STAY SAYS SO ON ITS DISCHARGE SUMMARY (registers.js "mlc"): the MLC number and nothing else from the
   * register. Asked of the register by the route; an unreadable register refuses the draft rather than dropping the flag. */
  if (typeof ctx.medicoLegalFor === "function") {
    let mlc;
    try { mlc = await ctx.medicoLegalFor(encounter.patientId); } catch { return { ...base, ok: false, status: 502, error: "mlc_check_failed", detail: "The medico-legal register could not be checked, so the summary was not saved.", written: 0 }; }
    candidate.medicoLegal = mlc || null;
  }

  try {
    const out = await svc.put(candidate, { expectedVersion: current ? current.version : undefined, idempotencyKey: ctx.idempotencyKey || null });
    return { ...base, ok: true, written: 1, noteId: id, patientId: encounter.patientId, encounterId, sections, editedSections, assembled, signed: false, version: out.record.version, actor: resolved.actor.id, role: resolved.role };
  } catch (e) {
    return { ...base, ...writeFailure(e, { noteId: id, written: 0, actor: resolved.actor.id }) };
  }
}

/**
 * PURE. The sections to store, and which of them a clinician wrote.
 *
 * THE ASSEMBLER RE-READS THE RECORD ON EVERY DRAFT, so an untouched section refreshes - that is the
 * point of it. A CORRECTED one must NOT: before this, a re-draft silently reverted a clinician's
 * words to the assembled text, which meant the screen merely loading the summary would undo them. A
 * correction a refresh can quietly undo is not a correction.
 *
 * A clinician can also take a correction BACK, by submitting text that matches the assembled value
 * again. That drops the section out of `editedSections` and returns it to tracking the record,
 * rather than freezing it forever at a value that happens to agree today.
 */
function mergeSections(assembled, current, incoming) {
  const prior = Array.isArray(current && current.editedSections) ? current.editedSections : [];
  const priorSections = (current && current.sections) || {};
  const given = incoming && typeof incoming === "object" ? incoming : {};

  const sections = { ...assembled };
  const edited = new Set();
  // Corrections already on the record stay, unless this call replaces them.
  for (const k of prior) if (Object.prototype.hasOwnProperty.call(priorSections, k)) { sections[k] = priorSections[k]; edited.add(k); }
  for (const k of Object.keys(given)) {
    const v = given[k];
    if (v == null) continue;
    sections[k] = v;
    // Text that matches what the record assembles is not an override; it is agreement.
    if (str(v) === str(assembled[k])) { edited.delete(k); sections[k] = assembled[k]; }
    else edited.add(k);
  }
  return { sections, editedSections: [...edited].sort() };
}

/** Signs the discharge summary. Requires a credential, exactly as the OPD assessment sign-off does. */
async function signDischargeSummary(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", written: 0 };

  const id = dischargeSummaryIdFor(str(ctx.encounterId));
  const { svc, resolved, error } = await openService(request, env, ctx, "record:write");
  if (error) return { ...base, ...error, written: 0 };

  let current;
  try { current = await svc.get("ClinicalNote", id); }
  catch (e) { return { ...base, ok: false, status: 502, error: "record_read_failed", detail: str(e && e.message), written: 0 }; }
  /* NOT YET DRAFTED IS NOT A REASON TO REFUSE (LT-31). The screen shows the assembled summary before
   * any draft exists and offers Sign on it, so the first Sign always came back 404 "no_draft" and the
   * clinician had to find Save draft first. Signing an undrafted summary now saves the assembled text
   * as the draft and signs that draft, as two versions, so the record still shows what was signed. */
  if (!current) {
    const drafted = await draftDischargeSummary(request, env, { ...ctx, sections: null, idempotencyKey: ctx.idempotencyKey ? `${ctx.idempotencyKey}:draft` : null });
    if (!drafted.ok) return drafted;
    try { current = await svc.get("ClinicalNote", id); }
    catch (e) { return { ...base, ok: false, status: 502, error: "record_read_failed", detail: str(e && e.message), written: 1 }; }
    if (!current) return { ...base, ok: false, status: 502, error: "draft_not_readable", detail: "The draft was saved but could not be read back, so it was not signed.", noteId: id, written: 1 };
  }

  const signed = ClinicalNote({
    id: current.id, patientId: current.patientId, encounterId: current.encounterId,
    noteType: current.noteType, sections: current.sections, authorId: current.authorId,
    aiDrafted: !!current.aiDrafted, signedBy: resolved.actor.id,
    source: { system: "wardsynq-native", sourceId: `discharge-summary:${current.id}` },
  });
  // Carried onto the signed version. Signing must not erase the record of which words were the
  // clinician's own: that provenance is part of what is being signed.
  if (Array.isArray(current.editedSections)) signed.editedSections = current.editedSections;
  // And the entries the portal withholds one at a time. A note drafted before D5 has none and stays coarse.
  if (current.structured) signed.structured = current.structured;
  try {
    const out = await svc.put(signed, { expectedVersion: current.version, idempotencyKey: ctx.idempotencyKey || null });
    return { ...base, ok: true, written: 1, noteId: id, signed: true, signedBy: resolved.actor.id, editedSections: signed.editedSections || [], version: out.record.version, actor: resolved.actor.id };
  } catch (e) {
    return { ...base, ...writeFailure(e, { noteId: id, written: 0, actor: resolved.actor.id }) };
  }
}

/* WHERE THE PATIENT WENT, as a coded choice (LT-17). It was typed into a browser prompt, "died"
 * included. `other` needs words; `transferred` names the receiving hospital. `ward` is an intensive
 * care stay stepped down to a ward, which the ICU flow has always sent. */
const DISCHARGE_DISPOSITIONS = Object.freeze(["home", "transferred", "left-against-advice", "died", "other", "ward"]);

/**
 * PURE. Where the bill stands for this stay.
 * charges: chargesForPatient() scoped to the stay; invoices: the patient's Invoice records, or null
 * when they could not be read.
 * settled = nothing owed on any bill and nothing done on this stay left off one. An item with no
 * price is not settled: it is a charge nobody has billed yet.
 */
function billState(charges, invoices, encounter, nowMs) {
  if (!charges || !charges.ok || (charges.unreadable && charges.unreadable.length) || !Array.isArray(invoices)) {
    return { state: "unreadable", balance: null, unbilled: [], unpriced: [] };
  }
  const live = invoices.filter((i) => i && !isExternalRecord(i) && !i.void);
  /* An item on ANY of the patient's live bills is billed: the same event is never billed twice (invoice.js). A bed day
   * billed for fewer hours than it now has is billed only in part, and the rest is unbilled (BILL-07). */
  const unbilled = unbilledItems(charges.priced || [], live).map((it) => ({ display: it.display || it.code, code: it.code, amount: it.line }));
  const unpriced = (charges.unpriced || []).map((it) => ({ display: it.display || it.code, code: it.code }));
  /* What is owed is read from THIS STAY's invoices (retest 2026-09-16): an invoice carrying the stay's id, or an older
   * one with no id matched by its lines or its date (invoice.js invoicesForStay). With no stay given, every bill. */
  const stayKeys = new Set([...(charges.priced || []), ...(charges.unpriced || [])].map((it) => `${it.sourceType}:${it.sourceId}`));
  const owedOn = encounter ? invoicesForStay(live, encounter, stayKeys, nowMs) : live;
  const balance = Math.round(owedOn.reduce((n, inv) => n + (Number(reconciliationOf(inv).balance) || 0), 0) * 100) / 100;
  const state = balance > 0 ? "balance_due" : (unbilled.length || unpriced.length) ? "unbilled" : "settled";
  return { state, balance, unbilled, unpriced, invoiceIds: owedOn.map((i) => i.id) };
}

/**
 * PURE. The discharge checklist (LT-32): the bill, the orders still open and the results still
 * pending, and anything that could not be checked. `pending` is pendingItems() for the stay.
 */
function dischargeChecklist(pending, bill, failed) {
  const relevant = ["MedicationOrder", "MedicationAdministration", "ServiceRequest", "DiagnosticReport"];
  return {
    bill,
    openOrders: (pending || []).filter((p) => p.kind === "dose" || p.kind === "medication"),
    pendingResults: (pending || []).filter((p) => p.kind === "investigation"),
    unreadable: (failed || []).filter((f) => relevant.includes(f)),
  };
}

/**
 * PURE. What stops this discharge. A bill that is not settled needs a stated reason to defer it.
 * Doses in flight, pending results, or a list that could not be read need an explicit override with a
 * reason, and only somebody allowed to override (the router's emr.treat decision) may give one.
 *
 * Active medication orders no longer need an override reason (owner decision 2026-10-04): discharge asks about
 * each one, continue at home or stop, and that choice is the decision. Making it still needs a treating clinician
 * (`canOverride`), because which medicines a patient goes home on is a prescribing decision.
 */
function dischargeBlockers(checklist, answers) {
  const a = answers || {};
  const out = [];
  if (checklist.bill.state !== "settled" && !str(a.billDeferredReason)) out.push("bill_not_settled");
  const meds = checklist.openOrders.filter((p) => p && p.kind === "medication");
  const needsOverride = checklist.openOrders.length > meds.length || checklist.pendingResults.length > 0 || checklist.unreadable.length > 0;
  if (needsOverride && !str(a.overrideReason)) out.push("override_required");
  if (needsOverride && str(a.overrideReason) && a.canOverride !== true) out.push("override_not_permitted");
  if (meds.length && a.canOverride !== true) out.push("medication_decision_not_permitted");
  return out;
}
/** PURE. The order ids the clinician chose to continue at home, checked against this stay's active orders.
 *  Returns { ids } or { refusal }. Nothing is written when an id is wrong: a discharge that names an order of
 *  another stay, or one already stopped, is refused whole rather than discharged with that choice dropped. */
function continueChoice(raw, orders) {
  if (raw == null) return { ids: [] };
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string" || !str(x))) {
    return { refusal: { status: 422, error: "bad_continue_orders", detail: "continueOrderIds must be a list of order ids." } };
  }
  const ids = [...new Set(raw.map(str))];
  const byId = new Map((orders || []).filter(Boolean).map((o) => [o.id, o]));
  const foreign = ids.filter((id) => !byId.has(id));
  if (foreign.length) return { refusal: { status: 422, error: "continue_order_not_on_stay", orderIds: foreign, detail: "A medicine chosen to continue at home is not an order of this stay." } };
  const closed = ids.filter((id) => byId.get(id).status !== "active");
  if (closed.length) return { refusal: { status: 409, error: "continue_order_not_active", orderIds: closed, detail: "A medicine chosen to continue at home is no longer active on this stay." } };
  return { ids };
}

/** Reads the stay's checklist with the caller's own record access. Never throws. */
async function checklistFor(request, env, ctx, svc, stay) {
  const { encounter } = stay;
  const [charges, invoices] = await Promise.all([
    chargesForPatient(request, env, { ...ctx, patientId: encounter.patientId, encounterId: encounter.id, tariff: ctx.tariff || null })
      .catch((e) => ({ ok: false, error: "charges_failed", detail: str(e && e.message) })),
    svc.byPatient("Invoice", encounter.patientId).catch(() => null),
  ]);
  const checklist = dischargeChecklist(pendingItems(stay.inputs), billState(charges, invoices, encounter), stay.failed);
  if (ctx.tariffError) checklist.bill = { state: "unreadable", balance: null, unbilled: [], unpriced: [], detail: ctx.tariffError };
  return checklist;
}

/** READS the discharge checklist. Writes nothing. ctx: { migration, encounterId, tariff?, canOverride?, actorDeps, recordDeps } */
async function readDischargeChecklist(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", checklist: null };
  const encounterId = str(ctx.encounterId);
  if (!encounterId) return { ...base, ok: false, status: 422, error: "encounter_required" };
  const { svc, error } = await openService(request, env, ctx, "record:read");
  if (error) return { ...base, ...error };
  const stay = await readStay(svc, encounterId, null);
  if (stay.error) return { ...base, ...stay.error };
  const checklist = await checklistFor(request, env, ctx, svc, stay);
  return {
    ...base, ok: true, encounterId, patientId: stay.encounter.patientId, status: stay.encounter.status, class: stay.encounter.class,
    checklist, blockers: dischargeBlockers(checklist, { canOverride: ctx.canOverride === true }), canOverride: ctx.canOverride === true,
    deceasedRecorded: !!(stay.inputs.patient && stay.inputs.patient.deceased), dispositions: DISCHARGE_DISPOSITIONS,
  };
}

/**
 * Closes the stay. ctx: { migration, encounterId, dischargedAt?, disposition, destination?, dispositionNote?,
 *   billDeferredReason?, overrideReason?, continueOrderIds?, canOverride?, tariff?, actorDeps, recordDeps }
 *
 * THE CHECKLIST IS ENFORCED HERE, not only on the screen (LT-32). A stay used to close with no bill,
 * an active order and results outstanding, because nothing here looked. Now the bill has to be
 * settled or deferred with a reason, and open orders or pending results need an override with a
 * reason from somebody allowed to give one. Both answers are written onto the finished Encounter,
 * so the record says who let the patient go with what still open, and why.
 */
async function dischargePatient(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", written: 0 };

  const encounterId = str(ctx.encounterId);
  if (!encounterId) return { ...base, ok: false, status: 422, error: "encounter_required", written: 0 };

  const { svc, resolved, error } = await openService(request, env, ctx, "record:write");
  if (error) return { ...base, ...error, written: 0 };

  const stay = await readStay(svc, encounterId, null);
  if (stay.error) return { ...base, ...stay.error, written: 0 };
  const current = stay.encounter;
  if (!ADMISSION_CLASSES.includes(current.class)) return { ...base, ok: false, status: 409, error: "not_an_admission", detail: "only an inpatient or ICU stay is discharged here", encounterId };
  if (current.status === "finished") {
    return { ...base, ok: true, written: 0, skipped: "already_discharged", encounterId, dischargedAt: current.periodEnd, version: current.version };
  }

  const disposition = str(ctx.disposition);
  if (!DISCHARGE_DISPOSITIONS.includes(disposition)) return { ...base, ok: false, status: 422, error: "disposition_required", detail: `Say where the patient went: one of ${DISCHARGE_DISPOSITIONS.join(", ")}.`, dispositions: DISCHARGE_DISPOSITIONS, written: 0 };
  if (disposition === "other" && !str(ctx.dispositionNote)) return { ...base, ok: false, status: 422, error: "disposition_note_required", detail: "Say where the patient went.", written: 0 };
  if (disposition === "transferred" && !str(ctx.destination)) return { ...base, ok: false, status: 422, error: "destination_required", detail: "Name the hospital the patient was transferred to.", written: 0 };
  /* A death is a clinical statement with its own confirmation and its own record. Closing a stay as
   * a death without it would leave the patient alive on their own record. */
  if (disposition === "died" && !(stay.inputs.patient && stay.inputs.patient.deceased)) {
    return { ...base, ok: false, status: 409, error: "death_not_recorded", detail: "Record the death first, then close the stay.", written: 0 };
  }

  const choice = continueChoice(ctx.continueOrderIds, stay.inputs.orders);
  if (choice.refusal) return { ...base, ok: false, ...choice.refusal, written: 0 };

  const checklist = await checklistFor(request, env, ctx, svc, stay);
  const blockers = dischargeBlockers(checklist, ctx);
  if (blockers.length) {
    const forbidden = blockers.includes("override_not_permitted") ? "override_not_permitted"
      : blockers.includes("medication_decision_not_permitted") ? "medication_decision_not_permitted" : null;
    return {
      ...base, ok: false, status: forbidden ? 403 : 409, error: forbidden || "discharge_blocked", blockers, checklist,
      detail: forbidden === "override_not_permitted" ? "Only a treating clinician may discharge with orders or results still open."
        : forbidden ? "Only a treating clinician may decide which medicines continue at home." : "This stay has a bill, orders or results that are not settled.",
      written: 0,
    };
  }
  const activeOrders = (stay.inputs.orders || []).filter((x) => x && x.status === "active");
  const continueIds = new Set(choice.ids);

  const dischargedAt = str(ctx.dischargedAt) || new Date().toISOString();
  const at = new Date().toISOString();
  const candidate = Encounter({
    id: current.id, patientId: current.patientId, class: current.class, status: "finished",
    identifiers: current.identifiers, location: current.location,
    periodStart: current.periodStart, periodEnd: dischargedAt,
    source: { system: "wardsynq-native", sourceId: `inpatient-discharge:${current.id}` },
  });
  if (current.attendingId) candidate.attendingId = current.attendingId;
  if (current.reason) candidate.reason = current.reason;
  if (current.classBeforeIcu) candidate.classBeforeIcu = current.classBeforeIcu;   // compliance.js counts the admission under it
  candidate.disposition = disposition;
  if (str(ctx.destination)) candidate.destination = str(ctx.destination);
  if (str(ctx.dispositionNote)) candidate.dispositionNote = str(ctx.dispositionNote);
  // Bolted on, the file's own convention. What was open at the moment of discharge, and who decided.
  candidate.dischargeChecklist = {
    billState: checklist.bill.state, balance: checklist.bill.balance,
    unbilled: checklist.bill.unbilled.length, unpriced: checklist.bill.unpriced.length,
    openOrders: checklist.openOrders.map((p) => p.id), pendingResults: checklist.pendingResults.map((p) => p.id),
    unreadable: checklist.unreadable,
  };
  if (checklist.bill.state !== "settled") candidate.billDeferred = { reason: str(ctx.billDeferredReason), by: resolved.actor.id, at };
  if (str(ctx.overrideReason) && (checklist.openOrders.length || checklist.pendingResults.length || checklist.unreadable.length)) {
    candidate.dischargeOverride = { reason: str(ctx.overrideReason), by: resolved.actor.id, role: resolved.role, at };
  }
  /* Owner decision 2026-10-04: the take-home list and the decision on every active order, written with the discharge
   * itself so the finished stay says what the patient went home on and who chose it. Default: nothing continues. */
  candidate.takeHomeMedications = activeOrders.filter((o) => continueIds.has(o.id)).map(takeHomeEntry);
  if (activeOrders.length) {
    candidate.medicationDecisions = { by: resolved.actor.id, at, orders: activeOrders.map((o) => ({ orderId: o.id, drug: o.drug || null,
      decision: continueIds.has(o.id) ? "continued-at-home" : "stopped" })) };
  }
  const inFlight = checklist.openOrders.filter((p) => p.kind === "dose").map((p) => ({ administrationId: p.id, orderId: p.orderId, status: p.status }));

  try {
    const out = await svc.put(candidate, { expectedVersion: current.version, idempotencyKey: ctx.idempotencyKey || null });
    // TASK 4.2: a discharge vacates the bed it leaves. Best-effort, against the real Ward/Bed
    // master data from TASK 4.1 when the org has any - the Encounter's own status stays the
    // authoritative record of the discharge either way.
    const loc = current.location || {};
    if (ctx.orgId && loc.ward && loc.bed) await freeMasterBed(env, ctx.orgId, loc.ward, loc.bed, resolved.actor.id);
    if (loc.bed) await releaseBedClaim(svc, current);   // the bed claim too; a closed holder also frees it on its own
    /* CLIN-04: THE STAY'S MEDICATION ORDERS END WITH IT. Every order of this encounter still active is closed, as a new
     * version by the discharging clinician, so none of them stays on a round, in a worklist or in a later admission's
     * checks. Owner decision 2026-10-04: the ones the clinician chose to continue at home are on the Encounter's
     * take-home list and close with the reason "continued at home"; the rest stop with the reason "discharged".
     * One that could not be closed is named on the response; it still leaves every round, whose orders come only
     * from open stays (mar-schedule.js roundOrders). */
    const ordersStopped = [], ordersContinuedAtHome = [], ordersNotStopped = [];
    for (const o of activeOrders) {
      const home = continueIds.has(o.id);
      try { await stopOrderVersion(svc, o, resolved.actor.id, home ? CONTINUED_AT_HOME : "discharged", dischargedAt, null); (home ? ordersContinuedAtHome : ordersStopped).push(o.id); }
      catch (e) { ordersNotStopped.push({ orderId: o.id, drug: o.drug || null, error: str(e && e.message) }); }
    }
    const devices = await endDeviceLinks(svc, { patientId: current.patientId, by: resolved.actor.id, reason: "patient discharged" });
    return { ...base, ok: true, written: 1, encounterId, patientId: current.patientId, status: "finished", dischargedAt, disposition, dosesInFlight: inFlight,
      ordersStopped, ordersContinuedAtHome, takeHomeMedications: candidate.takeHomeMedications, ...(ordersNotStopped.length ? { ordersNotStopped } : {}),
      ...devices, billDeferred: candidate.billDeferred || null, dischargeOverride: candidate.dischargeOverride || null,
      version: out.record.version, actor: resolved.actor.id, role: resolved.role };
  } catch (e) {
    return { ...base, ...writeFailure(e, { encounterId, written: 0, actor: resolved.actor.id }) };
  }
}

/**
 * PURE. What is still outstanding on this stay, and would leave with the patient unresolved.
 *
 * A discharge summary that says nothing about a dose still in flight or a test still open reads as
 * a complete account of the stay when it is not. It must be SHOWN, before the clinician signs rather
 * than discovered afterwards. Open orders and pending results also stop a discharge until a treating
 * clinician overrides with a reason (dischargeBlockers): a ward has real reasons to send a patient
 * home with a result pending, and the record has to say whose decision that was.
 */
function pendingItems(r) {
  const orders = r.orders || [];
  const doses = (r.administrations || [])
    .filter((a) => a && ["ordered", "verified", "dispensed", "scanned", "held"].includes(a.status))
    .map((a) => ({ kind: "dose", id: a.id, orderId: a.orderId, status: a.status, drug: a.drug || (orders.find((o) => o.id === a.orderId) || {}).drug || null }));
  // A request with a final or corrected report has its result; a preliminary one is still pending.
  const investigations = (r.serviceRequests || [])
    .filter((s) => s && s.status !== "completed" && s.status !== "cancelled" && s.status !== "revoked")
    .map((s) => ({ s, report: reportFor(s, r.reports) }))
    .filter((x) => !(x.report && RESULTED.includes(x.report.status)))
    .map(({ s, report }) => ({ kind: "investigation", id: s.id, status: report ? `${report.status} result` : "no result yet", display: s.display || s.code || null }));
  // An active medication order on a discharged patient is not itself wrong - it may be the
  // discharge prescription - but it is a decision somebody has to have made deliberately.
  const meds = orders.filter((o) => o && o.status === "active")
    .map((o) => ({ kind: "medication", id: o.id, status: o.status, drug: o.drug, dose: o.dose || null, frequency: o.frequency || null }));
  const problems = (r.problems || [])
    .filter((c) => c && c.clinicalStatus === "active" && c.verificationStatus !== "confirmed")
    .map((c) => ({ kind: "problem", id: c.id, status: c.verificationStatus, display: c.display }));
  return [...doses, ...investigations, ...meds, ...problems];
}

/**
 * READS the discharge summary. Writes nothing.
 *
 * Returns the STORED note (if one exists) and, beside it, what the assembler says the record
 * contains RIGHT NOW. Both, deliberately: that pairing is the only honest way for a screen to show
 * a clinician's own words apart from the record's, and to show when a correction has since drifted
 * from what the chart says. A screen that could only read one of them would have to guess.
 *
 * ctx: { migration, encounterId, patientId?, actorDeps, recordDeps }
 */
async function readDischargeSummary(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", stored: null, assembled: null };

  const encounterId = str(ctx.encounterId);
  if (!encounterId) return { ...base, ok: false, status: 422, error: "encounter_required" };

  const { svc, error } = await openService(request, env, ctx, "record:read");
  if (error) return { ...base, ...error };

  const stay = await readStay(svc, encounterId, ctx.patientId);
  if (stay.error) return { ...base, ...stay.error };
  const { encounter, stored } = stay;
  const { patient } = stay.inputs;
  const assembled = assembleDischargeSummary({ ...stay.inputs, dischargedAt: encounter.periodEnd || null });

  return {
    ...base, ok: true, encounterId, patientId: encounter.patientId,
    /* Who this document is about. A discharge summary that cannot name its patient is not one, and
     * the assembled prose deliberately does not carry identity - it describes the stay. `provisional`
     * is carried through because an unmerged trauma record must never be mistaken for a confirmed
     * identity on a document that leaves the hospital. */
    patient: patient ? {
      name: patient.name || null, mrn: patient.mrn || null, sex: patient.sex || null,
      dob: patient.dob || null, provisional: !!patient.provisional,
    } : null,
    encounter: {
      status: encounter.status, class: encounter.class,
      ward: (encounter.location && encounter.location.ward) || null,
      bed: (encounter.location && encounter.location.bed) || null,
      admittedAt: encounter.periodStart || null, dischargedAt: encounter.periodEnd || null,
      disposition: encounter.disposition || null, attendingId: encounter.attendingId || null,
    },
    assembled,
    stored: stored ? {
      noteId: stored.id, sections: stored.sections || {},
      editedSections: Array.isArray(stored.editedSections) ? stored.editedSections : [],
      signed: !!stored.signedBy, signedBy: stored.signedBy || null,
      authorId: stored.authorId || null, version: stored.version,
      recordedAt: (stored.meta && stored.meta.recordedAt) || null,
    } : null,
    pending: pendingItems(stay.inputs),
  };
}

export {
  NOT_RECORDED, dischargeSummaryIdFor, lengthOfStayDays, assembleDischargeSummary, structuredSections,
  mergeSections, pendingItems, readDischargeSummary,
  draftDischargeSummary, signDischargeSummary, dischargePatient,
  DISCHARGE_DISPOSITIONS, billState, dischargeChecklist, dischargeBlockers, continueChoice, readDischargeChecklist, investigationLine,
};
