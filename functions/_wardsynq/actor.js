/* functions/_wardsynq/actor.js — ONE authorization path from a request to a governed clinical actor.
 *
 * The hospital already has a role system: functions/_queue_roles.js, eighteen roles, each a list of
 * capabilities, granted per organisation in q_members and decided server-side by authorizeOrg().
 * The interop platform has a second, smaller one: connect_membership (owner / admin / clinician /
 * auditor). WardSynQ has a ladder (READ / SUGGEST / DRAFT / EXECUTE) that says how far an actor may
 * go, and, since today, a scope that says on what. This file joins them without adding a fourth.
 *
 *   request ──identity──▶ who (Firebase / Access / staff session)
 *           ──tenant────▶ the Connect tenant row (must exist; the record is keyed on it)
 *           ──role──────▶ OPD org role via authorizeOrg()  |  else Connect membership role
 *           ──grant─────▶ tier + read scope + write scope, DERIVED FROM THE ROLE'S CAPABILITIES
 *           ──actor─────▶ makeActor(), which clamps to the kind's ceiling as it always has
 *
 * THE MAPPING IS FROM CAPABILITIES, NOT FROM ROLE NAMES. The owner's non-negotiable in
 * _queue_roles.js is "a nurse may record VITALS but never treatment/prescriptions". That is already
 * encoded as EMR_VITALS without EMR_TREAT. Deriving the grant from those two capabilities means the
 * clinical record cannot disagree with the queue about what a nurse is, and a new role gets the
 * right grant by holding the right capabilities rather than by being added to a table here.
 *
 *   EMR_TREAT             EXECUTE   write every type          read every type       doctor, pg_faculty, pg_hod, admin
 *   EMR_VITALS (no TREAT) EXECUTE   write Observation(+Patient*) read every type (has EMR_VIEW)   nurse, intern, resident, pg_resident
 *   EMR_VIEW only         READ      write nothing (+Patient*)    read every type       supervisor, reception
 *   ORDER_READ only       READ      write nothing             read orders only      cashier, pharmacy
 *   none of these         no clinical actor at all: 403    hr, viewer, oncqis_*, academic_cell
 *
 * *QUEUE_ADD, added 2026-09-06. Its own docstring in _queue_roles.js already says what it is:
 * "register / walk-in a patient". A role that holds it may write a Patient EVEN IF it holds none of
 * the EMR capabilities above — which is exactly reception's case: EMR_VIEW alone would leave her at
 * READ, but registering a patient is a committed administrative fact, the same reasoning EMR_VITALS
 * already established for a nurse's vitals, so QUEUE_ADD raises the tier to EXECUTE and adds
 * "Patient" to the write scope, on top of whatever the EMR capabilities already granted. It changes
 * nothing else: a receptionist still cannot write an Observation or a note.
 *
 * A nurse gets EXECUTE and not DRAFT because a recorded blood pressure is a committed clinical fact,
 * not a proposal awaiting a signature. What keeps her off a prescription is scope, which is a
 * governance denial (SCOPE_DENIED), and what keeps her from signing anything is that she holds no
 * credential. Nothing here changes a clinical rule; the safety engine never sees this file.
 *
 * PRECEDENCE. When the tenant is linked to an OPD organisation and the person is a member of it,
 * the OPD role decides. That is the hospital's staff registry and it is where a nurse or a
 * receptionist exists at all; Connect membership has no such roles. Connect's `clinician` still
 * carries a doctor who uses the app against an integration-mode hospital with no OPD org. Connect's
 * owner / admin / auditor never reach the chart, as before.
 *
 * AI. A write that declares an AI origin, or whose entity says `aiDrafted: true`, is written by an
 * AI-KIND actor `ai:<name>`, capped at DRAFT by its kind, carrying `onBehalfOf` = the human whose
 * session it ran in, and holding no more write scope than that human holds. The doctor whose token
 * made the request is named as the delegate, never as the author.
 */

import { makeActor, KIND, TIER, can as actorCan } from "../../wardsynq/wardsynq-actors.js";
import { CAPS, ROLES, capsFor, isRole } from "../_queue_roles.js";
import { resolveTenant } from "../_connect/identity.js";
import { AuthError, PermissionError } from "../_connect/permission.js";
import { can as connectCan } from "../_connect/enterprise/rbac.js";

const RESOURCE_TYPES = Object.freeze([
  "Patient", "Encounter", "Condition", "AllergyIntolerance", "Observation",
  "MedicationOrder", "MedicationAdministration", "ServiceRequest", "DiagnosticReport",
  "CarePlan", "ClinicalNote",
]);
const ORDER_TYPES = Object.freeze(["MedicationOrder", "ServiceRequest"]);
/* What EMR_VITALS lets a nurse write: what she records about her own patients. ShiftHandover joined
 * Observation on 2026-09-07 with the nursing flowsheet, and it is a NARROW addition on purpose - a
 * handover is the nurse's own account of a shift, not a clinical document. Putting it in
 * ClinicalNote instead would have required widening this scope to cover every clinical document,
 * which would also have let a nurse author a discharge summary or an assessment. */
/* BreakGlassGrant joined them on 2026-09-07 with emergency access. Declaring an emergency is a
 * write of the DECLARATION, and EMR_VITALS is the lowest capability meaning "this person has
 * clinical business with patients" - which is exactly who may declare one. It grants no clinical
 * write whatsoever: the grant that gets written is read-only in what it confers, and a nurse who
 * breaks glass still cannot prescribe or diagnose. See break-glass.js. */
/* MedicationReconciliation joined them the same day. TAKING a medicines history is ward-staff work -
 * a nurse or a pharmacist sits with the patient and writes down what they take - and that is what
 * this write is. DECIDING what happens to each medicine is prescribing-adjacent and is gated
 * separately at emr.treat on the route, so this grant lets a nurse record the history and not
 * decide its fate. */
/* SpecimenCollection joined on 2026-09-07: taking a sample is nursing work, the same authority as
 * recording a vital. It records that a sample was TAKEN and never what it showed - the result is the
 * laboratory's own authority, so this grants nothing towards one. */
/* DeviceAssociation joined 2026-09-08 (Task 2.2, ICU): scanning a patient's wristband and a
 * monitor's asset tag onto each other is a bedside act, the same authority as recording a vital -
 * not a device-inventory decision, which would belong somewhere administrative instead. */
/* BloodLossRecord joined 2026-09-08 (Task 2.4): weighing swabs and drapes (or estimating, when that
 * is all that's possible) is the midwife's own bedside quantification, the same authority as
 * charting fluid balance - not a diagnosis, and not gated behind emr.treat the way starting the PPH
 * bundle itself is. */
const VITALS_TYPES = Object.freeze(["Observation", "ShiftHandover", "BreakGlassGrant", "MedicationReconciliation", "PatientConsent", "CarePlan", "RiskAssessment", "SpecimenCollection", "WoundAssessment", "ClinicalRead", "DeviceAssociation", "BloodLossRecord",
  // TASK 6.14: PatientTag - assigning/replacing/ending a wristband is the same bedside act as
  // DeviceAssociation, above, and the same capability governs both.
  "PatientTag",
  // FormResponse: a completed hospital form (triage, nursing assessment, checklist) - documentation the
  // nurse records at the bedside, answered against a form the hospital published for their role.
  "FormResponse",
  // The nursing command center (nursing.js), 2026-09-13: assigning a nurse to a patient, the shift's tasks and the
  // observation frequency are the ward's own nursing workflow, the same authority as charting the vitals they schedule.
  "NurseAssignment", "NursingTask", "ObservationFrequency",
  // IcuRecord (icu-care.js): a blood gas, ventilator setting, RASS or round checklist charted at an
  // ICU bedside is the same act as charting a vital sign, by the same nurse.
  "IcuRecord",
  // SurveillanceAcknowledgement (surveillance.js): acknowledging a computed signal with a note is a bedside
  // act by whoever is looking after the patient, not a prescribing decision.
  "SurveillanceAcknowledgement",
  // Immunization (immunization.js), 2026-09-14: giving a vaccine and charting it is ward nursing work, the same
  // bedside act as a medicine round's record; a doctor holds it through EMR_TREAT's unrestricted scope.
  "Immunization",
  // ApgarScore (migrate-maternity.js), 2026-09-16: scoring a newborn at 1, 5 and 10 minutes is the midwife's or
  // nurse's own bedside observation at the delivery, the same act as charting a vital sign; a doctor holds it too.
  "ApgarScore",
  // AdmissionTimes (admission-times.js), 2026-09-17: writing down when the patient reached the ward bed is the receiving
  // nurse's own bedside act. Marking the initial assessment is emr.treat, gated on its route.
  "AdmissionTimes",
  // The dialysis unit (dialysis.js), 2026-09-17: a haemodialysis session's weights, pressures and ultrafiltration, the
  // dialyzer reuse log and the patient's serology group are charted by the dialysis nurse at the machine, the same
  // bedside act as a vital sign; a doctor holds them through EMR_TREAT.
  "DialysisSession", "DialyzerEvent", "DialysisSerology"]);
const PATIENT_TYPE = "Patient";
// Added 2026-09-06 (the Encounter migration), alongside PATIENT_TYPE and for the identical reason:
// checking a patient in for today's visit is the SAME administrative act QUEUE_ADD already covers
// for registering them at all. See below.
const ENCOUNTER_TYPE = "Encounter";
// The bedside record, granted only by CAPS.MED_ADMINISTER (see grantForCaps).
const ADMINISTRATION_TYPE = "MedicationAdministration";

/**
 * PURE. From a capability list to a clinical grant, or null when the role has no business with the
 * chart. `null` scope means every type; `[]` means none.
 * @returns {{tier: string, read: string[]|null, write: string[]|null, basis: string} | null}
 */
function grantForCaps(caps) {
  const has = (c) => Array.isArray(caps) && caps.includes(c);
  /* Category allow-lists are unioned exactly as the type lists are, and for the same reason: adding
   * a capability must never narrow what a role could already do. A doctor who is also on the lab
   * rota holds EMR_TREAT, whose write scope is unconstrained, and the tail of this function drops
   * every category constraint in that case - an unconstrained scope cannot be partly constrained. */
  const mergeCats = (a, b) => {
    if (!b) return a;
    const out = { ...(a || {}) };
    for (const k of Object.keys(b)) out[k] = [...new Set([...(out[k] || []), ...b[k]])];
    return out;
  };
  let grant = null;
  if (has(CAPS.EMR_TREAT)) grant = { tier: TIER.EXECUTE, read: null, write: null, basis: CAPS.EMR_TREAT };
  else if (has(CAPS.EMR_VITALS)) {
    /* A nurse charts vital signs and fluid. She does not issue laboratory results, and before this
     * constraint existed the type-level scope let her: `Observation` is one resource type carrying
     * four unrelated clinical meanings, and the critical-value loop believes anything categorised
     * `laboratory`. */
    /* "device" joined 2026-09-08 (Task 2.2, ICU): a device reading reaches the chart through
     * migrate-device.js's rehydrated DeviceGateway, called by the SAME nurse action as charting a
     * vital - scanning a wristband and an asset tag onto each other. Without this category a device
     * observation is refused by the exact CATEGORY_DENIED rule this comment already describes. */
    /* "labour" joined 2026-09-08 (Task 2.4): a partogram's raw data - cervical dilation, contraction
     * frequency, fetal heart rate, a stated labour status - is the midwife's own bedside charting,
     * the same authority as a vital sign, through migrate-maternity.js's recordLabourObservation(). */
    /* "neonatal" joined 2026-09-08 (Task 2.5): respiratory-support/device-settings readings on a
     * NICU cot are the same bedside charting act, through migrate-pediatrics.js's
     * recordNeonatalObservation(). */
    grant = {
      tier: TIER.EXECUTE, read: has(CAPS.EMR_VIEW) ? null : [...VITALS_TYPES], write: [...VITALS_TYPES],
      writeCategories: { Observation: ["vital-signs", "fluid-balance", "device", "labour", "neonatal"] },
      basis: CAPS.EMR_VITALS,
    };
  }
  else if (has(CAPS.EMR_VIEW)) grant = { tier: TIER.READ, read: null, write: [], basis: CAPS.EMR_VIEW };
  else if (has(CAPS.ORDER_READ)) grant = { tier: TIER.READ, read: [...ORDER_TYPES], write: [], basis: CAPS.ORDER_READ };

  if (has(CAPS.QUEUE_ADD)) {
    // Registering a patient is a committed identity fact, not a clinical draft — see the module
    // header. Opening the visit record for today's check-in (functions/_wardsynq/migrate-encounter.js)
    // is the SAME kind of fact, added here 2026-09-06 rather than a second reason invented for it.
    // Union, never narrow: this only ever ADDS these two types to whatever write scope the EMR
    // capabilities already produced, and only ever RAISES the tier. Every role holding QUEUE_STATUS
    // (closing a visit) already holds QUEUE_ADD too, so no separate grant is needed for close.
    /* Appointment and PatientLink joined them on 2026-09-07. Booking a patient in, and resolving two
     * records that turned out to be one person, are the SAME administrative act as registering them
     * in the first place - the front desk's work, not a clinical decision. An AppointmentRequest is
     * NOT here: promising that a patient needs to be seen again is clinical, and it is granted by
     * EMR_TREAT, which carries unrestricted write. */
    // Blackout joined 2026-09-09 (TASK 4.5): blocking a clinician's diary or a resource for a period
    // is the SAME administrative scheduling act as booking or cancelling one, not a clinical decision.
    /* RelatedPerson joined 2026-09-13. Recording who to ring is the front desk's work and the same
     * administrative act as registering the patient - it is not a clinical decision and asking a
     * doctor to enter a telephone number is how the field stays empty. It grants nothing clinical:
     * a receptionist still cannot write an observation or a note. */
    /* TransferRequest joined 2026-09-16 (transfer-request.js): answering a transfer request, assigning the bed and
     * moving the patient are the same bed-management acts /ward/transfer already grants here; asking is emr.treat. */
    const added = [PATIENT_TYPE, ENCOUNTER_TYPE, "Appointment", "PatientLink", "PrescriptionTransmission", "AdmissionRequest", "ResourceBooking", "Blackout", "RelatedPerson",
      // PrivacyAcknowledgement joined 2026-09-16 (DPDP Act 2023 s5): handing a patient the privacy notice at
      // registration and recording that they received it is the same front-desk act as registering them.
      "PrivacyAcknowledgement", "TransferRequest",
      /* TheatreSession and DiagnosticVisit joined 2026-09-17 (theatre.js, access-times.js): giving a theatre's afternoon to a
       * unit and releasing it is the same scheduling act as booking the theatre (ResourceBooking, above); writing down that a
       * patient reached the diagnostics counter and when the test began is the same desk act as checking them in. */
      "TheatreSession", "DiagnosticVisit"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: null, write: added, basis: CAPS.QUEUE_ADD };
    else grant = {
      tier: TIER.EXECUTE, read: grant.read,
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      // Carried, not dropped. A union branch that rebuilt the grant without this would silently
      // remove the category constraint the earlier branch established - widening by omission.
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.QUEUE_ADD,
    };
  }

  if (has(CAPS.LAB_RESULT)) {
    /* The laboratory, 2026-09-07. It reads the requests it is working from and writes the results:
     * the Observations that carry the values and the DiagnosticReport that releases them.
     *
     * THE RESIDUAL THIS COMMENT USED TO DESCRIBE IS CLOSED. Write scope was by resource TYPE alone,
     * and a laboratory result and a nurse's blood pressure are both Observations, so this grant let
     * a lab actor write a vital sign through the raw record API - which the eMAR then believes when
     * it checks a weight-based dose. The store now takes a per-type category allow-list, and this
     * grant carries one: laboratory, and nothing else. The route stamping category "laboratory" is
     * still asserted by its own test; it is no longer the only thing standing there. */
    /* SpecimenCollection is on both lists as of 2026-09-07: the laboratory is the half of the journey
     * that RECEIVES the sample, and a lab that cannot record "we have it" leaves every tube reading
     * as still in a nurse's pocket. It writes the specimen's arrival, never its collection. */
    /* AllergyIntolerance and ImagingProtocol joined on 2026-09-08 with radiology protocolling.
     * Deciding to give intravenous contrast is the point where an imaging request becomes a drug
     * administration, and it cannot be made safely without seeing a previous contrast reaction - so
     * the read is required for the check to be honest rather than decorative. The write is the
     * protocol itself and nothing else: this grant still reaches no prescription, no administration
     * and no diagnosis. */
    /* Patient joined 2026-09-12, for the bench worklist and for nothing else.
     *
     * The laboratory could read the REQUEST but never who it belonged to, so every row of its own
     * worklist read "opd-pat-smd-demo-00020" - an identifier that cannot be checked against a tube,
     * a form or a wristband, which is the one check the whole specimen subsystem exists to make.
     * The imaging worklist settled this exact question already and is gated emr.view for exactly
     * this reason: "a worklist with no identity on it is worse than no worklist".
     *
     * This is READ on Patient, which is name, identifiers, date of birth and sex. It is emphatically
     * NOT emr.view: that was tried on the lab role first and reverted the same day, because it also
     * opens the discharge summary and the ward's critical-results list, and
     * wardsynq-inpatient-emar.test.mjs rightly asserts 403 on both. The grant below still reaches no
     * Encounter, no Condition, no MedicationOrder, no note and no diagnosis. A laboratory still
     * cannot read the chart; it can now name the sample in front of it. */
    /* CriticalResultLoop joined 2026-09-14, and it is a SAFETY FIX. Releasing a result now opens the
     * critical-result loop straight away on the server, and the laboratory is who releases results - but
     * this grant could not write a CriticalResultLoop, so a potassium of 7.2 released by the lab was saved,
     * the loop was refused, and no critical alert opened. The lab may now write the loop its own result
     * opens, and read it back to avoid opening it twice. This does NOT open the ward's critical-results
     * LIST to the laboratory: that route is gated by capability at the door, which is unchanged. */
    /* StockMovement joined 2026-09-16: the laboratory's reagents and consumables are counted on the same stock
     * ledger as the pharmacy's (stock.js), at the Laboratory location. It names no patient. The router lets
     * lab.result reach the stock routes only for that one location. */
    const canRead = ["Patient", "ServiceRequest", "Observation", "DiagnosticReport", "SpecimenCollection", "AllergyIntolerance", "ImagingProtocol", "CriticalResultLoop", "StockMovement"];
    const canWrite = ["Observation", "DiagnosticReport", "SpecimenCollection", "ImagingProtocol", "CriticalResultLoop", "StockMovement"];
    const cats = { Observation: ["laboratory"] };
    if (!grant) grant = { tier: TIER.EXECUTE, read: canRead, write: canWrite, writeCategories: cats, basis: CAPS.LAB_RESULT };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...canRead])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...canWrite])],
      writeCategories: mergeCats(grant.writeCategories, cats),
      basis: grant.basis + "+" + CAPS.LAB_RESULT,
    };
  }

  if (has(CAPS.ORDER_VERIFY)) {
    /* Pharmacy verification, 2026-09-07. The narrow grant this file's own comment (and the note in
     * api/queue/[[path]].js) said the problem wanted, rather than the two wrong answers available
     * before it existed:
     *
     *   - MED_ADMINISTER would have let pharmacy write MedicationAdministration, and a role that can
     *     write that can post a fabricated "administered" row through the raw record API without
     *     ever going near a bedside.
     *   - EMR_VIEW would have handed the pharmacy role the WHOLE chart to solve a problem that needs
     *     four resource types.
     *
     * So: read exactly what verifying a medicine against a patient requires - the orders, the
     * allergies, the observations that carry renal function and drug levels, and the problem list
     * that says why - and write ONLY the verification itself. It is a union, so it can never narrow
     * what a role already had. */
    // MedicationVerification is on BOTH lists: a verifier who cannot read back what was already
    // verified cannot see their own queue, and would re-check every order on every shift.
    /* MedicationDispense joined the write list on 2026-09-07, and MedicationAdministration
     * deliberately did NOT. Issuing stock to a ward is the pharmacy's own act and gets its own
     * resource; recording that a patient was given a dose is the nurse's, at a bedside. A role that
     * could write both could post a fabricated administration through the raw record API without
     * going near a patient. */
    const canRead = ["MedicationOrder", "ServiceRequest", "AllergyIntolerance", "Observation", "Condition", "MedicationAdministration", "CriticalResultLoop", "MedicationVerification", "MedicationDispense"];
    const canWrite = ["MedicationVerification", "MedicationDispense"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: canRead, write: canWrite, basis: CAPS.ORDER_VERIFY };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...canRead])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...canWrite])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.ORDER_VERIFY,
    };
  }

  if (has(CAPS.ORDER_DISPENSE)) {
    /* Stock control, 2026-09-08. Its own capability - "hand medicines to the patient + mark the
     * order dispensed" - rather than folded into ORDER_VERIFY, because counting the shelf is the
     * dispensing side of pharmacy and not the checking side, and a site that separates the two
     * should be able to.
     *
     * ONE TYPE, AND IT IS NOT CLINICAL. A StockMovement says a box arrived, was destroyed or was
     * recounted. It names no patient and this grant confers nothing towards one: MedicationDispense
     * is granted by ORDER_VERIFY above and is a supply fact against an ORDER, which is a different
     * thing that a different check governs. Reading MedicationDispense is how the level subtracts
     * what was issued, and pharmacy already holds that read. */
    /* PurchaseOrder, Vendor and Verification joined 2026-09-13. Purchasing sits on this capability at
     * the router, but the record grant never followed, so a pharmacist's "Raise" and "Ask for approval"
     * were refused (SCOPE_DENIED) and only an admin could ever order stock. Verification is written
     * only through the approval routes (the raw door refuses it), and deciding one still needs emr.treat. */
    const added = ["StockMovement", "PurchaseOrder", "Vendor", "Verification"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: added, write: added, basis: CAPS.ORDER_DISPENSE };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...added])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.ORDER_DISPENSE,
    };
  }

  /* An NDPS inspector or auditor (legal review 2026-09-17, F.4.10): the controlled-drug registers are read from the stock
   * ledger as the signed-in person, so the read-only door reads the four ledger types and writes nothing. */
  if (has(CAPS.REGISTER_NDPS_READ)) {
    const ledger = ["StockMovement", "MedicationDispense", "MedicationAdministration", "MedicationOrder"];
    if (!grant) grant = { tier: TIER.READ, read: ledger, write: [], basis: CAPS.REGISTER_NDPS_READ };
    else grant = { ...grant, read: grant.read === null ? null : [...new Set([...grant.read, ...ledger])], basis: grant.basis + "+" + CAPS.REGISTER_NDPS_READ };
  }

  if (has(CAPS.MED_ADMINISTER)) {
    /* The bedside authority, added 2026-09-07 with the inpatient eMAR, in the same union shape as
     * QUEUE_ADD above and for the same reason: it only ever ADDS one type and only ever RAISES the
     * tier, so it cannot quietly widen or narrow what a role could already do.
     *
     * It grants MedicationAdministration and nothing else. That is the whole separation: a nurse
     * holding this can record that a dose was given, and still cannot write the MedicationOrder it
     * was given against - that needs EMR_TREAT. Order and administration stay two resources written
     * by two authorities, which is what makes "someone ordered it" and "someone gave it" different
     * claims in the record. */
    /* InfusionRate joins the bedside authority: charting what a pump is doing is the same act as
     * recording that a dose was given, by the same nurse, at the same bedside. It grants nothing
     * towards the ORDER - changing a rate is not re-prescribing. */
    const added = [ADMINISTRATION_TYPE, "InfusionRate"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: [...ORDER_TYPES, ADMINISTRATION_TYPE], write: added, basis: CAPS.MED_ADMINISTER };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...ORDER_TYPES, ADMINISTRATION_TYPE])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.MED_ADMINISTER,
    };
  }
  if (has(CAPS.BILLING_CHARGE) || has(CAPS.BILLING_VIEW)) {
    /* Billing, 2026-09-08. The grant IS the safety property that wardsynq-billing.js is built on.
     *
     * Its central rule is that the clinical record is the source and billing never writes to it -
     * a charge whose diagnosis appears nowhere in the chart is refused, because the cheapest way to
     * clear a queried code is to add the diagnosis. That rule is worth nothing as a promise in a
     * module header. Here it is structural: a coder holding BILLING_CHARGE and no EMR capability may
     * write Claim and PreAuthorisation and NOTHING ELSE, so the record service refuses the write
     * that would justify the charge. Removing the boundary means deliberately widening this list.
     *
     * READ IS THE PROBLEM LIST AND NOTHING MORE. Coding asks one question - is this diagnosis
     * written down - and answering it does not need the notes, the results or the drug chart. A
     * coder handed EMR_VIEW to solve this would have been given the whole chart for one question,
     * which is the same mistake ORDER_VERIFY above exists to avoid.
     *
     * BILLING_VIEW reads and writes nothing: the cashier sees the claims, and cannot code one. */
    /* CHARGE CAPTURE (2026-09-08) adds four types to the READ list and NOTHING to the write list,
     * which is the whole point. Billing what happened requires knowing what happened: the doses
     * given, the reports released, the samples taken and the medicine issued. Billing from ORDERS
     * instead would need none of this and would bill for doses the patient refused and tests nobody
     * performed - the patient receives that bill and has to argue with it.
     *
     * It is a real widening and is named as one: MedicationAdministration tells a coder every drug
     * a patient received. It is what charge capture IS, it is what a coder in any hospital sees, and
     * the containment is that the write scope below did not move. A site wanting tighter separation
     * should hold BILLING_CHARGE for coders and leave the cashier on BILLING_VIEW. */
    /* Encounter joined 2026-09-15 (LT-30): a bed day is billed from the stay itself, its dates and the
     * ward each day was on. It is the admission record a billing desk already works from, and the
     * write scope below still does not move. */
    // AmbulanceTrip joined 2026-09-16: a completed ambulance trip is charged like any other thing that happened.
    const CAPTURE_TYPES = ["MedicationAdministration", "DiagnosticReport", "SpecimenCollection", "MedicationDispense", "Encounter", "AmbulanceTrip"];
    // Invoice joined 2026-09-09 (TASK 4.6): the ledger charge-capture.js's priced proposal becomes
    // once a person raises it. Read for BOTH billing.view and billing.charge - a cashier reading a
    // balance is not a coding act, it is the whole reason billing.view exists (see the Cashier task
    // this grant is written to anticipate, TASK 4.7). Write is billing.charge only: raising an
    // invoice and posting a payment against it is the SAME financial-record authority as coding a
    // claim, not a clinical one.
    // CoverageEligibilityCheck joined 2026-09-16 (NHCX, nhcx.js): asking a payer whether a policy is in force is
    // the same financial authority as a pre-authorisation, and it is not a clinical fact.
    // PackageAssignment joined 2026-09-16 (packages.js): which package a stay is billed on is the same authority as the bill.
    // StayPayer joined 2026-09-17 (stay-payer.js, gst-parties): who settles a stay's bill is the same authority as the bill.
    // OpeningBalance joined 2026-10-04 (opening-balance.js): the old system's balance carried onto a stay is a bill line.
    const canRead = has(CAPS.BILLING_CHARGE)
      ? ["Condition", "Claim", "PreAuthorisation", "Invoice", "CostEstimate", ...CAPTURE_TYPES, "CoverageEligibilityCheck", "PackageAssignment", "StayPayer", "OpeningBalance"]
      : ["Claim", "PreAuthorisation", "Invoice", "CostEstimate", "CoverageEligibilityCheck", "PackageAssignment", "StayPayer", "OpeningBalance"];
    const canWrite = has(CAPS.BILLING_CHARGE) ? ["Claim", "PreAuthorisation", "Invoice", "CostEstimate", "CoverageEligibilityCheck", "PackageAssignment", "StayPayer", "OpeningBalance"] : [];
    if (!grant) grant = { tier: canWrite.length ? TIER.EXECUTE : TIER.READ, read: canRead, write: canWrite, basis: has(CAPS.BILLING_CHARGE) ? CAPS.BILLING_CHARGE : CAPS.BILLING_VIEW };
    else grant = {
      // Raised, never lowered - the same union rule as every branch above. A cashier who also holds
      // EMR_VIEW lands on TIER.READ, and leaving her there would have given her a write scope she
      // could not use: the list would read as a grant and behave as a refusal.
      tier: canWrite.length ? TIER.EXECUTE : grant.tier,
      read: grant.read === null ? null : [...new Set([...grant.read, ...canRead])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...canWrite])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + (has(CAPS.BILLING_CHARGE) ? CAPS.BILLING_CHARGE : CAPS.BILLING_VIEW),
    };
  }

  /* TASK 4.9 (HIM/ROI), 2026-09-09, NARROWED by TASK 4.13, 2026-09-09. staff.admin was considered
   * and rejected then, for the same reason it is still rejected: `hr` holds staff.admin and this
   * file's own test suite guarantees "HR: a hospital member with no business on the chart" -
   * widening staff.admin here would silently break that guarantee for a capability whose job is
   * staff->role management, not records custody. HIM_ROI is a NEW, narrow capability instead,
   * granted to nobody by default and to the new `him` role alone (functions/_queue_roles.js) - `hr`
   * does not hold it and gains nothing from this branch.
   *
   * WRITE IS ROIRequest ONLY. A HIM officer decides and records a release; this grant confers no
   * power to write a clinical note, an order or anything else - releasing a record is not treating
   * a patient. READ comes from the SAME role also holding EMR_VIEW (see the `him` role definition) -
   * this branch does not itself widen read, because "may release records" and "may read the chart
   * to decide what to release" are two different authorities the role composes explicitly, not one
   * this branch assumes. The route-level gate (functions/api/queue/[[path]].js) still requires
   * staff.admin OR him.roi as an alternative org-authorization check, so both layers must agree. */
  if (has(CAPS.HIM_ROI)) {
    const added = ["ROIRequest"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: added, write: added, basis: CAPS.HIM_ROI };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...added])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.HIM_ROI,
    };
  }

  /* TASK 4.13. migrate-transfusion.js's own header states this exact gap: "role separation between
   * blood-bank crossmatch/issue authority and ward-side bedside/administration authority is NOT
   * implemented... every route is gated on the same emr.treat capability every other clinical-
   * commitment resource uses." TRANSFUSION_ISSUE is that separation - a narrow authority over
   * TransfusionEpisode alone, plus enough read (Patient, Encounter) to identify whose episode it is,
   * granted to the new `blood_bank` role. EMR_TREAT still reaches TransfusionEpisode too (it is
   * unrestricted, unchanged) - this is an ALTERNATIVE authority for a role that should hold nothing
   * else clinical, never a narrowing of what a doctor can already do. */
  if (has(CAPS.TRANSFUSION_ISSUE)) {
    /* The blood bank's own registers joined 2026-09-16 (blood-bank.js): donors, their screening, the donation, the
     * mandatory tests, the units separated from it and what happened to each. None names a patient. The sample
     * register and a reactive donor's confidential notification joined 2026-09-17 (legal opinion G.5.5, G.5.8). */
    const added = ["TransfusionEpisode", "BloodDonor", "DonorScreening", "BloodDonation", "BloodTestResult", "BloodUnit", "BloodUnitEvent", "BloodSample", "DonorNotification"];
    const canRead = [...added, "Patient", "Encounter"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: canRead, write: added, basis: CAPS.TRANSFUSION_ISSUE };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...canRead])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.TRANSFUSION_ISSUE,
    };
  }

  /* Owner decision 2026-10-04. TRANSFUSION_ADMINISTER is the ward nurse's bedside part of a transfusion: the
   * two-person check, start, observations, a reaction stop and completion. Which of those steps a request may take
   * is decided at the route (functions/api/queue/[[path]].js); this grant only lets the episode be written, and the
   * raw record door refuses TransfusionEpisode (functions/api/wardsynq/[[path]].js ROUTE_GOVERNED), so a nurse
   * cannot write a crossmatch or an issue through it. Patient is read to compare the scanned wristband. */
  if (has(CAPS.TRANSFUSION_ADMINISTER)) {
    const added = ["TransfusionEpisode"];
    const canRead = [...added, "Patient", "Encounter"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: canRead, write: added, basis: CAPS.TRANSFUSION_ADMINISTER };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...canRead])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.TRANSFUSION_ADMINISTER,
    };
  }

  /* TASK 4.15. Declaring/deactivating EmergencyActivation is its own narrow authority - see
   * emergency-mode.js's own header for why this grants nothing beyond the declaration record
   * itself: EMERGENCY_DECLARE is a governance capability, not a clinical one, and reading/writing
   * this ONE type is all it ever confers. Admin already holds EMR_TREAT (unrestricted) so this adds
   * nothing new for that role in practice - it exists for a site that wants to grant emergency
   * declaration WITHOUT full clinical treat authority, the same reasoning TRANSFUSION_ISSUE/HIM_ROI
   * already establish. */
  if (has(CAPS.EMERGENCY_DECLARE)) {
    const added = ["EmergencyActivation"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: added, write: added, basis: CAPS.EMERGENCY_DECLARE };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...added])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.EMERGENCY_DECLARE,
    };
  }

  /* TASK 5.14. Filing (INCIDENT_REPORT) and investigating (INCIDENT_INVESTIGATE) are DISTINCT
   * capabilities in _queue_roles.js - see incidents.js's own header for why - but both resolve to
   * the SAME resource-type scope here: which lifecycle action a request may actually perform
   * (report vs triage/RCA/CAPA/close) is enforced at the route, exactly as EMERGENCY_DECLARE's
   * declare/deactivate both resolve to one EmergencyActivation scope above. A role holding either
   * capability can read and write IncidentReport; a role holding neither cannot reach it at all. */
  /* AdverseDrugReaction joined 2026-09-17 (quality-registers.js): a suspected ADR report on the PvPI form is filed by
   * any healthcare professional (PvPI: "All healthcare professionals ... can report"), the same broad authority as an
   * incident report. It is a report ABOUT a medicine, never a diagnosis written to the chart. */
  if (has(CAPS.INCIDENT_REPORT) || has(CAPS.INCIDENT_INVESTIGATE)) {
    const added = ["IncidentReport", "AdverseDrugReaction"];
    const basis = has(CAPS.INCIDENT_INVESTIGATE) ? CAPS.INCIDENT_INVESTIGATE : CAPS.INCIDENT_REPORT;
    if (!grant) grant = { tier: TIER.EXECUTE, read: added, write: added, basis };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...added])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + basis,
    };
  }

  /* DPDP Act 2023, 2026-09-16 (dpdp.js). The Data Protection Officer's records: the notice, the
   * acknowledgements, the data principal requests and the breach register. PatientConsent, because an
   * erasure request is honoured by withdrawing the consents that are not needed for treatment, and
   * Patient, because it removes the identifiers a patient chose to give (ABHA) from the current record.
   * Nothing clinical: this grant cannot write a note, an order or a result.
   * LegalHold joined 2026-09-17 (retention.js): the DPO places a hold that stops erasure and destruction. */
  if (has(CAPS.DPDP_MANAGE)) {
    const added = ["PrivacyNotice", "PrivacyAcknowledgement", "DataPrincipalRequest", "DataBreach", "PatientConsent", "Patient", "LegalHold"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: added, write: added, basis: CAPS.DPDP_MANAGE };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...added])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.DPDP_MANAGE,
    };
  }

  /* Legal holds, 2026-09-17 (retention.js, legal opinion H.4.4). The medical records officer (register.records) places a
   * hold and is the only one who lifts it. LegalHold alone: records custody is not treating anyone. */
  if (has(CAPS.REGISTER_RECORDS)) {
    const added = ["LegalHold"];
    if (!grant) grant = { tier: TIER.EXECUTE, read: added, write: added, basis: CAPS.REGISTER_RECORDS };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...added])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + CAPS.REGISTER_RECORDS,
    };
  }

  /* General stores and biomedical assets, 2026-09-16 (stores.js, assets.js). Four narrow authorities, each over
   * operational records that name no patient, in the same union shape as every branch above. Who may do WHICH act
   * (approve an indent for this department, issue it, close a job card) is decided at the route and in the module;
   * the type lists here only keep each authority out of the others' records - the ward that raises an indent cannot
   * write its approval, and the store that issues it cannot approve it. */
  const widen = (read, write, basis) => {
    if (!grant) { grant = { tier: TIER.EXECUTE, read, write, basis }; return; }
    grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...read])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...write])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + basis,
    };
  };
  // EmergencyStockOut joined 2026-09-17 (quality-registers.js): the ward or pharmacy that finds an emergency medicine
  // missing writes it down (NABH PSQ 3c #26), the same floor-level act as reporting broken equipment.
  if (has(CAPS.DEPT_REQUEST)) {
    const w = ["Indent", "IndentReceipt", "JobCard", "EmergencyStockOut"];
    widen([...w, "IndentDecision", "IndentClosure", "StoreItem", "StoreLocation", "StockMovement", "Asset", "AssetEvent", "JobCardEvent"], w, CAPS.DEPT_REQUEST);
  }
  if (has(CAPS.INDENT_APPROVE)) {
    const w = ["IndentDecision"];
    widen([...w, "Indent", "IndentReceipt", "IndentClosure", "StoreItem", "StoreLocation", "StockMovement"], w, CAPS.INDENT_APPROVE);
  }
  if (has(CAPS.STORES_MANAGE)) {
    const w = ["StoreItem", "StoreLocation", "StockMovement", "IndentClosure", "PurchaseOrder", "Vendor", "Verification"];
    widen([...w, "Indent", "IndentDecision", "IndentReceipt"], w, CAPS.STORES_MANAGE);
  }
  if (has(CAPS.ASSET_MANAGE)) {
    const w = ["Asset", "AssetEvent", "MaintenanceSchedule", "JobCard", "JobCardEvent", "StockMovement"];
    widen([...w, "StoreItem", "StoreLocation"], w, CAPS.ASSET_MANAGE);
  }

  /* Infection control and quality, 2026-09-17 (infection-control.js, quality-registers.js). The infection control nurse
   * writes the HAI case and the surgical prophylaxis review and reads exactly what checking them needs: the lines, the
   * theatre case, the doses given and the cultures. The quality team writes its audits and drills and reads the ADR and
   * stock-out registers it reviews. Neither writes anything a patient is treated from. */
  if (has(CAPS.INFECTION_CONTROL)) {
    const w = ["HaiCase", "SurgicalProphylaxis"];
    widen([...w, "Patient", "Encounter", "LineRecord", "SurgicalCase", "MedicationAdministration", "AnesthesiaRecord", "DiagnosticReport"], w, CAPS.INFECTION_CONTROL);
  }
  if (has(CAPS.QUALITY_AUDIT)) {
    const w = ["QualityAuditTemplate", "QualityAudit", "MockDrill"];
    widen([...w, "AdverseDrugReaction", "EmergencyStockOut", "Encounter"], w, CAPS.QUALITY_AUDIT);
  }

  /* Hospital support services, 2026-09-16. The same union shape as every branch above: each capability
   * ADDS its own types and only ever raises the tier. What each reads is what the job needs and no more:
   * the kitchen reads the name, the bed, the diet and the allergies (a tray is labelled and checked
   * against them), never the notes; CSSD reads the theatre case a set is issued to, never the patient;
   * housekeeping reads nothing but its own tasks (a bed and a ward, no patient); transport and the
   * mortuary read the patient and the stay they move or receive. */
  const DIET_READ = ["Patient", "Encounter", "AllergyIntolerance", "DietOrder", "MealRound"];
  const SUPPORT = [
    [CAPS.DIET_ORDER, DIET_READ, ["DietOrder"]],
    [CAPS.DIET_KITCHEN, DIET_READ, ["MealRound"]],
    [CAPS.CSSD_PROCESS, ["InstrumentSet", "SterilizerLoad", "CssdCycle", "SurgicalCase"], ["InstrumentSet", "SterilizerLoad", "CssdCycle"]],
    [CAPS.HOUSEKEEPING_TASK, ["HousekeepingTask"], ["HousekeepingTask"]],
    [CAPS.HOUSEKEEPING_INSPECT, ["HousekeepingTask"], ["HousekeepingTask"]],
    [CAPS.TRANSPORT_DISPATCH, ["AmbulanceVehicle", "AmbulanceTrip", "Patient", "Encounter"], ["AmbulanceVehicle", "AmbulanceTrip"]],
    [CAPS.MORTUARY_MANAGE, ["MortuaryCase", "Patient", "Encounter"], ["MortuaryCase"]],
  ];
  for (const [cap, canRead, canWrite] of SUPPORT) {
    if (!has(cap)) continue;
    if (!grant) grant = { tier: TIER.EXECUTE, read: [...canRead], write: [...canWrite], basis: cap };
    else grant = {
      tier: TIER.EXECUTE,
      read: grant.read === null ? null : [...new Set([...grant.read, ...canRead])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...canWrite])],
      writeCategories: grant.writeCategories,
      basis: grant.basis + "+" + cap,
    };
  }

  /* Discharge and the transfer centre, 2026-09-17. Each discharge step is written by the role whose act it is
   * (discharge-milestones.js): the ward desk records the patient leaving and takes an outside hospital's call, pharmacy
   * records its clearance, the billing desk the bill and the TPA's final approval. Each reads only the milestones it
   * writes to; billing.view reads them and writes nothing. The tier is raised only by a real write. */
  const DISCHARGE = [
    [CAPS.QUEUE_ADD, ["DischargeMilestone", "TransferCentreRequest"], ["DischargeMilestone", "TransferCentreRequest"]],
    [CAPS.ORDER_VERIFY, ["DischargeMilestone"], ["DischargeMilestone"]],
    /* ExpectedDischarge joined 2026-09-17 (cashless desk, claims-ops.js cashlessWorklist): the TPA desk reads the treating
     * team's stated date to see an approval that runs out before it. Read only; the date stays emr.treat's to set. */
    [CAPS.BILLING_CHARGE, ["DischargeMilestone", "ExpectedDischarge"], ["DischargeMilestone"]],
    [CAPS.BILLING_VIEW, ["DischargeMilestone", "ExpectedDischarge"], []],
  ];
  for (const [cap, canRead, canWrite] of DISCHARGE) {
    if (!has(cap) || !grant) continue;
    grant = {
      tier: canWrite.length ? TIER.EXECUTE : grant.tier,
      read: grant.read === null ? null : [...new Set([...grant.read, ...canRead])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...canWrite])],
      writeCategories: grant.writeCategories,
      basis: grant.basis,
    };
  }

  /* Staff messaging, 2026-09-17 (staff-messaging.js). Whoever may read the chart may message colleagues about it and
   * mark a thread read. A READ-tier role is raised to DRAFT, not EXECUTE: the two message types are all it writes. */
  if (has(CAPS.EMR_VIEW) && grant) {
    const added = ["StaffMessage", "StaffMessageRead"];
    grant = {
      tier: grant.tier === TIER.READ ? TIER.DRAFT : grant.tier,
      read: grant.read === null ? null : [...new Set([...grant.read, ...added])],
      write: grant.write === null ? null : [...new Set([...grant.write, ...added])],
      writeCategories: grant.writeCategories,
      basis: grant.basis,
    };
  }

  /* An unconstrained write scope cannot be partly constrained. A role that ends up with `write: null`
   * may write every type, and leaving a category allow-list attached to that would refuse the one
   * type it names while permitting every other - a rule that reads as tighter and behaves as
   * nonsense. This is the doctor who is also on the lab rota. */
  // Always present, so a caller reading the grant never has to tell "no constraint" from "this
  // branch forgot to set the field".
  if (grant) grant = { ...grant, writeCategories: grant.write === null ? null : (grant.writeCategories || null) };
  return grant;
}

/** PURE. The grant for one of the eighteen operational roles. */
function grantForRole(role) {
  if (!isRole(role)) return null;
  return grantForCaps(capsFor(role));
}

/** The whole mapping, for a console or a test to print. */
function roleMapping() {
  const out = {};
  for (const role of ROLES) out[role] = grantForRole(role);
  return out;
}

/**
 * PURE. Builds the human actor for an OPD role. `claims` are the verified Firebase custom claims;
 * `regNo` is the prescriber registration the prescription route already relies on, and it is the
 * only source of a signing credential. A staff PIN session carries none, so a doctor who signed in
 * with a PIN can write and cannot sign, and the record will say so.
 */
function actorFromOpdRole({ identity, role, claims, memberRegNo }) {
  claims = claims || {};
  if (!identity || !identity.id) return null;
  const grant = grantForRole(role);
  if (!grant) return null;
  /* TWO SOURCES, AND THE RECORD KEEPS WHICH. The platform's verified claim is the stronger one and
   * wins whenever it is present. Failing that, the hospital's own staff registry (q_members.regNo,
   * settable only by an admin) - because a doctor signing in the way hospital staff actually sign
   * in carries no claims at all, and before this could write the chart but never sign a single
   * prescription, note or discharge summary. Neither: no credential, and the store refuses the
   * signature exactly as it always did. */
  const platform = claims.regNo ? String(claims.regNo) : "";
  const hospital = memberRegNo ? String(memberRegNo) : "";
  const credential = platform || hospital || null;
  return makeActor({
    id: identity.id, kind: KIND.HUMAN, tier: grant.tier,
    display: claims.name || identity.name || identity.email || identity.id,
    credential,
    credentialSource: credential ? (platform ? "platform-verified" : "hospital-asserted") : null,
    scope: { read: grant.read, write: grant.write, writeCategories: grant.writeCategories || null },
  });
}

/**
 * PURE. The Connect membership roles, unchanged from the first cut of the service: clinician is a
 * doctor, super-admin may look and not write, everybody else gets no chart.
 */
function actorFromConnectRole({ identity, role, claims }) {
  claims = claims || {};
  if (!identity || !identity.id) return null;
  const display = claims.name || identity.name || identity.email || identity.id;
  if (role === "clinician") {
    return makeActor({ id: identity.id, kind: KIND.HUMAN, tier: TIER.EXECUTE, display, credential: claims.regNo ? String(claims.regNo) : null });
  }
  if (role === "superadmin") {
    return makeActor({ id: identity.id, kind: KIND.HUMAN, tier: TIER.READ, display, scope: { read: null, write: [] } });
  }
  return null;
}

/**
 * PURE. The AI actor for a draft made in a human's session. Its kind caps it at DRAFT whatever is
 * asked; its write scope is the human's, never wider; and it names the human as the delegate.
 * A human who may write nothing delegates nothing: the AI gets an empty write scope and every
 * write it attempts is SCOPE_DENIED, recorded as such.
 */
function aiActorFor(human, origin) {
  origin = origin || {};
  if (!human || human.kind !== KIND.HUMAN) throw new PermissionError("an AI draft needs a human session to act in");
  const name = String(origin.id || origin.name || "maik").replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64) || "maik";
  return makeActor({
    id: `ai:${name}`, kind: KIND.AI, tier: TIER.DRAFT,
    display: origin.display || `${name} (AI, drafting for ${human.display})`,
    /* The category constraint is inherited with the rest. Copying only the type lists would have
     * made the AI WIDER than the human it drafts for - drafting a laboratory result for a nurse who
     * may not write one. "No wider than the human" is the whole rule this scope exists to keep. */
    scope: {
      read: human.scope.read,
      write: actorCan(human, TIER.DRAFT) ? human.scope.write : [],
      writeCategories: actorCan(human, TIER.DRAFT) ? human.scope.writeCategories : null,
    },
    onBehalfOf: human.id,
  });
}

/** True when a write should be attributed to an AI rather than to the session's human. */
function isAiOrigin(entity, origin) {
  if (origin && typeof origin === "object" && origin.kind === "ai") return true;
  return !!(entity && entity.aiDrafted === true);
}

/* ------------------------------------------------------------------ identity */

const staffEnabled = (env) => !!(env && env.QUEUE_STAFF_ENABLED === "1");

/**
 * Who is calling. Firebase / Cloudflare Access first (the doctor app, a hospital PC behind Access),
 * then a StewardMD-native staff session (the nurse's or receptionist's email+PIN login, minted
 * org-bound by _opd_auth.js) when the deployment has staff sign-in on. A session proves identity
 * only; authority is decided below, from membership, as everywhere else in the product.
 */
/* TASK 4.14: a session reference for the audit trail - never the raw token, a short hash of it,
 * so two requests on the same staff login correlate without the audit event ever holding a bearer
 * credential. Firebase identities have no per-session token surfaced this far in, so sessionRef is
 * null for them - stated honestly as "not available", never fabricated. */
async function sessionRefOf(tok) {
  if (!tok || !crypto.subtle) return null;
  const bytes = new TextEncoder().encode(tok);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function resolveIdentity(request, env, deps) {
  const who = await deps.identifyFn(request, env);
  if (who && !who.guest && who.id) {
    return { kind: "firebase", id: who.id, email: who.email ? String(who.email).toLowerCase() : null, name: who.name || null, orgId: null, sessionRef: null };
  }
  if (staffEnabled(env) && deps.staffSession) {
    const tok = request.headers.get("X-Staff-Token") || (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (tok) {
      const ss = await deps.staffSession(env, tok, Date.now());
      if (ss && ss.identity && ss.orgId) return { kind: "staff", id: String(ss.identity), email: null, name: String(ss.identity), orgId: String(ss.orgId), sessionRef: await sessionRefOf(tok) };
    }
  }
  throw new AuthError("authenticated actor required");
}

/* TASK 4.14 (Audit/Financial Integrity): the plan's own minimum-audit list names "correlation ID"
 * and "source/device/session" as required fields; this codebase's audit event (service.js's
 * _audit()) already fully covers actor/action/object/before-after/timestamp/tenant - these three
 * did not exist anywhere. Computed ONCE per request, here, at the one place every write and read
 * already passes through - not threaded through the twenty-odd per-file open() helpers, which would
 * have meant editing every bridge file for three fields three of them do not otherwise need to know
 * about. Folded into the audit event's existing free-form `scope` blob in service.js's _audit()
 * (see there) rather than a new column - `connect_audit_event` is a live, shared table with ABDM,
 * and a schema migration for three optional fields is a bigger, riskier change than this task's own
 * "smallest set of new code" instruction, when the existing scope blob already carries exactly this
 * kind of metadata for free. */
function requestContextOf(request, identity) {
  const rc = {
    correlationId: request.headers.get("X-Correlation-Id") || (crypto.randomUUID ? crypto.randomUUID() : null),
    deviceId: request.headers.get("X-Device-Id") || null,
    sessionId: (identity && identity.sessionRef) || null,
  };
  const offline = offlineContextOf(request);
  if (offline) rc.offline = offline;
  return rc;
}

/* P2.4: a write that a device queued while offline and is now sending (ward-offline.js). The device's
 * created-at is DISPLAY ONLY and is accepted only as a plain ISO instant; anything else is recorded as
 * unreadable rather than stored. The conflict reason is bounded; the audit writer value-scans it. */
function offlineContextOf(request) {
  const raw = String(request.headers.get("X-Offline-Created-At") || "").trim();
  if (!raw) return null;
  const ok = raw.length <= 40 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(raw) && !isNaN(Date.parse(raw));
  let reason = "";
  try { reason = decodeURIComponent(String(request.headers.get("X-Offline-Conflict-Reason") || "")).trim().slice(0, 200); } catch { reason = ""; }
  return { createdAt: ok ? new Date(raw).toISOString() : "unreadable", ...(reason ? { conflictReason: reason } : {}) };
}

/**
 * The path. Returns { identity, tenant, role, source, grant, actor } or throws AuthError /
 * PermissionError. `need` is "record:read" | "record:write" and applies to the Connect branch, where
 * the RBAC matrix is the capability list; on the OPD branch the capabilities are the role's own.
 *
 * deps: { db, identifyFn, claimsFn?, staffSession?, orgForTenant, authorizeOrg }
 */
/* LT-21: ONE REQUEST, ONE ANSWER TO "WHO IS THIS". A composed screen (the nurse worklist: a schedule, a score and
 * the nursing columns for every patient) called this once per piece per patient, and each call verified the token,
 * read the tenant and asked the staff registry again: well over a hundred identical lookups for one page. The answer
 * cannot change within a request, so it is kept per (request, deps, tenant, need) and dropped with the request. */
const RESOLVED = new WeakMap();
function resolveClinicalActor(request, env, tenantId, need, deps) {
  if (!request || typeof request !== "object" || !deps || typeof deps !== "object") return resolveClinicalActorNow(request, env, tenantId, need, deps);
  if (!RESOLVED.has(request)) RESOLVED.set(request, new WeakMap());
  const perDeps = RESOLVED.get(request);
  if (!perDeps.has(deps)) perDeps.set(deps, new Map());
  const memo = perDeps.get(deps), key = `${tenantId}|${need}`;
  if (!memo.has(key)) memo.set(key, resolveClinicalActorNow(request, env, tenantId, need, deps));
  return memo.get(key);
}
async function resolveClinicalActorNow(request, env, tenantId, need, deps) {
  deps = deps || {};
  if (!deps.db) throw new PermissionError("record service is not provisioned");
  const identity = await resolveIdentity(request, env, deps);
  return resolveClinicalActorFor(request, env, identity, tenantId, need, deps);
}
/* The same answer for an identity resolved EARLIER, re-asked now (SEC-09): a SMART token acts as the
 * person who authorised it, so every use and every refresh asks the staff registry again whether that
 * person is still a member and what their role may read today. `identity` is { kind, id, email, orgId }. */
async function resolveClinicalActorFor(request, env, identity, tenantId, need, deps) {
  deps = deps || {};
  if (!deps.db) throw new PermissionError("record service is not provisioned");
  if (!identity || !identity.id) throw new AuthError("authenticated actor required");
  const claims = deps.claimsFn && identity.kind === "firebase" ? (await deps.claimsFn(request, env)) || {} : {};

  // The tenant row is the record's key and must exist, whoever is asking.
  const tenant = await deps.db.prepare("SELECT * FROM connect_tenant WHERE id=?").bind(String(tenantId)).first();
  if (!tenant) throw new PermissionError("tenant not found");

  // 1. The hospital's own staff registry, when this tenant has one.
  const org = deps.orgForTenant ? await deps.orgForTenant(env, tenant) : null;
  if (org) {
    // A staff session is org-bound; authorizeOrg refuses a mismatch itself, but a session for
    // another organisation must not even be looked up against this one.
    if (identity.kind === "staff" && identity.orgId !== String(org.id)) throw new PermissionError("staff session is for another organisation");
    const az = await deps.authorizeOrg(env, { kind: identity.kind, id: identity.id, email: identity.email, orgId: identity.orgId }, org.id, null);
    if (az && az.ok) {
      const grant = grantForRole(az.role);
      if (!grant) throw new PermissionError(`role '${az.role}' has no clinical actor`);
      const actor = actorFromOpdRole({ identity, role: az.role, claims, memberRegNo: az.regNo });
      if (need === "record:write" && !actorCan(actor, TIER.DRAFT)) throw new PermissionError(`role '${az.role}' may not write the clinical record`);
      /* THE HOSPITAL'S SIGNING RULE (hr-records.js), off unless wardsynq.hr.expiredRegistrationBlocksSigning is true:
       * a member whose recorded registrations have all expired keeps every other permission and holds no signing
       * credential, so every signature path refuses with NO_CREDENTIAL. Unreadable while the rule is on is blocked. */
      let signing = null;
      if (actor.credential && org.wardsynq && org.wardsynq.hr && org.wardsynq.hr.expiredRegistrationBlocksSigning === true) {
        signing = deps.registrationStatus ? await deps.registrationStatus(tenantId, [identity.id, identity.email], org.wardsynq) : { blocked: true, reason: "registration_unreadable" };
      }
      const blocked = !!(signing && signing.blocked);
      // actorFromOpdRole's object is frozen, like every actor this file hands out - a new object
      // carries the request context rather than mutating a frozen one.
      return { identity, tenant, role: az.role, source: "opd", org: { id: org.id, name: org.name || null }, grant,
        actor: { ...actor, ...(blocked ? { credential: null, credentialSource: null, signingBlocked: signing.reason } : {}), requestContext: requestContextOf(request, identity) } };
    }
    /* The hospital disabled or removed this person. That is its answer for the whole record: an old Connect membership,
     * or the platform allow-list, must not open the chart the hospital has closed to them. */
    if (az && az.disabled) throw new PermissionError("this person's access to the hospital has been ended");
    // Not a member of the linked organisation. Fall through: a Connect clinician may still be one.
  }
  if (identity.kind === "staff") throw new PermissionError("staff session is not a member of this organisation");

  // 2. Connect membership (or the platform super-admin allow-list), as before.
  let membership;
  try { membership = await resolveTenant(deps.db, { id: identity.id, email: identity.email }, tenantId, env); }
  catch (e) { if (e instanceof PermissionError) throw new PermissionError("not a member of this tenant"); throw e; }
  if (!connectCan(membership.role, need)) throw new PermissionError(`role '${membership.role}' may not perform '${need}'`);
  const actor = actorFromConnectRole({ identity, role: membership.role, claims });
  if (!actor) throw new PermissionError(`role '${membership.role}' has no clinical actor`);
  const actorWithContext = { ...actor, requestContext: requestContextOf(request, identity) };
  return { identity, tenant: membership.tenant, role: membership.role, source: "connect", org: null, grant: { tier: actor.tier, read: actor.scope.read, write: actor.scope.write, basis: "connect:" + membership.role }, actor: actorWithContext };
}

export {
  RESOURCE_TYPES, ORDER_TYPES, VITALS_TYPES,
  grantForCaps, grantForRole, roleMapping,
  actorFromOpdRole, actorFromConnectRole, aiActorFor, isAiOrigin,
  resolveIdentity, resolveClinicalActor, resolveClinicalActorFor,
  sessionRefOf, requestContextOf,
};
