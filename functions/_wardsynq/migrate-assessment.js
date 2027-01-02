/* functions/_wardsynq/migrate-assessment.js — the doctor's clinical assessment write, migrated.
 *
 * WHERE THIS COMES FROM. `opd-emr.js`'s "Assessment" tab is a GHIS Initial Assessment form (~14
 * sections, ~90 fields, captured verbatim from a live GHIS form on 2026-08-07 — see `ASSESS_SCHEMA`
 * there). `submitAssessment()` posts the full structured payload to `/assessment-save` (GHIS; a
 * different backend file, `functions/api/ghis/[[path]].js`, untouched by this migration and never
 * will be by it) and, ONLY on success, separately calls `addToTimeline("assessment", summary)`,
 * which is the SAME `POST /api/queue/timeline` endpoint the nurse's vitals migration already hooks.
 * That is the seam this file uses — the same one, not a new one.
 *
 * WHAT IS RECORDED, AND WHY IT IS NOT ALL 90 FIELDS. Reproducing GHIS's own bespoke intake-form
 * schema field-for-field inside WardSynQ would BE the second model the task forbids: those field
 * names belong to GHIS's form, not to a clinical concept WardSynQ's canonical `ClinicalNote` should
 * absorb wholesale. The model already has an extension point for exactly this
 * (`wardsynq-model.js ClinicalNote.sections`, documented there as "e.g. {subjective, objective,
 * assessment, plan}" — an open shape, not an enforced one), so this file groups the assessment into
 * that SOAP structure rather than inventing a new one:
 *
 *   subjective   complaints, history, comorbidities, allergies, personal, family and obstetric history
 *   objective    vitals, anthropometry and every examination finding
 *   assessment   provisional and differential diagnosis
 *   plan         management plan, referral, advice, follow-up
 *   raw          the ENTIRE submitted payload, verbatim - what the form is refilled from on reopening
 *
 * EVERY FIELD IS IN A SECTION (2027-01-02). Until then only twelve were: the rest sat in `raw`, which no
 * screen renders, so a dictated SpO2, home medicine or cardiac finding was stored and never seen again.
 * The form's own defaults ("N", "false") are not shown: an untouched "No" is not something anybody said.
 *
 * ONE NOTE PER ENCOUNTER, VERSIONED. Every save of the same visit's assessment is a new VERSION of
 * the ONE ClinicalNote at `noteIdForTicket(ticket, "assessment")` (opd-identity.js) — never a new
 * entity. This is what makes a repeat save idempotent (unchanged content: nothing written) and what
 * stops two concurrent saves from silently clobbering each other: `expectedVersion` is checked
 * exactly as it is for registration, and a stale write is refused with a conflict, never absorbed
 * silently into the wrong version. The append-only store keeps every prior version regardless.
 *
 * SIGN-OFF (added the same day, the fifth migration). GHIS's "Authorise" is real: `opd-emr.js
 * authoriseConsult()` posts `/assessment-authorize` (functions/api/ghis, `authorizeAssessment`), GHIS
 * locks the form and stamps "Authorized on <date> by <Dr name>", which `loadAssessment()` reads back
 * as `authorized: {on, by}`. On success the client calls the SAME `addToTimeline("assessment", ...)`,
 * now with `signOff: true`, and the route dispatches to `recordAssessmentSignOff` instead of the
 * content save. What it writes is a NEW VERSION of the same note with the content copied VERBATIM
 * from the current version and `signedBy` set to the AUTHENTICATED DOCTOR'S OWN ID — never GHIS's
 * display-name string, never anyone else's id. That is the actor model's own rule ("a signature is an
 * act, not a string", wardsynq-actors.js) applied unchanged: `authoriseWrite` refuses a signature
 * from a non-human, from anyone but the signer, and from a signer with no credential. A doctor on a
 * staff PIN session has no registration number and therefore cannot sign here, and the record says so.
 * Once signed, the note is CLOSED to further content saves (`note_signed`), which is exactly what GHIS
 * does to its own form; a second authorise is a no-op (`already_signed`), not a second version.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO. It does not migrate `submitInvOrder` or `submitPrescribe`,
 * which use the SAME `addToTimeline` mechanism with kinds "note" and "medication" — this file only
 * recognises `kind === "assessment"`, on purpose, so those are entirely untouched. Same three modes
 * as vitals and registration; `authoritative` carries the SAME honest limitation registration's
 * does: the GHIS save (or GHIS's lock) already happened, via a wholly separate HTTP request, by the
 * time this endpoint is even reached, so "authoritative" means a WardSynQ refusal is reported rather
 * than swallowed — it does not, and cannot, undo or block the GHIS write that already landed.
 */

import { ClinicalNote } from "../../wardsynq/wardsynq-model.js";
import { GovernanceError } from "../../wardsynq/wardsynq-actors.js";
import { VersionConflictError } from "./repository.js";
import { resolveClinicalActor } from "./actor.js";
import { RecordService } from "./service.js";
import { AuthError, PermissionError } from "../_connect/permission.js";
import { recordProblem } from "./migrate-problem.js";
import { resolveMigration } from "./migration-tenant.js";
import { patientIdForTicket, encounterIdForTicket, noteIdForTicket } from "./opd-identity.js";

/** PURE. The tenant's mode for the assessment migration. Unknown or absent is "off". Same shape
 * as vitalsMigration(env, session, deps): session carries orgId or hospitalId. */
async function assessmentMigration(env, session, deps) {
  const orgId = session && (session.orgId || session.hospitalId);
  return resolveMigration(env, orgId, "assessment", deps);
}

/** [label, form field] per section, in reading order. A new form field needs a line here; until it has one it is
 * shown under "subjective" by its own name (test/wardsynq-assessment-record.test.mjs fails on the omission). */
const FIELDS = Object.freeze({
  subjective: [
    ["Chief complaints", "Chief_complaints_duration"], ["Present history", "History_present_illness"], ["Past history", "History_past_illness"],
    ["Past surgical history", "surgical_history"], ["Home medications", "home_medications"], ["Known allergies", "Known_allergies_details"],
    ["Previous investigation", "val.investigation_desc"], ["Previous diagnostics", "val.investigation_diagnostic"],
    ["Previous investigation date", "val.investigation_date"], ["Treatment received", "val.treatment_received"],
    ["Treatment received on", "val.treatment_received_date"], ["Treatment received at", "val.treatment_received_hospital"],
    ["Diabetes", "Diabetes_yesNo"], ["Diabetes details", "Diabetes_details"], ["Hypertension", "Hypertension_yesNo"],
    ["Hypertension details", "Hypertension_details"], ["Cardiac illness", "Cardiac_yesNo"], ["Cardiac illness details", "Cardiac_details"],
    ["Bronchial asthma", "Bronchial_yesNo"], ["Bronchial asthma details", "Bronchial_details"], ["Tuberculosis", "Tuberculosis_yesNo"],
    ["Tuberculosis details", "Tuberculosis_details"], ["Thyroid disorder", "Thyroid_yesNo"], ["Thyroid disorder details", "Thyroid_details"],
    ["Epilepsy", "Epilepsy_yesNo"], ["Epilepsy details", "Epilepsy_details"], ["Kidney disease", "Renal_yesNo"],
    ["Kidney disease details", "Renal_details"], ["Liver disease", "Liver_yesNo"], ["Liver disease details", "Liver_details"],
    ["Cancer", "Cancer_yesNo"], ["Cancer details", "Cancer_details"], ["Stroke / TIA", "Cva_yesNo"], ["Stroke / TIA details", "Cva_details"],
    ["Dyslipidemia", "Dyslipidemia_yesNo"], ["Dyslipidemia details", "Dyslipidemia_details"], ["Other conditions", "Others_details"],
    ["Immunisation status", "immunization_status"], ["Marital status", "Single_married"], ["Children", "No_of_children"],
    ["Consanguinity", "Consanguinity"], ["Diet", "Diet"], ["Sleep", "Sleep"], ["Appetite", "Appetite"], ["Bowels", "Bowels"],
    ["Micturition", "Micturition"], ["Micturition details", "Mic_abnorml_details"], ["Habits", "Habitat_addiction_yesno"],
    ["Alcohol", "Habitat_addiction_alcohol"], ["Smoking", "Habitat_addiction_smoking"], ["Drug use", "Habitat_addiction_drug"],
    ["Chewing tobacco", "Habitat_addiction_tobacco"], ["Habit details", "Habitat_addiction_others"], ["Family history", "Family_history_yesno"],
    ["Family: diabetes", "Family_history_diabetics"], ["Family: hypertension", "Family_history_hypertension"],
    ["Family: heart disease", "Family_history_Heart"], ["Family: cancer", "Family_history_cancer"], ["Family: TB", "Family_history_TB"],
    ["Family: asthma", "Family_history_asthma"], ["Family: psychiatric", "Family_history_psych"], ["Family: others", "Family_history_others"],
    ["Family history details", "Family_history_othersdetails"], ["Menstrual history significant", "menstrual_history_y_n"], ["LMP", "LMP"],
    ["Age of menarche", "age_menarche"], ["Age of menopause", "age_menopause"], ["Age of marriage", "age_marriage"],
    ["Dysmenorrhoea", "dysmenorrhoea"], ["Menstrual details", "Others"], ["Obstetric history applicable", "obstetric_history_yes_no"],
    ["Abortions", "no_of_abortions"], ["Children alive", "children_living"], ["Children died", "children_died"], ["LCB", "LCB"], ["IUD", "IUD"],
    ["Still birth", "still_birth"], ["Neonatal death", "neonatal_death"], ["Lactating", "lactating"], ["Age of first delivery", "first_delivery_age"],
    ["Age of last delivery", "last_delivery_age"], ["Breast feeding", "breast_feeding"], ["Breast feeding duration", "feeding_duration"],
    ["Molar pregnancy", "molar_pregnancy"], ["Pregnancy complications", "pregnancy_comlications"], ["Contraception", "contracception"],
    ["Sterilization", "sterilization"], ["Informant", "informany_attendant"], ["Informant relation", "informant_relation"],
  ],
  objective: [
    ["Temperature (F)", "Temp"], ["BP", "BP_SYS"], ["Pulse (/min)", "Pulse"], ["Pulse rhythm", "pulse_rhythm"],
    ["Respiratory rate (/min)", "respiratory"], ["SpO2 (%)", "spo2"], ["Blood sugar (mg/dL)", "grbs"], ["Pain score (0-10)", "pain_score"],
    ["Height (cm)", "Height"], ["Weight (kg)", "Weight"], ["BMI", "BMI"], ["BSA (m2)", "bsa"], ["Waist (cm)", "waist_cm"], ["MUAC (cm)", "muac_cm"],
    ["General condition", "general_condition"], ["Nutrition", "Nutrtion"], ["Hydration", "hydration"], ["Pallor", "pallor"], ["Icterus", "icterus"],
    ["Cyanosis", "cyanosis"], ["Clubbing", "clubbing"], ["Oedema", "Oedema"], ["Lymphadenopathy", "Lymphadenopathy"], ["Rash", "Rash"],
    ["Goitre", "goitre"], ["Systemic examination", "sys_examination"], ["Respiratory system", "respiratory_exam"],
    ["Cardiovascular system", "cvs_exam"], ["Cardiac sounds", "cardiac_sound"], ["JVP", "JVP"], ["Per abdomen", "per_abdomen_exam"],
    ["Abdominal tenderness", "tenderness_yesNo"], ["Tenderness details", "tenderness_details"], ["Palpable mass", "palpable_mass_yesNo"],
    ["Palpable mass details", "palpable_mass_details"], ["Hernial orifices normal", "hernial_orifices"],
    ["Hernial orifices details", "hernial_orifices_details"], ["Local examination", "local_examination"], ["Glasgow scale", "glasgow_scale"],
    ["Cranial nerves", "cranial_nerves"], ["Sensory system", "sensory_sys"], ["Motor system", "motor_sys"], ["Reflexes", "reflexes"],
    ["Plantars", "plantar"], ["Gait", "gait"], ["Speech", "speech"], ["Cerebellar signs", "cerebellar_sign"],
    ["Musculoskeletal system", "musculo_skeletal_system"], ["Skin", "skin"], ["Breast", "breast_exam"], ["ENT", "ENT_exam"],
    ["Teeth and oral cavity", "teeth_exam"], ["Head and neck", "head_neck_exam"], ["Genitalia", "genital"],
    ["External genitalia and perineum", "external_genitilia_perineum"], ["P/R examination", "examination"],
  ],
  assessment: [
    ["Provisional diagnosis", "provisional_diagnosis"], ["Differential diagnosis", "differential_diagnosis"],
  ],
  plan: [
    ["Management plan", "management_plan"], ["Referred management plan", "refered_management_plan"],
    ["Diet and lifestyle advice", "diet_lifestyle_advice"], ["Follow-up", "follow_up_advice"],
  ],
});
const KNOWN = new Set(Object.values(FIELDS).flat().map((f) => f[1]).concat("BP_dia"));

/** PURE. One line, or "". "N" and "false" are the form's untouched defaults, not findings. */
function line(label, value) {
  const v = value == null ? "" : String(value).trim();
  if (!v || v === "N" || v === "false") return "";
  return `${label}: ${v === "Y" || v === "true" ? "Yes" : v}`;
}

/** PURE. The assessment form's payload (`st.assessVals`, opd-emr.js) to SOAP sections, plus it all verbatim in `raw`. */
function sectionsFromAssessment(vals) {
  const v = vals || {};
  const value = (k) => (k === "BP_SYS" ? ((v.BP_SYS || v.BP_dia) ? `${v.BP_SYS || "?"}/${v.BP_dia || "?"}` : "") : v[k]);
  const out = {};
  for (const sec of Object.keys(FIELDS)) out[sec] = FIELDS[sec].map(([label, k]) => line(label, value(k))).filter(Boolean).join("\n");
  const extra = Object.keys(v).filter((k) => !KNOWN.has(k) && typeof v[k] !== "object").map((k) => line(k.replace(/^val\./, "").replace(/_/g, " "), v[k])).filter(Boolean);
  if (extra.length) out.subjective = [out.subjective, ...extra].filter(Boolean).join("\n");
  return { ...out, raw: v };
}

/** PURE. The diagnoses a doctor wrote, one per line, without repeats. */
function diagnosesFrom(text) {
  const seen = new Set();
  return String(text == null ? "" : text).split("\n").map((x) => x.trim()).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
}

/**
 * PURE. Builds the canonical note, or null when the ticket cannot name a patient or an encounter.
 * @param {{ticket: object, vals: object, authorId: string}} input
 */
function noteFromAssessment(input) {
  const patientId = patientIdForTicket(input.ticket);
  const noteId = noteIdForTicket(input.ticket, "assessment");
  if (!patientId || !noteId) return null;
  const note = ClinicalNote({
    id: noteId,
    patientId,
    encounterId: encounterIdForTicket(input.ticket),
    noteType: "soap",
    sections: sectionsFromAssessment(input.vals),
    authorId: input.authorId || null,
    source: { system: "wardsynq-native", sourceId: `opd-assessment:${noteId}` },
  });
  return note;
}

/**
 * PURE. The signed version of an existing note: identical content, `signedBy` set. Built through the
 * factory so this version gets its own `meta.recordedAt` (the moment of signing is a new fact), the
 * same way a registration correction does. `signedBy` is the caller's responsibility to make the
 * actor's own id; the store refuses anything else.
 */
function signedNoteFrom(current, signedBy) {
  if (!current || !signedBy) return null;
  return ClinicalNote({
    id: current.id, patientId: current.patientId, encounterId: current.encounterId,
    noteType: current.noteType, sections: current.sections, authorId: current.authorId,
    aiDrafted: !!current.aiDrafted,
    signedBy,
    source: { system: "wardsynq-native", sourceId: `opd-assessment:${current.id}` },
  });
}

/** PURE. Same encounter, same content: nothing new to say, so nothing is written. */
function sameNoteContent(a, b) {
  if (!a || !b) return false;
  return JSON.stringify(a.sections) === JSON.stringify(b.sections)
    && a.patientId === b.patientId && a.encounterId === b.encounterId && a.authorId === b.authorId;
}

/**
 * Writes the assessment to the record as the request's own governed actor. Never throws.
 * ctx: { migration, ticket, vals, baseVersion?, actorDeps, recordDeps }
 */
async function recordAssessment(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig.mode, tenantId: mig.tenantId || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: mig && mig.why ? mig.why : "off", written: 0 };

  let resolved;
  try {
    resolved = await resolveClinicalActor(request, env, mig.tenantId, "record:write", ctx.actorDeps);
  } catch (e) {
    const status = e instanceof AuthError ? 401 : e instanceof PermissionError ? 403 : 502;
    return { ...base, ok: false, status, error: e instanceof AuthError ? "auth" : e instanceof PermissionError ? "permission" : "error", detail: String((e && e.message) || e), written: 0 };
  }

  // A content save with no content is not a save. This is what an Authorise used to look like
  // before it carried its own flag, and it must never wipe a note's sections with an empty version.
  if (!ctx.vals || typeof ctx.vals !== "object") return { ...base, ok: true, skipped: "no_content", written: 0, actor: resolved.actor.id };

  const candidate = noteFromAssessment({ ticket: ctx.ticket, vals: ctx.vals, authorId: resolved.actor.id });
  if (!candidate) return { ...base, ok: false, status: 422, error: "no_encounter", written: 0, actor: resolved.actor.id };
  const noteId = candidate.id;

  const svc = new RecordService({ repository: ctx.recordDeps.repository, pseudonym: ctx.recordDeps.pseudonym, tenant: resolved.tenant, actor: resolved.actor, role: resolved.role, roleSource: resolved.source });

  let current;
  try {
    current = await svc.get("ClinicalNote", noteId);
  } catch (e) {
    if (e instanceof GovernanceError) return { ...base, ok: false, status: 403, error: "governance", reasons: e.reasons.map((r) => r.code), noteId, actor: resolved.actor.id };
    return { ...base, ok: false, status: 502, error: "record_read_failed", detail: String((e && e.message) || e), written: 0, noteId };
  }
  if (current && sameNoteContent(current, candidate)) {
    return { ...base, ok: true, written: 0, skipped: "unchanged", noteId, version: current.version, actor: resolved.actor.id, role: resolved.role, roleSource: resolved.source };
  }
  // A signed note is closed. GHIS locks its form on authorise; the record refuses the edit rather
  // than letting "signed" mean "signed until somebody saves again". A correction after sign-off is
  // an addendum on a new note, which nothing here models yet — stated, not hidden.
  if (current && current.signedBy) {
    return { ...base, ok: false, status: 409, error: "note_signed", noteId, version: current.version, signedBy: current.signedBy, actor: resolved.actor.id };
  }

  // The version the doctor had on screen. A save built on an older one would drop whatever was written since.
  // Absent from app builds before 2027-01-02, which keep the old behaviour.
  if (Number.isInteger(ctx.baseVersion) && ctx.baseVersion !== (current ? current.version : 0)) {
    return { ...base, ok: false, status: 409, error: "version_conflict", noteId, version: current ? current.version : 0, actor: resolved.actor.id };
  }

  try {
    const out = await svc.put(candidate, { expectedVersion: current ? current.version : undefined, idempotencyKey: ctx.idempotencyKey || null });
    return { ...base, ok: true, written: 1, updated: !!current, noteId, version: out.record.version, replayed: out.replayed, actor: resolved.actor.id, role: resolved.role, roleSource: resolved.source };
  } catch (e) {
    if (e instanceof GovernanceError) return { ...base, ok: false, status: 403, error: "governance", reasons: e.reasons.map((r) => r.code), noteId, actor: resolved.actor.id };
    if (e instanceof VersionConflictError) return { ...base, ok: false, status: 409, error: "version_conflict", noteId, detail: e.detail };
    return { ...base, ok: false, status: 502, error: "record_write_failed", detail: String((e && e.message) || e), written: 0, noteId, actor: resolved.actor.id };
  }
}

/**
 * The sign-off. Never throws. ctx: { migration, ticket, actorDeps, recordDeps } (vals ignored).
 * The signature is `resolved.actor.id` and nothing else; a session that cannot sign is refused by
 * the store's own NO_CREDENTIAL, and the caller sees that reason.
 */
async function recordAssessmentSignOff(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig.mode, tenantId: mig.tenantId || null, signOff: true };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: mig && mig.why ? mig.why : "off", written: 0 };

  const noteId = noteIdForTicket(ctx.ticket, "assessment");
  if (!noteId) return { ...base, ok: false, status: 422, error: "no_encounter", written: 0 };

  let resolved;
  try {
    resolved = await resolveClinicalActor(request, env, mig.tenantId, "record:write", ctx.actorDeps);
  } catch (e) {
    const status = e instanceof AuthError ? 401 : e instanceof PermissionError ? 403 : 502;
    return { ...base, ok: false, status, error: e instanceof AuthError ? "auth" : e instanceof PermissionError ? "permission" : "error", detail: String((e && e.message) || e), written: 0, noteId };
  }
  const svc = new RecordService({ repository: ctx.recordDeps.repository, pseudonym: ctx.recordDeps.pseudonym, tenant: resolved.tenant, actor: resolved.actor, role: resolved.role, roleSource: resolved.source });

  let current;
  try {
    current = await svc.get("ClinicalNote", noteId);
  } catch (e) {
    if (e instanceof GovernanceError) return { ...base, ok: false, status: 403, error: "governance", reasons: e.reasons.map((r) => r.code), noteId, actor: resolved.actor.id };
    return { ...base, ok: false, status: 502, error: "record_read_failed", detail: String((e && e.message) || e), written: 0, noteId };
  }
  // Nothing to sign: the note was never written here (the tenant turned this on after the save, or
  // the save was refused). Say so; do not mint an empty signed note.
  if (!current) return { ...base, ok: false, status: 422, error: "no_note_to_sign", noteId, actor: resolved.actor.id };
  if (current.signedBy) {
    return { ...base, ok: true, written: 0, skipped: "already_signed", noteId, version: current.version, signedBy: current.signedBy, actor: resolved.actor.id, role: resolved.role, roleSource: resolved.source };
  }

  const signed = signedNoteFrom(current, resolved.actor.id);
  try {
    const out = await svc.put(signed, { expectedVersion: current.version, idempotencyKey: ctx.idempotencyKey || null });
    return { ...base, ok: true, written: 1, noteId, version: out.record.version, signedBy: out.record.signedBy, replayed: out.replayed, actor: resolved.actor.id, role: resolved.role, roleSource: resolved.source };
  } catch (e) {
    if (e instanceof GovernanceError) return { ...base, ok: false, status: 403, error: "governance", reasons: e.reasons.map((r) => r.code), noteId, actor: resolved.actor.id };
    if (e instanceof VersionConflictError) return { ...base, ok: false, status: 409, error: "version_conflict", noteId, detail: e.detail };
    return { ...base, ok: false, status: 502, error: "record_write_failed", detail: String((e && e.message) || e), written: 0, noteId, actor: resolved.actor.id };
  }
}

/** This visit's saved assessment, to refill the form. Never throws. ctx: { migration, ticket, actorDeps, recordDeps } */
async function readAssessment(request, env, ctx) {
  const noteId = patientIdForTicket(ctx.ticket) && noteIdForTicket(ctx.ticket, "assessment");
  if (!noteId) return { ok: true, found: false, version: 0 };   // no hospital number: nothing can have been filed
  try {
    const r = await resolveClinicalActor(request, env, ctx.migration.tenantId, "record:read", ctx.actorDeps);
    const svc = new RecordService({ repository: ctx.recordDeps.repository, pseudonym: ctx.recordDeps.pseudonym, tenant: r.tenant, actor: r.actor, role: r.role, roleSource: r.source });
    const n = await svc.get("ClinicalNote", noteId);
    if (!n) return { ok: true, found: false, version: 0 };
    return { ok: true, found: true, version: n.version, vals: (n.sections && n.sections.raw) || {}, signedBy: n.signedBy || null, signedOn: n.signedBy ? (n.meta && n.meta.recordedAt) || null : null };
  } catch (e) {
    const status = e instanceof AuthError ? 401 : (e instanceof PermissionError || e instanceof GovernanceError) ? 403 : 502;
    return { ok: false, status, error: status === 502 ? "record_read_failed" : "forbidden" };
  }
}

/**
 * The SIGNED assessment's diagnoses onto the patient's problem list (migrate-problem.js), provisional, in the
 * doctor's own words. On sign-off and not on save: a draft diagnosis changes through a consult, and each
 * abandoned wording would stay on the list as an active problem. ctx as recordAssessmentSignOff.
 */
async function recordDiagnosesFromAssessment(request, env, ctx) {
  const note = await readAssessment(request, env, ctx);
  if (!note.ok || !note.signedBy) return { ok: note.ok, written: 0, skipped: "unsigned" };
  let written = 0;
  for (const display of diagnosesFrom(note.vals.provisional_diagnosis)) {
    const r = await recordProblem(request, env, { ...ctx, idempotencyKey: null, problem: { patientId: patientIdForTicket(ctx.ticket), encounterId: encounterIdForTicket(ctx.ticket), display } });
    if (r.ok) written += r.written;
  }
  return { ok: true, written };
}

export { assessmentMigration, sectionsFromAssessment, noteFromAssessment, signedNoteFrom, sameNoteContent, recordAssessment, recordAssessmentSignOff, readAssessment, recordDiagnosesFromAssessment, diagnosesFrom };
