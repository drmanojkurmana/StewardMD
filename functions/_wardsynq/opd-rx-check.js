/* functions/_wardsynq/opd-rx-check.js - the ward's order check, for an outpatient prescription.
 *
 * Outpatient prescribing sent only the drug's name to an advisory check, and the write went ahead whatever it found and
 * whether or not it ran. Now it is the SAME engine and the same record facts as ward order entry (migrate-emar.js
 * orderEntrySafety): dose, route, frequency, allergies, renal function and current medicines. The server asks it again
 * when the prescription is written, so a screen that skipped it changes nothing.
 *
 *   nothing found                      written, no question
 *   warnings                           shown, no reason asked
 *   a serious finding, or the check    a reason is needed; it is kept on the order with the prescriber's name
 *   could not run, or did not know
 *   the drug
 *   a dose above an absolute ceiling   refused, as on the ward
 *
 * WHERE THE CLINIC DIFFERS FROM THE WARD, and why:
 *   - no dose in mg: said as "not checked", with no reason asked. The form took no dose until now and a quantity ("10",
 *     "1 tab") is not one; a reason on every such prescription would teach everybody to type a dot.
 *   - the same medicine already on record: said, with no reason asked. An outpatient order has no end on the record, so
 *     every repeat of a long-term medicine finds its own last prescription. For the same reason a daily total summed with
 *     those older orders needs a reason rather than being refused.
 */
import { orderEntrySafety } from "./migrate-emar.js";
import { checkPrescriptionSafety } from "./rx-safety.js";
import { resolveClinicalActor } from "./actor.js";
import { RecordService } from "./service.js";
import { lookupComposition } from "./drug-lookup.js";
import { resolveComponents } from "../../wardsynq/wardsynq-safety.js";
import { patientIdForTicket, encounterIdForTicket, medicationOrderIdForTicket } from "./opd-identity.js";

const str = (v) => (v == null ? "" : String(v).trim());
const DOSE_TEXT = /^(\d+(?:\.\d+)?)\s*(ng|mcg|ug|µg|μg|mg|g|gm|ml|iu|units?)$/i;

/** PURE. "500 mg" to { value, unit }. Anything that is not plainly one amount and one unit is null, never guessed at. */
function doseFromText(text) {
  const m = DOSE_TEXT.exec(str(text));
  return m && Number(m[1]) > 0 ? { value: Number(m[1]), unit: m[2] } : null;
}

/** PURE. The ward's verdict in the shape the outpatient screen reads, with what this prescription needs before it is written. */
function shapeOpdVerdict(sf) {
  const said = (f) => ({ code: f.code, severity: f.severity || null, disposition: f.disposition, message: f.message, ...(f.ruleId ? { ruleId: f.ruleId } : {}), ...(f.allergyId ? { allergyId: f.allergyId } : {}) });
  const noDose = sf.overridables.filter((f) => f.code === "DOSE_UNPARSEABLE");
  const repeat = sf.overridables.filter((f) => f.code === "SAME_DRUG_ACTIVE");
  const hard = sf.hardStops.filter((f) => f.code !== "DOSE_ABSOLUTE_CEILING_CUMULATIVE");
  const serious = sf.blocks.filter((f) => !hard.includes(f) && !hard.some((h) => h.code === f.code && h.message === f.message)).concat(sf.overridables.filter((f) => !noDose.includes(f) && !repeat.includes(f)));
  return {
    unapproved: true, full: true, rulePackVersion: sf.rulePackVersion, unresolvedDrug: !!sf.unresolvedDrug, unresolvedActiveMeds: sf.unresolvedActiveMeds || [],
    findings: hard.concat(serious).map(said).concat(repeat.concat(sf.warnings).map((f) => ({ ...said(f), disposition: "warn" }))),
    coverage: noDose.map((f) => ({ code: f.code, message: "No dose in mg, mcg, g or mL was entered, so it was not compared with any dose limit." })).concat((sf.coverage || []).map((f) => ({ code: f.code, message: f.message }))),
    hardStop: hard.length > 0, needsReason: !hard.length && (serious.length > 0 || !!sf.unresolvedDrug),
    ...(sf.renal ? { renal: sf.renal } : {}), ...(sf.pregnancyLactation ? { pregnancyLactation: sf.pregnancyLactation } : {}),
  };
}

const notRun = (v) => ({ ...v, coverage: [], hardStop: false, needsReason: true });

/**
 * The check for one prescription draft. Never throws: a check that could not run says so and needs a reason.
 * ctx: { ticket, rx: { drugId, name, generic, route, frequency, doseText }, tenantId, rulePack, actorDeps, recordDeps, lactationWindowDays?, lookupDeps? }
 */
async function checkOpdPrescription(request, env, ctx) {
  const rx = ctx.rx || {}, name = str(rx.name) || str(rx.generic), patientId = patientIdForTicket(ctx.ticket);
  /* The narrow check first. It names WHICH part of the record could not be read, and says what the readable part holds. */
  const narrow = await checkPrescriptionSafety(request, env, { candidate: { drug: name, generic: str(rx.generic) }, patientId, tenantId: ctx.tenantId,
    actorDeps: ctx.actorDeps, recordDeps: ctx.recordDeps, rulePack: ctx.rulePack, lookupDeps: ctx.lookupDeps });
  if (!patientId || narrow.degraded || (narrow.notChecked || []).length) return notRun(narrow);
  try {
    const resolved = await resolveClinicalActor(request, env, ctx.tenantId, "record:write", ctx.actorDeps);
    const svc = new RecordService({ repository: ctx.recordDeps.repository, pseudonym: ctx.recordDeps.pseudonym, tenant: resolved.tenant, actor: resolved.actor, role: resolved.role, roleSource: resolved.source });
    const patient = await svc.get("Patient", patientId).catch(() => null);
    let code = str(rx.generic) || name;
    // The brand resolved through the drug database for the narrow check: the full one is given the same composition.
    if (!resolveComponents(code, ctx.rulePack).length) {
      const composition = await lookupComposition(name, env, ctx.lookupDeps);
      if (composition && resolveComponents(composition, ctx.rulePack).length) code = composition;
    }
    const sf = await orderEntrySafety(svc, ctx.rulePack, { id: medicationOrderIdForTicket(ctx.ticket, str(rx.drugId)), patientId, encounterId: encounterIdForTicket(ctx.ticket),
      drug: name, drugCode: code, dose: doseFromText(rx.doseText), route: str(rx.route) || null, frequency: str(rx.frequency) || null },
    [], { lactationWindowDays: ctx.lactationWindowDays, ageYears: ageYearsOf(patient) });
    if (!sf.checked) return notRun({ unapproved: true, rulePackVersion: null, unresolvedDrug: false, findings: [], degraded: true });
    return shapeOpdVerdict(sf);
  } catch (e) {
    return notRun({ unapproved: true, rulePackVersion: null, unresolvedDrug: false, findings: [], degraded: true });
  }
}

/* A completed age, so that an adult whose weight nobody took is not refused a tablet as an unweighed child would be. */
function ageYearsOf(p) {
  if (!p) return undefined;
  const born = p.dob && !/^0{4}/.test(p.dob) ? Date.parse(p.dob) : NaN;
  if (Number.isFinite(born)) return Math.floor((Date.now() - born) / (365.25 * 86400000));
  return typeof p.ageYears === "number" ? p.ageYears : undefined;
}

/** PURE. null when the prescription may be written, else the refusal. */
function opdRefusal(verdict, reason) {
  const v = verdict || { needsReason: true, degraded: true, findings: [] };
  const say = (v.findings || []).filter((f) => f.disposition !== "warn").map((f) => f.message).join(" ");
  if (v.hardStop) return { error: "safety_hard_stop", detail: `${say} Change the dose, the frequency or the medicine. Nothing was prescribed.` };
  if (!v.needsReason || str(reason)) return null;
  const ran = !v.degraded && !(v.notChecked || []).length;
  if (!ran) return { error: "safety_check_not_run", detail: "The allergy, interaction and dose checks could not run. Give a reason to prescribe without them, or try again. Nothing was prescribed." };
  return { error: "safety_reason_required", detail: `${say || "This medicine was not recognised, so no allergy or interaction check ran for it."} Give a reason to prescribe it. Nothing was prescribed.` };
}

/** PURE. What the prescriber was shown and answered, in the shape the ward keeps on an order (migrate-inpatient.js). */
function safetyAtOrderFrom(verdict, reason, by, at) {
  const v = verdict || {}, why = str(reason).slice(0, 500);
  if (!v.full) return { checked: false, code: v.degraded ? "SAFETY_CHECK_UNAVAILABLE" : "RECORD_PARTLY_UNREADABLE", checkedAt: at, continuedWithoutCheck: { reason: why, by, at } };
  return { checked: true, rulePackVersion: v.rulePackVersion, checkedAt: at, unresolvedDrug: v.unresolvedDrug, coverage: v.coverage,
    findings: v.findings.map((f) => ({ ...f, ...(why && f.disposition === "overridable" ? { overridden: true } : {}) })),
    ...(v.renal ? { renal: v.renal } : {}), ...(v.pregnancyLactation ? { pregnancyLactation: v.pregnancyLactation } : {}),
    ...(why && v.needsReason ? { reason: why, acknowledgedBy: by } : {}) };
}

export { doseFromText, shapeOpdVerdict, checkOpdPrescription, opdRefusal, safetyAtOrderFrom };
