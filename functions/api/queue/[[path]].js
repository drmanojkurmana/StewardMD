/* functions/api/queue/[[path]].js — Smart OPD Queue router.
 *
 * Three postures: DOCTOR (Firebase auth via identify → owns their session), PATIENT (opaque signed token
 * only, no login, PHI-free), health (/ready). Feature OFF unless env QUEUE_ENABLED === "1". No PHI in any
 * URL/query/log. Every clinical decision is server-side (engine + pure logic), never trusting the client.
 *
 *   GET  /api/queue/ready                                  -> { enabled, configured }
 *   GET  /api/queue/session?date=&department=&hospitalId=  -> { session, tickets }   (get/create today's)
 *   GET  /api/queue/list?sessionId=                        -> { session, tickets }
 *   POST /api/queue/ticket   { sessionId, name, mobile, mrn, visitType, priorityReason?, priorityNote? } -> { ticket }
 *   POST /api/queue/advance  { sessionId }                 -> { tickets }            (Next Patient)
 *   POST /api/queue/status   { sessionId, ticketId, status } -> { tickets }
 *   POST /api/queue/priority { sessionId, ticketId, reason, note? } -> { tickets }   (reason sets the level; plan item 12)
 *   POST /api/queue/session/status { sessionId, status?, doctorStatus? } -> { session }
 *   GET  /api/queue/link?sessionId=&ticketId=              -> { token, url }         (patient tracking link)
 *   GET  /api/queue/portal?t=<token>                       -> PHI-free live snapshot  (PATIENT, no auth)
 *   GET  /api/queue/live?orgId= | ?t=<display token>        -> text/event-stream of { rev } (plan item 16)
 */
import { queueEnabled, isQueueConfigured, mintDisplayToken, verifyDisplayToken, ticketIdFromToken } from "../../_queue.js";
import { identify, sha256hex } from "../../_usage.js";
import { ownerEmails, ownerOK, tokenMatch } from "../../_adminauth.js";
import { requireAppCheck } from "../../_appcheck.js";
import { cfAccessEmail } from "../../_fbauth.js";
import { lookupUidByEmail } from "../../_fbadmin.js";
// NOTE: roleForActor is deliberately NOT imported. It prefers actor.role, which resolveActor
// hardcodes to "viewer" for staff sessions, so using it here would silently demote every nurse
// and receptionist to read-only. Org roles resolve through ORG.authorizeOrg / whoami instead.
import { CAPS, can, requireCap, capsFor } from "../../_queue_roles.js";
import * as Q from "../../_queue_engine.js";
import * as QT from "../../_queue_timeline.js";
import * as ROSTER from "../../_roster_store.js";
import * as ACCOUNTS from "../../_accounts_store.js";
import * as FORMS from "../../_forms_store.js";
import * as PATHWAYS from "../../_pathways_store.js";
import { submitFormResponse, patientFormResponses, intakeResponses, reviewIntake, intakeSettings } from "../../_wardsynq/form-response.js";
import { vaccineCatalogue, buildImmunisation } from "../../_vaccines.js";
import { notifyTimeline, notifyTeleLink } from "../../_queue_notify.js";
import * as TELE from "../../_telehealth.js";
import * as PP from "../../_public_page.js";
import { msgRefusalIfOut } from "../../_quota.js";
import { getEntitlement as msgEntitlement } from "../../_entitlements.js";
import { importRoster, importFromSource } from "../../_queue_ghis.js";
import * as ORG from "../../_opd_org_store.js";
import { selfCreateTenant } from "../../_connect/enterprise/org.js";
import { unitsFor } from "../../_region.js";
import { validateOrgProfile, validateMemberProfile } from "../../_region_in.js";
import * as PAT from "../../_opd_patient_store.js";
import { resolveRoomDoctor, normDocId, roomStatus, roomForActor, memberChangeRefusal, isOwnerOfOrg, alertMobileOf, notAName, tokenConfigProblems, tokenScope, resolveTokenDepartment } from "../../_opd_org.js";
import { brandingFor, putBranding, validateLogo, logoKey, bucket as brandBucket } from "../../_clinic_branding.js";
import { proFromRequest, requirePro, needsProBody } from "../../_entitlement.js";
import * as BILL from "../../_clinic_billing_store.js";
import { fsCommit, wUpdate } from "../../_fbfirestore.js";
import * as DC from "../../_day_close.js";
import * as INS from "../../_opd_insights.js";
import { orderQueue, orderRoomView, displayBoard, opdPulse, dayClose, canTransition } from "../../_queue_eta.js";
import { verifyStaffSession, verifySecret, pinLocked, nextPinState, passLocked, nextPassState, mintStaffSession, sessionRevoked, mintMfaChallenge, verifyMfaChallenge, deviceLabel } from "../../_opd_auth.js";
// WardSynQ record: the nurse-vitals migration (functions/_wardsynq/migrate-vitals.js). Off unless
// WARDSYNQ_RECORD=1 AND the org names a Connect tenant AND that tenant opts in; then the timeline
// handler below dual-writes, timeline first in "shadow", record first in "authoritative".
import { vitalsMigration, recordVitals, patientIdForTicket } from "../../_wardsynq/migrate-vitals.js";
import { registrationMigration, registerPatientRecord } from "../../_wardsynq/migrate-registration.js";
import { assessmentMigration, recordAssessment, recordAssessmentSignOff, readAssessment, recordDiagnosesFromAssessment } from "../../_wardsynq/migrate-assessment.js";
import { invOrderMigration, recordInvestigationOrder } from "../../_wardsynq/migrate-inv-order.js";
import { prescriptionMigration, recordPrescription } from "../../_wardsynq/migrate-prescription.js";
import { resultsMigration, recordResult } from "../../_wardsynq/migrate-results.js";
import { encounterMigration, recordEncounterSync, ENCOUNTER_TERMINAL_STATUSES } from "../../_wardsynq/migrate-encounter.js";
import { recordLinkForOrg } from "../../_wardsynq/migration-tenant.js";
import { actorDeps as wsqActorDeps, recordDeps as wsqRecordDeps } from "../../_wardsynq/deps.js";
import { checkOpdPrescription, opdRefusal } from "../../_wardsynq/opd-rx-check.js";
import { getRulePack } from "../../_wardsynq/rulepack.js";
import { orderEntryRulePack } from "../../_wardsynq/order-entry-pack.js"; // + the NFI tables the owner has signed off
// Inpatient ward + eMAR (2026-09-07). Same shape as every OPD migration above: the route resolves
// the org and the forced wardsynq migration, these do the governed record write.
import { admitPatient, listWard, recordWardVitals, createWardMedicationOrder, stopWardMedicationOrder, transferPatient, bedBoard, patientTimeline } from "../../_wardsynq/migrate-inpatient.js";
// Emergency department (2026-09-09). Reuses everything above unchanged - vitals, orders, the eMAR,
// notes, labs, NEWS2, critical results are all encounter-class-agnostic already. This adds only
// arrival (known or unidentified), triage acuity, and a non-admitted disposition.
import { edArrival, recordEdTriage, edDisposition, listEd, recordEdProcedure, edRecord } from "../../_wardsynq/migrate-ed.js";
import { startResusBundle, markResusElement, waiveResusElement, voidResusBundle, listResusBundles } from "../../_wardsynq/migrate-resus.js";
import { deviceAssociate, deviceDissociate, deviceIngest, deviceStatus, deviceList } from "../../_wardsynq/migrate-device.js";
import {
  bookSurgicalCase, recordCaseConsent, markCaseSite, signInCase, timeOutCase, inciseCase,
  signOutCase, abandonCase, recordOperativeNote, dispositionCase, leaveRecovery, getSurgicalCase, listSurgicalCases,
  listOpenCases, startAnesthesia, recordAnesthesiaEvent, endAnesthesia, getAnesthesia,
  recordImplant, listImplants, recordPac, getPac, rescheduleCase, recordTheatreTime, flagUnplannedReturn,
} from "../../_wardsynq/migrate-surgery.js";
import { createTheatreSession, releaseTheatreSession, theatreUtilisation, theatreSettings } from "../../_wardsynq/theatre.js";
import { recordDiagnosticArrival, recordDiagnosticStart, accessTimes } from "../../_wardsynq/access-times.js";
import {
  recordPregnancy, getPregnancy, maternityStatus, maternityMeows, recordLabourObservation,
  recordMaternalBloodLoss, listBloodLoss, recordDelivery, getDelivery, registerNewborn, listFamilyLinks,
  recordApgar, getApgar,
} from "../../_wardsynq/migrate-maternity.js";
import {
  checkWeightBasedRate, checkPaediatricDoseCeiling, checkAgeBand,
  recordNeonatalObservation, recordLine, removeLine, listLines, growthChart,
} from "../../_wardsynq/migrate-pediatrics.js";
import {
  linkOncologyPlan, getOncologyLink, recordOncologyDiagnosis,
  recordAdverseEvent, listAdverseEvents, recordChemoAdministration,
  listChemoAdministrations, oncologyTimeline,
} from "../../_wardsynq/migrate-oncology.js";
import {
  linkCardiologyRecord, getCardiologyLink, recordEcgReference, listEcgReferences, cardiologyTimeline,
} from "../../_wardsynq/migrate-cardiology.js";
import {
  requestTransfusion, recordCrossmatch, issueUnit, recordBedsideCheck,
  startTransfusion, recordTransfusionObservation, recordTransfusionReaction, completeTransfusion,
  transfusionQueue, traceBloodUnit,
} from "../../_wardsynq/migrate-transfusion.js";
import { medicationRound, administerStep } from "../../_wardsynq/migrate-emar.js";
import { draftDischargeSummary, signDischargeSummary, dischargePatient, readDischargeSummary, readDischargeChecklist } from "../../_wardsynq/migrate-discharge.js";
import { recordProblem, listProblems } from "../../_wardsynq/migrate-problem.js";
import { marSchedule, zoneOffsetAt } from "../../_wardsynq/mar-schedule.js";
import { openCriticalLoops, acknowledgeCritical, listCriticalLoops } from "../../_wardsynq/critical-results.js";
import { bufferReadAudits } from "../../_wardsynq/repository.js";
import { membersForIds, staffIdentity, idsParam } from "../../_wardsynq/staff-identity.js";
import { recordFluid, fluidBalance } from "../../_wardsynq/fluid-balance.js";
import { recordIcu, icuChart } from "../../_wardsynq/icu-care.js";
import { giveHandover, receiveHandover, listHandovers } from "../../_wardsynq/handover.js";
import { verifyOrder, verificationQueue } from "../../_wardsynq/pharmacy-verify.js";
import { dispenseOrder, returnDispense, listDispenses } from "../../_wardsynq/pharmacy-dispense.js";
import { declareBreakGlass, openEmergencyChart, listBreakGlass } from "../../_wardsynq/break-glass.js";
import { declareEmergency, deactivateEmergency, emergencyStatus, emergencyLog, emergencyReconciliation } from "../../_wardsynq/emergency-mode.js";
import { publishNotice, privacyNotices, acknowledgePrivacy, privacyAcknowledgements, fileDataRequest, actOnDataRequest, dpoQueue, dataHoldings, recordBreach, updateBreach } from "../../_wardsynq/dpdp.js";
import { patientRetention, retentionClassList, placeLegalHold, liftLegalHold } from "../../_wardsynq/retention.js";
import { nabhIndicators, nabhCsv, hmisMonthly, hmisCsv, dhsChecklist, saveDhsAssessment } from "../../_wardsynq/compliance.js";
import { recordHaiCase, recordProphylaxisReview, infectionControlView, antibiogramReport } from "../../_wardsynq/infection-control.js";
import { readStaffingNorms, validateStaffingNorms, nurseStaffingView, recordShiftStaffing, staffingDraft, reportStaffInjury, staffInjuries, readStaffingRows } from "../../_wardsynq/nurse-staffing.js";
import { saveAuditTemplate, recordAudit, recordMockDrill, qualityRegisters, reportAdr, emergencyStock, recordStockOut, restoreStockOut, edReturns, reviewEdReturn } from "../../_wardsynq/quality-registers.js";
import { runReport, saveReport, listSavedReports, reportCsv } from "../../_wardsynq/report-builder.js";
import { reportIncident, signalIncident, confirmIncident, triageIncident, recordIncidentRCA, addIncidentCAPA, completeIncidentCAPA, closeIncident, incidentLog } from "../../_wardsynq/incidents.js";
import { assignPatientTag, verifyPatientTag, deactivatePatientTag, reportPatientTagLost, replacePatientTag, patientTagLog } from "../../_wardsynq/identity-tag.js";
import { labelData, labelSizesOf } from "../../_wardsynq/labels.js";
import { uploadDocument, listDocuments, documentVersions, withdrawDocument, purgeDocument, documentLink, serveDocumentLink } from "../../_wardsynq/documents.js";
import { createReferral, actOnReferral, patientReferrals, referralInbox } from "../../_wardsynq/referral.js";
import { assignNurse, setObservationFrequency, createNursingTask, actOnNursingTask, nursingPatient, nursingWard } from "../../_wardsynq/nursing.js";
import { storeFromEnv as documentStoreFromEnv } from "../../_wardsynq/object-store.js";
import { operationOutcome } from "../../_wardsynq/fhir.js";
import { dispatchRead, dispatchOperation, dispatchBulk, negotiateVersion, isBulkPath, answerInVersion, contentTypeFor } from "../../_wardsynq/fhir-route.js";
import { kickoffExport, cancelExport, listExports, exportConsumers } from "../../_wardsynq/fhir-bulk.js";
import { registerWebhook, updateWebhook, rotateWebhookSecret, testWebhook, listWebhooks, listWebhookDeliveries, webhookConsumers } from "../../_wardsynq/webhooks.js";
import { createSubscription } from "../../_wardsynq/fhir-subscription.js";
import { listSmartClients, saveSmartClient, removeSmartClient, setSmartEnabled } from "../../_wardsynq/smart-clients.js";
import { saveConnector, listConnectors, testConnector, activeConnectors } from "../../_wardsynq/connectors.js";
import { submitBugReport, listBugReports, setBugReportStatus, removeBugReport } from "../../_wardsynq/bug-reports.js";
import { viewerConfigOf } from "../../_wardsynq/dicomweb.js";
import { abdmView, externalInvoiceHandlingRefusal } from "../../_wardsynq/abdm-hospital.js";
import { abhaDeskStatus, abhaDesk, checkVerifiedAbha, linkVerifiedAbha } from "../../_wardsynq/abdm-desk.js";
import { abdmShareView, abdmShareRegister } from "../../_wardsynq/abdm-share.js";
import { abdmRecordsView, abdmLinkStay, abdmConsentRequest, abdmFetch } from "../../_wardsynq/abdm-chart.js";
import { abdmRegistryCheck } from "../../_wardsynq/abdm-registry.js";
import { linkStayCareContexts } from "../../_wardsynq/abdm-hip.js";
import { projectHipRouting } from "../../_wardsynq/abdm-connect.js";
import { CONNECTOR_TYPE } from "../../_wardsynq/connectors.js";
import { level2WardRuleRefusal, wardAlertCover, wardTeamGroupOf, WARD_TEAM_ROLES } from "../../_wardsynq/alert-recipients.js";
import { payersFromConnectors, mergePayers } from "../../_wardsynq/payer-connectors.js";
import { checkEligibility, requestStatus, receiveNhcxCallback } from "../../_wardsynq/nhcx.js";
import { createPaymentLink, listPaymentRequests, receivePaymentCallback } from "../../_wardsynq/payment-links.js";
import { ingestFhir, listExceptions, listSourceGrants, resolveException, inboundEnabled, grantSourceSystem, revokeSourceSystem } from "../../_wardsynq/fhir-inbound.js";
import { registerDestination, revokeDestination, listDestinations, queueDelivery, dispatchOutbound, listDeliveries, replayDelivery } from "../../_wardsynq/fhir-outbound.js";
import { createLaunch } from "../../_wardsynq/smart-server.js";
import { ingestHl7 } from "../../_wardsynq/hl7-inbound.js";
import { startReconciliation, decideMedicine, readReconciliation } from "../../_wardsynq/med-reconciliation.js";
import { wardMetrics } from "../../_wardsynq/ward-metrics.js";
import { patientFlow } from "../../_wardsynq/patient-flow.js";
import { importCodeSet, listCodeSets, searchCodes } from "../../_wardsynq/code-sets.js";
import { importGrowthTables, listGrowthTables } from "../../_wardsynq/growth-tables.js";
import { setExpectedDischarge, expectedDischargeHistory, hospitalToday } from "../../_wardsynq/expected-discharge.js";
import { requestTransfer, respondTransfer, assignTransferBed, cancelTransfer, executeTransfer, listTransferRequests } from "../../_wardsynq/transfer-request.js";
import { recordDischargeMilestone, dischargeProgress } from "../../_wardsynq/discharge-milestones.js";
import { recordBedArrival, markInitialAssessment, admissionTimes } from "../../_wardsynq/admission-times.js";
import { createInboundTransfer, decideInboundTransfer, cancelInboundTransfer, listInboundTransfers } from "../../_wardsynq/transfer-centre.js";
import { saveLeaflet, importStarterLeaflets, approveLeaflet, retireLeaflet, listLeaflets, attachLeaflet, detachLeaflet, listAttachments } from "../../_wardsynq/patient-education.js";
import { sendStaffMessage, editStaffMessage, recallStaffMessage, markThreadRead, escalateStaffMessage, listStaffMessages, listMessagePeople } from "../../_wardsynq/staff-messaging.js";
import { releaseResult, pendingRequests, verifyResult, resultsToVerify } from "../../_wardsynq/lab-result.js";
import { recordCulture, culturesInProgress, recordHistopathology, addHistopathologyAddendum, pathologyForPatient } from "../../_wardsynq/pathology-report.js";
import { mergePatients, unmergePatients, identityOf } from "../../_wardsynq/identity-merge.js";
import { overrideReport } from "../../_wardsynq/override-analytics.js";
import { listOrderSets, prepareOrderSet, recordApplication } from "../../_wardsynq/order-sets.js";
import { recordConsent, withdrawConsent, consentStatus } from "../../_wardsynq/consent.js";
import { bookAppointment, setAppointmentState, requestFollowUp, listSchedule } from "../../_wardsynq/scheduling.js";
import { setCarePlan, recordProgress, readCarePlan } from "../../_wardsynq/care-plan.js";
import { listTemplates, writeTemplatedNote } from "../../_wardsynq/note-templates.js";
import { recordOfflineChoice } from "../../_wardsynq/offline-resolve.js";
import { encounterIdForTicket, patientIdForMrn } from "../../_wardsynq/opd-identity.js";
/* Aliased: `recordAssessment` is already the OPD assessment writer in this file, and a risk
 * assessment is a different thing entirely. Two names that read the same for two different
 * clinical acts is how the wrong one gets called. */
import { queueTransmission, recordOutcome, resolveTransmission, listTransmissions, sendQueued } from "../../_wardsynq/prescription-transmit.js";
import { submitNote, signNote, listAwaitingCoSign } from "../../_wardsynq/note-cosign.js";
import { chartCompletionQueue } from "../../_wardsynq/chart-completion.js";
import { patientFlowReport, clinicalOperationsReport, billingReport, claimsReport, pharmacyReport, himReport } from "../../_wardsynq/reports.js";
import { downtimePack } from "../../_wardsynq/downtime.js";
import { buildTwinSnapshot, reconstructTwinAsOf, operationalHealthReport, rosterStaffing } from "../../_wardsynq/digital-twin.js";
import * as GROUP from "../../_hospital_group_store.js";
import { hospitalCounts } from "../../_wardsynq/hospital-group.js";
import * as CLINICAL from "../../_wardsynq/clinical-settings.js";
import * as FORMULARY from "../../_wardsynq/formulary-settings.js";
import * as CONTENT from "../../_wardsynq/clinical-content-settings.js";
import { readGstSettings, validateGstSettings, changedGstKeys } from "../../_wardsynq/gst-settings.js";
import * as SEED from "../../_wardsynq/seed-signoff.js";
import * as SEEDSTORE from "../../_seed_signoff_store.js";
import { predictMetric } from "../../_wardsynq/twin-predict.js";
import { simulateScenario } from "../../_wardsynq/twin-simulate.js";
import { askAboutHospital, reviewTwinInteraction } from "../../_wardsynq/twin-copilot.js";
import { prepareOverdueWorkQueue } from "../../_wardsynq/twin-agent.js";
import { qualityReport, qualitySafetyReport } from "../../_wardsynq/quality.js";
import { DEFINITIONS as TREND_DEFINITIONS, trendCatalogue, trendSeries, trendEvents } from "../../_wardsynq/trends.js";
import { collectSpecimen, specimenOutcome, collectionList, rejectionStats } from "../../_wardsynq/specimen.js";
import { parseConnectorKey, authenticateConnector, connectorConfig, connectorResults, connectorOrders, listAnalysers, saveAnalyser, connectorKey, analyserInbox, releaseAnalyserResult, dismissAnalyserResult } from "../../_wardsynq/lab-analysers.js";
import { qcOverview, saveQcMaterial, recordQcRun, recordCorrectiveAction } from "../../_wardsynq/lab-qc.js";
import { adtForEncounter, oruForReport } from "../../_wardsynq/hl7v2.js";
import { requestAdmission, closeAdmissionRequest, admissionWaitingList } from "../../_wardsynq/admission-request.js";
import { registryReport } from "../../_wardsynq/registry.js";
import { chartWound, listWounds } from "../../_wardsynq/wound.js";
import { bookResource, setBookingState, resourceSchedule } from "../../_wardsynq/resource-booking.js";
import { dialysisUnit, dialysisPatient, recordSerology, bookStation, saveSession as saveDialysisSession, dialyzerEvent, validateDialysisSettings, readDialysisSettings } from "../../_wardsynq/dialysis.js";
import { blockPeriod, cancelBlackout, listBlackouts } from "../../_wardsynq/blackout.js";
import { flowsheet } from "../../_wardsynq/flowsheet-view.js";
import { orderInvestigation } from "../../_wardsynq/ward-order.js";
import { scanOrderClosures, closeOrderBacklog } from "../../_wardsynq/order-backfill.js";
import { scanSourceClosures, closeSourceTerminal } from "../../_wardsynq/source-order-close.js";
import { saveConsultation } from "../../_wardsynq/consultation.js";
import { requestVerification, recordVerification, listVerifications } from "../../_wardsynq/verification.js";
import { raisePurchaseOrder, receiveGoods, listPurchaseOrders, saveRateContract, purchaseOrderPriceChecks, supplyChainOverview, supplierDebitNotes, validateReorderPolicy, readReorderPolicy, reorderSuggestions } from "../../_wardsynq/purchasing.js";
import { saveDietOrder, stopDietOrder, dietOrderHistory, mealBoard, markMeal } from "../../_wardsynq/diet.js";
import { saveInstrumentSet, startLoad, recordLoadResult, cssdStep, cssdBoard, caseSets } from "../../_wardsynq/cssd.js";
import { housekeepingBoard, raiseHousekeepingTask, housekeepingStep, housekeepingReport } from "../../_wardsynq/housekeeping.js";
import { saveVehicle, requestTrip, tripStep, transportBoard } from "../../_wardsynq/ambulance.js";
import { receiveBody, updateMortuaryCase, releaseBody, mortuaryBoard } from "../../_wardsynq/mortuary.js";
import { recordDeath, correctDeath, addRelatedPerson, removeRelatedPerson, listRelatedPeople } from "../../_wardsynq/patient-identity.js";
import { recordImmunization, markImmunizationError, listImmunizations } from "../../_wardsynq/immunization.js";
import { recordDetail } from "../../_wardsynq/record-detail.js";
import { safetyInbox } from "../../_wardsynq/safety-inbox.js";

/* One consultation arrives with ONE idempotency key from the screen, but fans out into several
 * writes. Handing the same key to each would make the second piece look like a repeat of the first
 * and be silently dropped, which is how a resend quietly loses a prescription. Each piece gets its
 * own derived key instead, stable across retries of the same consultation. No key in, no key out:
 * a caller who sent none is not given replay protection it never asked for. */
function idemFor(key, piece, index) {
  const k = typeof key === "string" ? key.trim() : "";
  return k ? k + ":" + piece + ":" + index : null;
}
import { chartInfusion, listInfusions } from "../../_wardsynq/infusion.js";
import { reportImaging } from "../../_wardsynq/radiology-report.js";
import { REGISTER_SUBS, registerRoute, formFGate, formFFlag, mtpNameMask, mtpEpisodes } from "../../_wardsynq/register-routes.js";
import { listEntries as listRegisterEntries, FREE_TREATMENT, typeOf as registerTypeOf, MAX_LIST as REGISTER_MAX } from "../../_wardsynq/registers.js";
import { registerSettings, validateRegisterSettings, rmiStatus, NOTES as REGISTER_NOTES } from "../../_wardsynq/register-settings.js";
import { legalView, validateStateConfig, stateConfigFor } from "../../_wardsynq/legal-requirements.js";
import { controlledSet, isControlledDrug, regimeOf, quarantineRefusal, estimateRefusal } from "../../_wardsynq/controlled-drugs.js";
import { imagingStudies } from "../../_wardsynq/imaging-viewer.js";
import { imagingSeries, imagingInstance } from "../../_wardsynq/dicom-viewer.js";
import { imagingAiResults, imagingAiReport } from "../../_wardsynq/imaging-ai.js";
import { protocolContext, recordProtocol } from "../../_wardsynq/radiology-protocol.js";
import { imagingWorklist } from "../../_wardsynq/dicom.js";
/* TASK 8: the governed AI layer over the clinical record. Distinct from the MaiK product routes
 * under /api/ai, which answer a clinician's own questions and touch no record. */
import { askAboutPatient, reviewInteraction, listInteractions, COPILOT as MAIK_COPILOT } from "../../_wardsynq/maik-interaction.js";
import { patientSurveillance, acknowledgeSignal, RULES as SURVEILLANCE_RULES, NOT_BUILT as SURVEILLANCE_NOT_BUILT } from "../../_wardsynq/surveillance.js";
import { maikStatus } from "../../_wardsynq/maik-gateway.js";
import { enrolOnPathway, pathwayProgress, overridePathwayStep, resolveSpecialty } from "../../_wardsynq/pathways.js";
import { hit as rateHit, ipHit } from "../../_wardsynq/rate-limit.js";
import { runTick } from "../../_wardsynq/ops-tick.js";
// S3 P0: critical results pushed to phones, behind org setting wardsynq.alerts.push.enabled (default off).
import { notifyDepsFor, directoryFromEnv, smsSetup, staffReaders, commsPorts, alertAdmins, alertsEnabled, pushToIdentities } from "../../_wardsynq/alert-deps.js";
import { backupHospital, failureAlert } from "../../_wardsynq/backup-schedule.js";
import { alertDeliveryStatus, dutyPhones } from "../../_wardsynq/push-alerts.js";
import { checkDeterioration, lactateReportPatient } from "../../_wardsynq/deterioration-alerts.js";
import { readTest, testState, sendTestAlert, phoneAlertState } from "../../_wardsynq/alert-test.js";
import { nativePushEnabled, nativeTokensById, sendNativeToTokens } from "../../_nativepush.js";
import { KIND, logEvent } from "../../_wardsynq/observability.js";
import { explainOrderSafety } from "../../_wardsynq/maik-cds.js";
import { checkAdvisories } from "../../_wardsynq/advisory-authoring.js";
import { cdaForEncounter } from "../../_wardsynq/cda.js";
import { news2ForPatient } from "../../_wardsynq/news2-view.js";
import { recordRead, readersToNotify } from "../../_wardsynq/read-log.js";
import { codeClaimForEncounter, claimAction, recordPreAuth, claimsForPatient, watchlist as upcodingList, raiseEstimate } from "../../_wardsynq/billing.js";
import { rcmSettings, validateRcmSettings, claimChecks, preAuthEvent, claimEvidence, saveClaimEvidence, rcmWorklists, cashlessStays } from "../../_wardsynq/claims-ops.js";
import { requestRelease, authorizeRelease, denyRelease, cancelRelease, fulfillRelease, readRoi, roiRequestsForPatient } from "../../_wardsynq/roi.js";
import { patientCopy, releaseToPatient, releaseDocumentToPatient } from "../../_wardsynq/patient-record.js";
import { exportPage, recordBackupRun, backupStatus } from "../../_wardsynq/backup-run.js";
import { securityReport, recordSecurityReview, recordRestoreTest, auditRowsForReview } from "../../_wardsynq/security-review.js";
import { systemHealthReport } from "../../_wardsynq/system-health.js";
import { acknowledgeAnchorBreak } from "../../_wardsynq/audit-chain.js";
import { orgAuditChain, firestoreAnchorStore } from "../../_q_audit_chain.js";
import { chargesForPatient, tariffTable, unbilledItems } from "../../_wardsynq/charge-capture.js";
import { catalogue as investigationCatalogue } from "../../_wardsynq/investigation-catalogue.js";
import { raiseInvoice, postDiscount, postDeposit, postPayment, postRefund, postAdjustment, postWriteOff, voidInvoiceRoute, readInvoice, invoicesForPatient, postNoteRoute, setPartiesRoute } from "../../_wardsynq/invoice.js";
import { setStayPayer } from "../../_wardsynq/stay-payer.js";
import { generateIrnRoute, cancelIrnRoute, einvoiceStatus } from "../../_wardsynq/einvoice.js";
import { listPackages, packageVersions, savePackage, setStayPackage, stayPackages, packagePack } from "../../_wardsynq/packages.js";
import { recordMovement, stockLevels, reconcileCount, stockFefo, returnToSupplier } from "../../_wardsynq/stock.js";
import { storesOverview, saveStoreItem, saveStoreLocation, storeMovement, raiseIndent, decideIndent, issueIndent, acknowledgeIndent, closeIndent, storeConsumption, purchaseFromIndent } from "../../_wardsynq/stores.js";
import { assetsOverview, saveAsset, recordAssetEvent, saveSchedule, openJobCard, updateJobCard } from "../../_wardsynq/assets.js";
import { bloodBankOverview, registerDonor, screenDonor, recordDonation, recordBloodTests, separateComponents, bloodUnitEvent, bloodUnitGate, poolUnits, registerSample, discardSample, recordDonorNotification } from "../../_wardsynq/blood-bank.js";
import { bloodCentreView, validateBloodCentreSettings, retentionWithRecordYears } from "../../_wardsynq/blood-centre-rules.js";
import { donorCriteriaFor, validateDonorCriteria } from "../../_wardsynq/donor-criteria.js";
import { possibleDuplicates } from "../../_wardsynq/mpi-view.js";
import { enrolPatient, redeemCode, portalRead, revokeAccess, listGrants } from "../../_wardsynq/patient-access.js";
import { messageWorklist, replyToMessage } from "../../_wardsynq/portal-requests.js";
import { clockAttendance, correctAttendance, importDeviceAttendance, attendanceMonth } from "../../_wardsynq/hr-attendance.js";
import { importLegacy } from "../../_wardsynq/legacy-import.js";
import { recordOpeningBalance } from "../../_wardsynq/opening-balance.js";
import { saveCredential, runCredentialAlerts, acknowledgeAlert, listCredentials, saveCourse, saveSession, recordSessionAttendance, recordTraining, trainingOverview } from "../../_wardsynq/hr-records.js";
import { staffPreference, runPatientMessaging, messageLog, retryMessage, settingsOf as commsSettingsOf } from "../../_wardsynq/patient-messaging.js";
import { feedbackDashboard, updateRecovery } from "../../_wardsynq/patient-feedback.js";
import { extract as analyticsExtract } from "../../_wardsynq/analytics-extract.js";
import { listTools as listRiskTools, recordAssessment as recordRiskAssessment, completeAction as completeRiskAction, listAssessments as listRiskAssessments } from "../../_wardsynq/risk-assessment.js";
import { recordAllergiesFromAssessment, recordWardAllergy } from "../../_wardsynq/migrate-allergy.js";
import { verifyWitnessPin } from "../../_wardsynq/witness-auth.js";

// The Encounter migration's one shared call site. Every hook below (ticket add, import, a terminal
// status change, checkout) passes the ticket in whatever state it is NOW; recordEncounterSync reads
// that state and decides open/continuation/close itself — see migrate-encounter.js's header for why
// this is one function, not several. Best-effort and silent on failure at every call site: a missed
// WardSynQ sync must never block or alter the underlying queue action that triggered it, the same
// contract every other shadow-mode write already keeps.
/* THE VISIT RECORD IS BEST-EFFORT, BUT NO LONGER SILENT (OPD plan item 6, 2026-09-24).
 *
 * This swallowed every failure and returned null, so a patient could be registered, queued and seen
 * while their visit never reached the clinical record - and nothing anywhere said so. Registration still
 * never fails on it (the desk must keep moving), but when a hospital's record is switched on, the outcome
 * is now written onto the ticket: encounterSync "ok" or "failed" with the reason. The OPD pulse counts the
 * failures and POST /opd-reconcile retries them. A hospital with the record off is untouched. */
/* OPD plan item 10, THE INVESTIGATION LOOP. A patient sent for a test sits in "investigation" and used to
 * stay there until somebody remembered them. When the result is released, every one of today's OPD tickets
 * for that patient that is in "investigation" or "at_diagnostics" (the console's Send for Tests) goes back to "waiting" (the state machine's own edge) with
 * resultReadyAt stamped, so the doctor sees them again and the pulse counts "results back". Matched on the
 * ticket's patientId; best-effort, never fails the release. */
/* The day's tickets across every staffed room and the walk-in pool, for the pulse and the day close. A room whose
 * session could not be read is NAMED, never silently dropped: figures that are quietly short read as a quiet OPD,
 * which is the one thing these screens must never say by accident. */
async function opdDay(env, org, date) {
  const rows = [], unread = [], roomOf = {};
  for (const rm of await ORG.listRooms(env, org.id)) {
    if (!resolveRoomDoctor(rm)) continue;                       // no doctor, no session, no queue
    try {
      const sess = await Q.getOrCreateRoomSession(env, org, rm, date);
      if (sess) { rows.push(...(await Q.listTickets(env, sess.id))); roomOf[sess.id] = { room: rm.name || "Room", doctor: sess.doctorName || "" }; }
    } catch (e) { unread.push(rm.name || rm.id || "room"); }
  }
  try {
    const pool = await Q.getOrCreatePoolSession(env, org, date);
    if (pool) { rows.push(...(await Q.listTickets(env, pool.id))); roomOf[pool.id] = { room: "Walk-in pool", doctor: "" }; }
  } catch (e) { unread.push("walk-in pool"); }
  return { rows, unread, roomOf };
}
/* The hospital's clock, as minutes east of UTC: its time zone, else its saved offset, else IST. */
function orgOffsetMinutes(org) {
  const rc = (org && org.wardsynq) || {}, tz = rc.timeZone ? zoneOffsetAt(rc.timeZone, Date.now()) : null;
  return Number.isFinite(tz) ? tz : Number.isFinite(rc.utcOffsetMinutes) ? rc.utcOffsetMinutes : 330;
}
/* Plan item 15: the owner's day close, read once for the screen, Send now and the scheduled WhatsApp. The money is
 * TODAY's on the hospital's clock (the cashier's shift report); a read that fails is said (moneyUnread), never zero. */
async function dayCloseReport(env, org) {
  const { rows, unread, roomOf } = await opdDay(env, org, "");
  const out = { ok: true, date: Q.opdDate(""), close: dayClose(rows, Date.now(), roomOf), money: null, unbilled: null };
  if (unread.length) out.unread = unread;
  if (BILL.billingEnabled(env)) {
    try {
      out.money = await BILL.shiftReport(env, org.id, orgOffsetMinutes(org));
      if (out.money) delete out.money.invoices;   // the close is totals; the cashier's screen lists the bills
      out.unbilled = (await BILL.billingQueue(env, org.id)).orders.length;
    } catch (e) { out.moneyUnread = true; }
  }
  return out;
}
/* The OPD dashboard (GET /opd-insights). Today comes from opdDay (the pulse's own walk); a PAST day is read from the
 * sessions that already exist (listSessions, read-only: looking at last Tuesday must never create a session for it).
 * A past day cannot change much, so each isolate keeps its slimmed tickets (no patient data) for ten minutes. */
const INSIGHT_CACHE = new Map(), INSIGHT_TTL = 10 * 60000;
async function pastDayTickets(env, orgId, date) {
  const key = orgId + "|" + date, hit = INSIGHT_CACHE.get(key);
  if (hit && Date.now() - hit.at < INSIGHT_TTL) return hit.rows;
  const rows = [];
  for (const s of await Q.listSessions(env, orgId, date)) {
    if (String(s.hospitalId) !== String(orgId)) continue;
    rows.push(...(await Q.listTickets(env, s.id)).map(INS.slim));
  }
  if (INSIGHT_CACHE.size > 2000) INSIGHT_CACHE.clear();
  INSIGHT_CACHE.set(key, { at: Date.now(), rows });
  return rows;
}
async function opdInsights(env, org) {
  const date = Q.opdDate(""), { rows, unread } = await opdDay(env, org, "");
  const yDate = INS.prevDate(date), past = INS.monthDates(date).slice(0, -1), month = [];
  const unreadDays = [];
  let yesterday = null;
  for (const d of past) {
    try { month.push({ date: d, tickets: await pastDayTickets(env, org.id, d) }); } catch (e) { unreadDays.push(d); }
  }
  const inMonth = month.find((m) => m.date === yDate);
  if (inMonth) yesterday = inMonth.tickets;
  else { try { yesterday = await pastDayTickets(env, org.id, yDate); } catch (e) { unreadDays.push(yDate); yesterday = []; } }
  const out = { ok: true, ...INS.insights({ today: rows, yesterday, month, date, nowMs: Date.now(), offsetMin: orgOffsetMinutes(org) }) };
  if (unread.length) out.unread = unread;
  if (unreadDays.length) out.unreadDays = unreadDays;   // a day that could not be read is said, never drawn as zero
  return out;
}
async function opdResultBack(env, org, patientId) {
  if (!org || !org.id || !patientId) return 0;
  const sessions = [];
  try {
    for (const rm of await ORG.listRooms(env, org.id)) {
      if (!resolveRoomDoctor(rm)) continue;
      try { const s1 = await Q.getOrCreateRoomSession(env, org, rm, ""); if (s1) sessions.push(s1); } catch (e) {}
    }
    const p1 = await Q.getOrCreatePoolSession(env, org, "").catch(() => null);
    if (p1) sessions.push(p1);
  } catch (e) { return 0; }
  let n = 0;
  for (const s1 of sessions) {
    for (const t of await Q.listTickets(env, s1.id).catch(() => [])) {
      // The console's "Send for Tests" parks the patient in at_diagnostics; "investigation" is the older state. Both wait on a result.
      if (!t || (t.status !== "investigation" && t.status !== "at_diagnostics")) continue;
      // F3: the result names the RECORD's patient (opd-pat-<mrn>); a desk ticket carries the MRN. Either identifies them.
      if (String(t.patientId) !== String(patientId) && patientIdForMrn(t.ghisPatientId || t.mrn) !== String(patientId)) continue;
      try { await Q.setStatus(env, s1, t.id, "waiting", "system:result-released"); await fsCommit(env, [wUpdate(env, "q_tickets/" + t.id, { resultReadyAt: Date.now() })]); n++; } catch (e) {}
    }
  }
  return n;
}

/* A video visit's consent on the patient's WardSynQ record (consent.js scope teleconsult). Best-effort, never throws:
 * { ok, written } or { ok:false, error }, so the caller can say it without undoing the visit. */
async function recordTeleConsent(request, env, deps, patientId, givenBy) {
  try {
    const r = await recordConsent(request, env, { ...deps, patientId, scope: "teleconsult", decision: "granted", givenBy, dpdp: deps.wsqCfg && deps.wsqCfg.dpdp });
    return r && r.ok ? { ok: true, written: r.written || 0 } : { ok: false, error: (r && r.error) || "refused" };
  } catch (e) { return { ok: false, error: "record_write_failed" }; }
}
async function syncEncounter(request, env, s, ticket) {
  let mig = null;
  const mark = async (fields) => { try { if (ticket && ticket.id) await fsCommit(env, [wUpdate(env, "q_tickets/" + ticket.id, Object.assign({ encounterSyncAt: Date.now() }, fields))]); } catch (e) { /* the mark is advisory */ } };
  try {
    mig = (await wsqForcedMigration(env, await ORG.getOrg(env, s.orgId || s.hospitalId))) || await encounterMigration(env, s, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow });
    if (!mig || mig.mode === "off") return null;
    if (mig.error) { await mark({ encounterSync: "failed", encounterSyncError: String(mig.error).slice(0, 120) }); return null; }
    const r = await recordEncounterSync(request, env, { migration: mig, ticket, session: s, actorDeps: wsqActorDeps(env, { orgForTenant: () => org }), recordDeps: wsqRecordDeps(env, mig.tenantId) });
    if (r && r.ok === false) await mark({ encounterSync: "failed", encounterSyncError: String(r.error || r.detail || "refused").slice(0, 120) });
    else if (r) await mark({ encounterSync: "ok", encounterSyncError: "" });
    return r;
  } catch (e) {
    if (mig && mig.mode !== "off") await mark({ encounterSync: "failed", encounterSyncError: String((e && e.message) || e).slice(0, 120) });
    return null;
  }
}
const wsqTenantRow = (e, id) => (e.CONNECT_DB ? e.CONNECT_DB.prepare("SELECT * FROM connect_tenant WHERE id=?").bind(String(id)).first() : null);
// NATIVE WARDSYNQ HOSPITAL (org.mode "wardsynq"): every migrated OPD write for such an org goes
// DIRECTLY to the WardSynQ record - no GHIS, no global WARDSYNQ_RECORD shadow flag (that flag stays
// off/untouched; it governs the separate GHIS-shadow feature entirely). Builds the SAME {mode,tenantId}
// shape resolveMigration() would, via the org's EXISTING connectTenantId link (no new linkage
// mechanism) — never inferred; only an explicit org.mode==="wardsynq" takes this path. Returns null
// when the org isn't wardsynq-mode, so every caller falls through to its normal flag-gated resolution,
// completely unchanged. An unlinked wardsynq org gets {error} rather than a silent no-op.
//
// 2026-09-07, real-device end-to-end verification: reads org.connectTenantId DIRECTLY rather than
// going through resolveTenantForOrg(env, org.id, {getOrg,...}), which re-fetches the SAME org from
// Firestore by id — every caller here already HAS a freshly-fetched org in hand (that is how it knew
// mode==="wardsynq" in the first place). One D1 read to confirm the tenant row actually exists;
// zero redundant Firestore round-trips. Found live: the extra fetch was one of several redundant
// org lookups stacking up on this request (this one, then orgForTenant's own Firestore query, then
// authorizeOrg's own getOrg, inside resolveClinicalActor) that pushed a single register/save/order
// past a 2+ second wall time and back as a 502 - the WardSynQ record actor-resolution chain had
// never run against real production Firestore before (WARDSYNQ_RECORD has always been 0, so no
// shadow-mode write ever reached it either). This removes the one redundant hop under this
// function's own control without touching the shared, already-tested resolveClinicalActor/
// orgForTenant/authorizeOrg chain every other migration also relies on.
async function wsqForcedMigration(env, org) {
  if (!org || org.mode !== "wardsynq") return null;
  const tenantId = org.connectTenantId;
  if (!tenantId) return { mode: "authoritative", tenantId: null, error: "wardsynq_tenant_not_configured" };
  const tenant = await wsqTenantRow(env, tenantId);
  if (!tenant) return { mode: "authoritative", tenantId: null, error: "wardsynq_tenant_not_configured" };
  return { mode: "authoritative", tenantId: String(tenantId) };
}
// The REMAINING redundant hop from the comment above: functions/_wardsynq/org.js's orgForTenant()
// finds an org from a tenant by a Firestore FIELD QUERY (q_orgs where connectTenantId==tenant.id) -
// its slowest path - unless the tenant's own settings already name the org explicitly
// (settings.wardsynq.orgId), which is its FASTEST path, a single doc get inside authorizeOrg's own
// getOrg immediately after. Nothing writes that explicit pointer today, so every wardsynq/Connect-
// tenant record actor resolution pays for the slow query, every time, on top of authorizeOrg's own
// getOrg. Writing it ONCE, here, at the moment an org is linked to a tenant (POST /api/queue/org/
// update with connectTenantId) makes every subsequent resolveClinicalActor call for that tenant take
// the fast path instead. Best-effort and silent on failure: a missed reciprocal pointer degrades to
// the pre-existing (slow but working) query path, never to a broken link.
async function wsqLinkTenantOrg(env, org) {
  try {
    if (!env.CONNECT_DB || !org || !org.connectTenantId) return;
    const tenant = await wsqTenantRow(env, org.connectTenantId);
    if (!tenant) return;
    let settings = {};
    try { settings = typeof tenant.settings === "string" ? JSON.parse(tenant.settings || "{}") : (tenant.settings || {}); } catch { settings = {}; }
    if (settings.wardsynq && settings.wardsynq.orgId === org.id) return;   // already linked, no write needed
    if (settings.wardsynq && settings.wardsynq.orgId) return;   // SEC-02: never repoint a tenant another org already owns
    settings.wardsynq = Object.assign({}, settings.wardsynq, { orgId: org.id });
    await env.CONNECT_DB.prepare("UPDATE connect_tenant SET settings=?, updated_at=? WHERE id=?")
      .bind(JSON.stringify(settings), new Date().toISOString(), String(org.connectTenantId)).run();
  } catch (e) { /* best-effort: a missed reciprocal link never blocks the org update itself */ }
}
import { tenantLinkRefusal } from "../../_wardsynq/tenant-link.js";
import { publicOrg, clinicPhone } from "../../_opd_org.js";
import { localUrlProblem } from "../../_wardsynq/maik-gateway.js";
import "../../_opd_ghis_connector.js";   // side-effect: registers the "ghis" OPD connector
import "../../_opd_connect_connector.js";   // side-effect: registers the "connect" OPD connector (any FHIR hospital via Connect EMR)
import * as ONCO from "../../_onco_store.js";
// Static protocol templates (Phase 2 ships ONE protocol; a registry/lookup-by-file only makes sense
// once Phase 7 adds many - see kb/protocols/rchop.json + kb/schema/protocol.schema.json). Same JSON-
// import shape esbuild already resolves for Cloudflare Pages Functions (matches the `import X from
// "../../../kb/ai/maik-scope.js"` root-JS-import precedent in functions/api/ai/[[path]].js, just for
// a .json leaf instead of a UMD .js leaf).
import RCHOP_TEMPLATE from "../../../kb/protocols/rchop.json";
const ONCO_PROTOCOLS = { rchop: RCHOP_TEMPLATE };
function oncoProtocolTemplate(protocolId) { return ONCO_PROTOCOLS[String(protocolId || "").toLowerCase()] || null; }
// The OPD Protocol picker loads the 124 static /kb/protocols/*.json client-side; the server registry
// doesn't inline them. Accept a client-supplied REFERENCE template when the server doesn't know the id.
// It's a dose FORMULA (no PHI) and createPlan snapshots/freezes it. Minimally validated + force-marked
// reference/experimental so it can never be silently treated as a hospital-APPROVED active protocol
// (the activation gate in _onco_store.js still blocks confirm→active for it — assign stays a draft plan).
function clientProtocolTemplate(t) {
  if (!t || typeof t !== "object") return null;
  var r = t.regimen;
  if (!t.id || !r || !Array.isArray(r.drugs) || !r.drugs.length) return null;
  return Object.assign({}, t, { lifecycleState: "reference", experimental: true, _clientSupplied: true });
}
// ONCQIS Phase B: the PURE recommendation engine (onco-recommend.js, root JS, UMD default import -
// same shape as `import Engine from "../followcare-engine.js"`). Standard Protocols are the new-schema
// kb/schema/standard-protocol.schema.json objects; only status==="ACTIVE" are ever recommended, and
// none are published ACTIVE yet, so activeStandardProtocols() is [] for now (honest, not fabricated).
import ONCORECOMMEND from "../../../onco-recommend.js";
/* The ward's MAR clock, from org config only: the same four values the schedule and nurse-worklist routes pass. */
function wsqSchedule(c) {
  return { marTimes: (c && c.marTimes) || null, offsetMinutes: Number.isFinite(c && c.utcOffsetMinutes) ? c.utcOffsetMinutes : undefined,
    timeZone: (c && c.timeZone) || undefined, graceMinutes: Number.isFinite(c && c.marGraceMinutes) ? c.marGraceMinutes : undefined };
}
/* Bilingual prints (owner decision 2026-09-15): whether this hospital offers a second language on the patient's
 * prescription and discharge summary prints, and the clock their dates are written in. Display facts from org
 * config only; English is always printed whole. India without a configured offset is IST, as elsewhere here. */
/* ONE PRICE TABLE FOR THE WARD BILL (LT-30). Where the Price list exists (the clinic billing store is on), it is the
 * ONLY price table: the retest of 2026-09-16 found "Specimen collection 60" billed while the Price list said "No
 * prices set yet", because the demo seed had written fabricated prices into wardsynq.tariff, a configuration blob no
 * screen shows. A price nobody can see on the Price list is not the hospital's price, so it prices nothing and the
 * item is listed as "no price set". The configured tariff remains the price table only for a deployment with no
 * Price list store at all. An unreadable price list is an error, never an empty one. */
async function wsqTariff(env, orgId, wsqCfg) {
  if (!BILL.billingEnabled(env)) return { table: tariffTable((wsqCfg && wsqCfg.tariff) || null, []), error: null };
  try { return { table: tariffTable(null, await BILL.listTariff(env, orgId)), error: null }; }
  catch { return { table: {}, error: "The price list could not be read, so prices cannot be checked." }; }
}
/* LT-15: what a ward can order, from the Price list, the hospital's order sets and the built-in common tests. A Price
 * list that cannot be read leaves the rest of the list usable and says so; it never blocks an order. */
async function wsqInvestigationCatalogue(env, orgId, wsqCfg) {
  const sets = (wsqCfg && wsqCfg.orderSets) || [];
  if (!BILL.billingEnabled(env)) return { entries: investigationCatalogue([], sets), error: null };
  try { return { entries: investigationCatalogue(await BILL.listTariff(env, orgId), sets), error: null }; }
  catch { return { entries: investigationCatalogue([], sets), error: "The price list could not be read, so its tests are not on this list right now." }; }
}
/* PURE. A report's period (LT-38): `from`/`to` as a date (YYYY-MM-DD, a whole day on the hospital's clock) or an ISO
 * instant; both absent means the last 7 days up to now. Returns {from, to} as ISO instants, or {error}. */
function reportRange(fromQ, toQ, wsqCfg, nowMs) {
  const offsetMs = (Number.isFinite(wsqCfg && wsqCfg.utcOffsetMinutes) ? wsqCfg.utcOffsetMinutes : 330) * 60000;
  const at = (v, endOfDay) => {
    const s = String(v || "").trim();
    if (!s) return null;
    const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s + "T00:00:00.000Z") - offsetMs + (endOfDay ? 86400000 - 1 : 0) : Date.parse(s);
    return Number.isFinite(t) ? t : NaN;
  };
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  let from = at(fromQ, false), to = at(toQ, true);
  if (Number.isNaN(from) || Number.isNaN(to)) return { error: "from and to must be dates (YYYY-MM-DD)." };
  if (to === null) to = now;
  if (from === null) from = to - 7 * 86400000;
  if (from > to) return { error: "from is after to." };
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}
function wsqPrintSettings(org) {
  const c = (org && org.wardsynq) || {};
  return { languagesEnabled: !!(c.printLanguages && c.printLanguages.enabled === true), timeZone: (typeof c.timeZone === "string" && c.timeZone) || null,
    utcOffsetMinutes: Number.isFinite(c.utcOffsetMinutes) ? c.utcOffsetMinutes : (org && org.region === "US" ? null : 330) };
}
/* The printed labels' settings: each label's size in mm, and the hospital's clock for the times printed on them. */
function wsqLabelSettings(org) {
  const p = wsqPrintSettings(org);
  return { sizes: labelSizesOf(org && org.wardsynq && org.wardsynq.labelSizes), timeZone: p.timeZone, utcOffsetMinutes: p.utcOffsetMinutes };
}
function activeStandardProtocols() { return Object.keys(ONCO_PROTOCOLS).map(function (k) { return ONCO_PROTOCOLS[k]; }).filter(function (p) { return p && p.status === "ACTIVE"; }); }

const CORS_ORIGINS = ["https://localhost", "capacitor://localhost", "http://localhost", "ionic://localhost", "https://stewardmd.in", "https://www.stewardmd.in", "https://wardsynq.com", "https://www.wardsynq.com"];
function corsHeaders(request) {
  const o = request.headers.get("Origin") || ""; const h = { "Vary": "Origin" };
  if (CORS_ORIGINS.indexOf(o) >= 0) { h["Access-Control-Allow-Origin"] = o; h["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS"; h["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-App-Token, X-Admin-Token, X-Staff-Token, X-Offline-Created-At, X-Offline-Conflict-Reason, X-Firebase-AppCheck"; h["Access-Control-Max-Age"] = "86400"; }
  return h;
}
/* `extra` is optional response headers. Added for TASK 9.15's 429s: a rate-limit refusal without a
 * Retry-After is a refusal a client has to guess at, and guessing means retrying immediately. Shaped
 * like fhirJson's own `extra` argument below so there is one convention, and every existing
 * three-argument caller is unaffected. */
/* Plan item 16: a Server-Sent Events stream of the hospital's queue revision. The first event is the current
 * revision; another follows each time it moves. The stream ends after LIVE_TICKS polls of one small document (a
 * Worker's subrequests are counted) and the client reconnects; a comment line keeps idle proxies from closing it.
 * No patient data: { rev } only. */
function liveStream(env, hospitalId, request) {
  const ms = Number(env && env.QUEUE_LIVE_MS) || 2000, ticks = Number(env && env.QUEUE_LIVE_TICKS) || 150;
  const enc = new TextEncoder(), { readable, writable } = new TransformStream(), w = writable.getWriter();
  (async () => {
    let last = null;
    try {
      await w.write(enc.encode("retry: 1000\n\n"));
      for (let i = 0; i < ticks; i++) {
        let rev = last;
        try { rev = await Q.liveRev(env, hospitalId); } catch (e) {}
        if (rev !== last) { await w.write(enc.encode("data: " + JSON.stringify({ rev }) + "\n\n")); last = rev; }
        else if (i % 10 === 9) await w.write(enc.encode(": keep-alive\n\n"));
        await new Promise((r) => setTimeout(r, ms));
      }
    } catch (e) { /* the board went away */ }
    try { await w.close(); } catch (e) {}
  })();
  return new Response(readable, { status: 200, headers: Object.assign({ "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" }, corsHeaders(request)) });
}
function json(obj, status, request, extra) { return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, corsHeaders(request), extra || {}) }); }
/* FHIR's own media type, on every FHIR response including errors. The CapabilityStatement declared
 * application/fhir+json while the route served application/json, and a strict client rejects that
 * mismatch - which is how "we have a FHIR endpoint" turns out to mean "we have JSON". A single
 * resource carries its ETag as a weak validator over versionId, so If-Match round-trips to the
 * record service's expectedVersion. */
function fhirJson(obj, status, request, extra) {
  const h = Object.assign({ "Content-Type": "application/fhir+json; charset=utf-8", "Cache-Control": "no-store" }, corsHeaders(request));
  if (obj && obj.meta && obj.meta.versionId && obj.resourceType !== "Bundle") h.ETag = `W/"${obj.meta.versionId}"`;
  if (obj && obj.meta && obj.meta.lastUpdated && obj.resourceType !== "Bundle") { const d = new Date(obj.meta.lastUpdated); if (!isNaN(d)) h["Last-Modified"] = d.toUTCString(); }
  Object.assign(h, extra || {});
  return new Response(JSON.stringify(obj), { status: status || 200, headers: h });
}
async function readBody(request) { try { return await request.json(); } catch (e) { return {}; } }

/* An authorization refusal, in words the person at the front desk can act on.
 *
 * authorizeOrgAccess already knows which refusal this is; every caller used to flatten it to
 * "forbidden", so the commonest failure by far - a member whose role defaulted to "viewer", which
 * holds queue.view and nothing else - looked identical to being signed out or in the wrong clinic.
 * The role is included because the owner's next question is always "what role does she have?".
 * Carries no patient data: an org id and a role name only. */
const AZ_SAY = {
  org_not_found: "That clinic no longer exists, or the app is pointed at the wrong one.",
  not_a_member: "You are not on this clinic's staff list. Ask the owner to add you.",
  org_mismatch: "You are signed in to a different clinic. Sign out and sign in to this one.",
  out_of_scope: "Your access is limited to certain departments or rooms, and this patient is outside it.",
  forbidden: "Your role does not allow that. Ask the owner to grant a role that does.",
};
/* WHAT THE PERSON WAS ACTUALLY REFUSED, in words they use for the job.
 *
 * This is the shared refusal for EVERY permission failure in the product, and its wording was
 * hardcoded to "cannot check patients in" - a phrase from the outpatient check-in desk. So a nurse
 * refused a clinical note was told she could not check patients in, a pharmacist refused a chart
 * was told the same, and so was everyone else. The message named an action nobody had attempted,
 * which is worse than saying nothing: it sends the owner to change the wrong thing.
 *
 * The capability now travels on the refusal (_opd_org.js), and these are the plain-English words
 * for each. A capability with no entry falls back to the generic sentence rather than inventing a
 * description of itself. */
const CAP_SAY = {
  "queue.view": "see the patient list", "queue.add": "register or add a patient",
  "queue.status": "move a patient through the queue", "queue.assign": "assign a patient to a clinician",
  "emr.view": "open a patient's chart", "emr.vitals": "record observations",
  "emr.treat": "prescribe or write in a chart", "order.read": "see a patient's orders",
  "order.verify": "verify an order", "order.dispense": "dispense medicines",
  "lab.result": "release a result", "billing.view": "see billing", "billing.charge": "take payment",
  "staff.admin": "manage staff and roles", "analytics.view": "see reports",
  "him.roi": "release records to a third party", "incident.report": "file an incident report",
  "incident.investigate": "investigate incidents", "dpdp.manage": "manage privacy notices, data requests and breaches",
  "infection.control": "confirm infections and review surgical prophylaxis", "quality.audit": "keep quality audits, drills and registers",
  "formulary.manage": "change the formulary",
};
function azRefusal(az) {
  const reason = (az && az.reason) || "forbidden";
  const out = { ok: false, error: reason, message: AZ_SAY[reason] || AZ_SAY.forbidden };
  if (az && az.role) {
    out.role = az.role;
    if (reason === "forbidden") {
      const doing = CAP_SAY[az.cap] ? " " + CAP_SAY[az.cap] : "";
      out.message = 'Your role here is "' + az.role + '", which cannot' + (doing || " do that") +
        (az.role === "viewer" ? " - a member with no role granted is read-only." : ".") +
        " Ask the owner to change it.";
    }
  }
  return out;
}
/* A registration the token rules refused (D7/D14): a department that is not this hospital's, no department
 * where each department numbers separately, a department with no prefix, or contention. The desk gets the
 * engine's own sentence, because each has a different fix, and no ticket and no number exist. `request` is
 * bound where it is used. */
const TOKEN_SAY = {
  department_not_found: "That department is not an active department of this hospital.",
  token_department_required: "Choose a department to give a token. Each department in this hospital numbers its own tokens.",
  token_prefix_missing: "This department has no token prefix, so its numbers would collide with another department's. An administrator sets one under Admin Center, Hospital, OPD token numbers.",
  token_contention: "Another desk registered at the same moment. Try again.",
  bad_offline_token: "That offline token was not reserved by a desk of this hospital today.",
  offline_token_used: "This offline token is already in the queue.",
};
function tokenRefusalFor(request) {
  return (e) => json({ ok: false, error: e.message, message: TOKEN_SAY[e.message] || e.detail || "The patient could not be added to the queue.", ...(e.departmentName ? { department: e.departmentName } : {}) }, e.status, request);
}
function today() { try { return new Date().toISOString().slice(0, 10); } catch (e) { return ""; } }

const staffEnabled = (env) => env && env.QUEUE_STAFF_ENABLED === "1";
// Oncology treatment-plan writes (Phase 2) - mirrors emrWriteEnabled in functions/api/ghis/[[path]].js:
// inert (501, never touches Firestore) until the owner sets QUEUE_ONCO_WRITE=1 server-side.
function oncoWriteEnabled(env) { return !!(env && env.QUEUE_ONCO_WRITE === "1"); }
function isOwnerEmail(env, email) { try { return !!(email && ownerEmails(env).indexOf(email) > -1); } catch (e) { return false; } }
// Resolve the employeeId behind a GHIS session token (staff identity). Reads GHIS_KV directly — a 3-line
// mirror of the ghis proxy's getSession, avoiding a heavyweight cross-import.
async function ghisUserId(env, token) {
  if (!token || !env.GHIS_KV) return "";
  try { const raw = await env.GHIS_KV.get("sess:" + token); if (!raw) return ""; return String(JSON.parse(raw).userId || ""); } catch (e) { return ""; }
}
/* Where a chart's actor id is looked up (functions/_wardsynq/staff-identity.js membersForIds): an account through its
 * sign-in email, an Access sign-in by the hash identify() makes, and one member row read directly, all within orgId. */
function staffDirectory(env, orgId) {
  return {
    accountEmail: (id) => ORG.accountEmail(env, id),
    accessIdOf: async (email) => "cfa:" + (await sha256hex(String(email).toLowerCase())),
    getMember: (identity) => ORG.getMembership(env, orgId, identity),
  };
}
// The one identity entry point. AUTHORITY is never decided here — a session only proves WHO you are;
// what you may do is org-membership (authorizeOrg) server-side. Global role is "admin" only for a
// StewardMD owner, "doctor" for a signed-in StewardMD doctor (their own legacy session), else "viewer".
// NO hard-coded admin/GHIS ids, NO QUEUE_STAFF_ADMIN_IDS bootstrap (retired in Phase 5).
async function resolveActor(request, env) {
  const who = await identify(request, env);
  if (who && !who.guest) {
    const owner = isOwnerEmail(env, who.email);
    // Patient-facing name = the Firebase displayName ("Dr Manoj"), NEVER the email (no email exposure to patients).
    return { kind: "firebase", id: who.id, email: who.email || "", isOwner: owner, role: owner ? "admin" : "doctor", hospitalId: "", name: who.name || "Doctor" };
  }
  if (staffEnabled(env)) {
    const tok = request.headers.get("X-Staff-Token") || (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (tok) {
      // 1. StewardMD-native staff session (email/PIN login) — signed HMAC, org-bound. Authority via q_members.
      const ss = await verifyStaffSession(env, tok, Date.now());
      /* A reset, a disable, or a new PIN/password ends every session issued before it. Without this a
       * leaked PIN, once reset, still opened the ward for the rest of a 12-hour session. A member row
       * that cannot be read leaves the session to authorizeOrg, which refuses it anyway. */
      const ssMember = ss ? await ORG.getMemberAuth(env, ss.orgId, ss.identity) : null;
      if (ss && sessionRevoked(ss, ssMember)) return null;
      if (ss) {
        /* The hospital may require two-step sign-in for some roles. A member of such a role who has not
         * set it up gets a session that can do exactly one thing: set it up (see the gate after
         * resolveActor). Refusing the sign-in outright would leave them no way to comply.
         * ponytail: one org read per staff request; cache per isolate if request volume makes it matter. */
        let mfaSetupOnly = false;
        if (ssMember && !ssMember.mfaEnabled) {
          const ssOrg = await ORG.getOrg(env, ss.orgId);
          mfaSetupOnly = !!(ssOrg && ssOrg.security && ssOrg.security.requireTwoStepRoles.indexOf(ssMember.role) >= 0);
        }
        return { kind: "staff", id: ss.identity, orgId: ss.orgId, role: "viewer", name: ss.identity, ghisToken: "", mfaSetupOnly };
      }
      // 2. GHIS session — an identity provider only; it maps into org membership, never a global elevation.
      const eid = await ghisUserId(env, tok);
      if (eid) return { kind: "ghis", id: "ghis:" + eid, employeeId: eid, role: "viewer", name: eid, hospitalId: "", ghisToken: tok };
    }
  }
  return null;
}
// Session access: a doctor may only touch their OWN session; owner/admin any; staff any session in THEIR
// hospital (hospital-scoped). Read `cap` is checked by the caller via requireCap.
async function loadSessionFor(env, sessionId, actor, request) {
  // request is required: json() builds CORS headers from it, and without it every refusal here threw a raw 500.
  const s = sessionId ? await Q.getSession(env, sessionId) : null;
  if (!s) return { err: json({ ok: false, error: "not_found" }, 404, request) };
  if (actor.kind === "firebase") {
    if (actor.isOwner || s.doctorUid === actor.id) return { s };   // owner any; doctor only their own session
    return { err: json({ ok: false, error: "forbidden" }, 403, request) };
  }
  // staff (ghis/pin/email): must be an ACTIVE member of the session's ORG (cap+scope via requireSessionCap).
  const az = await ORG.authorizeOrg(env, actor, s.orgId || s.hospitalId, null);
  if (!az.ok) return { err: json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request) };
  return { s };
}
// Capability + scope for a session op: Firebase (owner/doctor) via global role; staff via the session's
// org membership + room/dept scope. Throws a 403/404-shaped error (caught by the router).
async function requireSessionCap(env, actor, s, cap) {
  if (actor.kind === "firebase") { requireCap(actor.role, cap); return; }
  const az = await ORG.authorizeOrg(env, actor, s.orgId || s.hospitalId, cap, { roomId: s.roomId, departmentId: s.department });
  if (!az.ok) throw Object.assign(new Error(az.reason || "forbidden"), { status: az.reason === "org_not_found" ? 404 : 403 });
}
// Capability for an org-level op named by a raw orgId/hospitalId (board, session create).
async function requireOrgOrGlobal(env, actor, orgId, cap, resourceOwnerUid) {
  if (actor.kind === "firebase") {
    // A global "doctor" role is NOT tenant membership. When the resource is owned by a specific doctor
    // (onco plans carry doctorUid), a non-owner Firebase doctor may only touch their OWN resource -
    // otherwise any signed-in doctor could read/write another clinic's plan by id. When no owner uid is
    // passed (org-level ops like a board), behaviour is unchanged: cap-only.
    if (resourceOwnerUid !== undefined && resourceOwnerUid !== null && resourceOwnerUid !== "" && !actor.isOwner && String(resourceOwnerUid) !== String(actor.id)) {
      throw Object.assign(new Error("forbidden"), { status: 403 });
    }
    /* SEC-07: every signed-in account is a global "doctor", which is not membership of a hospital. The
     * global role covers only a doctor's own practice (no org by that id, e.g. "manual"); a real org
     * needs ownership or membership, like every other org route. */
    if (actor.isOwner || !orgId || !(await ORG.getOrg(env, orgId))) { requireCap(actor.role, cap); return; }
  }
  const az = await ORG.authorizeOrg(env, actor, orgId, cap);
  if (!az.ok) throw Object.assign(new Error(az.reason || "forbidden"), { status: az.reason === "org_not_found" ? 404 : 403 });
}
async function ticketView(env, tickets) { return Q.decorateForDoctor(env, tickets); }
const ACTIVE = ["registered", "waiting", "called", "in_consultation", "at_diagnostics"];
const WAITING = ["registered", "waiting", "called"];
// The nurse-station board for an org: each room (its resolved-doctor session) with count + status, plus
// the central unassigned pool. Status uses the org's CONFIGURABLE thresholds (Phase 3), not hard-codes.
async function boardForOrg(env, org, date) {
  const rooms = await ORG.listRooms(env, org.id);
  let brand = null;
  try { brand = await brandingFor(env, org.id); } catch (e) {}
  const effectiveOrgName = (brand && brand.clinicName) || org.name || "";
  const hasLogo = !!(brand && brand.ext);
  const members = await ORG.listMembers(env, org.id).catch(() => []);
  const memberMap = new Map();
  for (const m of (members || [])) {
    if (m.identity) memberMap.set(normDocId(m.identity), m.displayName || m.name || "");
  }
  const out = [];
  /* Unpaid orders by the keys a ticket is found by (its id, its patient). An order carries BOTH (the console's
   * consultation fee is raised with the MRN and the ticket), so a ticket sums each order ONCE: adding the two
   * lookups showed a 500 fee as 1000 unbilled, and Quick Pay asked the patient for that. */
  const unbilledByKey = new Map();
  let paidPatients = new Set();
  try {
    const bQ = await BILL.billingQueue(env, org.id);
    (bQ.orders || []).forEach((o) => {
      for (const k of [o.patientId, o.ticketId]) if (k) { if (!unbilledByKey.has(k)) unbilledByKey.set(k, new Set()); unbilledByKey.get(k).add(o); }
    });
    const { rows: paidOrders } = await readAll(env, "q_orders", [{ field: "orgId", value: org.id }, { field: "status", value: "paid" }], 500).catch(() => ({ rows: [] }));
    (paidOrders || []).forEach((r) => {
      const f = r.fields || {};
      if (f.patientId) paidPatients.add(f.patientId);
      if (f.ticketId) paidPatients.add(f.ticketId);
    });
  } catch (e) {}
  const annotateTickets = (tickets) => {
    return (tickets || []).map((t) => {
      const pid = t.mrn || t.ghisPatientId || t.id;
      const mine = new Set([...(unbilledByKey.get(t.id) || []), ...((pid && unbilledByKey.get(pid)) || [])]);
      let unbilled = 0; for (const o of mine) unbilled += (o.unitPrice || 0) * (o.qty || 1);
      const isPaid = !unbilled && (paidPatients.has(t.id) || (pid && paidPatients.has(pid)));
      return Object.assign({}, t, {
        billingStatus: unbilled > 0 ? "unbilled" : (isPaid ? "paid" : ""),
        unbilledAmount: unbilled
      });
    });
  };
  for (const rm of rooms) {
    const doctorUid = resolveRoomDoctor(rm);
    const a = rm.assignment || {};
    const docName = rm.doctorName || a.doctorName || (doctorUid ? memberMap.get(normDocId(doctorUid)) : "") || (doctorUid && normDocId(doctorUid) === normDocId(org.ownerUid) ? (org.doctorName || "") : "") || null;
    let tickets = [], sess = null;
    if (doctorUid) { sess = await Q.getOrCreateRoomSession(env, org, rm, date, docName || ""); if (sess) tickets = (await Q.listTickets(env, sess.id)).filter((t) => ACTIVE.indexOf(t.status) > -1); }
    const waiting = tickets.filter((t) => WAITING.indexOf(t.status) > -1).length;
    const inConsult = tickets.some((t) => t.status === "in_consultation");
    out.push({ room: rm, doctorUid: doctorUid || null, doctorName: docName, sessionId: sess ? sess.id : null, waiting: waiting,
      status: doctorUid ? roomStatus(waiting, inConsult, org.thresholds) : "unavailable", tickets: annotateTickets(await ticketView(env, orderRoomView(tickets))) });
  }
  const pool = await Q.getOrCreatePoolSession(env, org, date);
  const poolTickets = (await Q.listTickets(env, pool.id)).filter((t) => WAITING.indexOf(t.status) > -1);
  return {
    mode: org.mode,
    orgName: effectiveOrgName,
    orgCode: org.code,
    hasLogo: hasLogo,
    thresholds: org.thresholds,
    telehealth: TELE.telehealthSettings(org, env).on,   // video visits offered only when the hospital named a video server
    opdBillingMode: org.opdBillingMode || "pay_first",
    defaultConsultationFee: org.defaultConsultationFee || 0,
    rooms: out,
    pool: annotateTickets(await ticketView(env, orderQueue(poolTickets))),
    poolSessionId: pool.id
  };
}
// Org config → OPD connector. Read from env OPD_CONNECTORS (JSON: { "<hospitalId>": "ghis", "*": "..." });
// native by default. NO hard-coded GHIS org/user id — a hospital is wired to a connector purely by config.
// (Phase 3 moves this to per-clinic records; the shape { id, mode, connectorId } is stable.)
function opdOrgFor(env, hospitalId) {
  let map = {}; try { map = JSON.parse((env && env.OPD_CONNECTORS) || "{}"); } catch (e) { map = {}; }
  const cid = map[hospitalId] || map["*"] || null;
  return { id: hospitalId || "", mode: cid ? "connect" : "native", connectorId: cid };
}

/* Is patient-document storage actually reachable? Settings being present is not the question - wrong
 * keys, a wrong bucket or a wrong endpoint all look "configured". So it saves, reads back and deletes
 * one fixed 2-byte object (never patient data, never a growing key), and says only "ok", "not
 * configured" or which step failed with the provider's status. Cached per isolate for ten minutes so
 * a public endpoint cannot be used to run up storage calls. */
let docProbeCache = null;
const tickLogKey = (tenantId) => `wsq:tick:last:${tenantId}`;
/* The scheduled backup's last outcome per hospital, for System health: outcome codes and this codebase's own
 * sentences only, never a provider's response. The durable evidence is the BackupRun and RestoreTest records. */
const backupLogKey = (tenantId) => `wsq:backup:last:${tenantId}`;
/* One hospital's scheduled backup pass (backup-schedule.js), logged, and a failure pushed to its administrators
 * at most once a day per failure code. A hospital with no destination is logged as not configured, not alerted:
 * System health says so every time it is opened. */
async function wsqBackup(env, org, mig) {
  const gate = await rateHit({ kv: env && env.MAIK_KV }, { key: `backup:${mig.tenantId}`, limit: 1, windowMs: 1800000 });
  if (!gate.allowed) return null;
  const r = await backupHospital({ repository: wsqRecordDeps(env, mig.tenantId).repository, tenantId: mig.tenantId, env });
  let prev = null;
  if (env.MAIK_KV) { try { const v = await env.MAIK_KV.get(backupLogKey(mig.tenantId)); prev = v ? JSON.parse(v) : null; } catch { prev = null; } }
  const failed = !r.ok && !r.notConfigured;
  const entry = {
    at: r.at, ok: !!r.ok, notConfigured: !!r.notConfigured, setup: r.setup || null, message: r.ok ? null : r.message || null,
    backup: r.backup || null, pruned: r.pruned || 0, restoreTest: r.restoreTest ? r.restoreTest.outcome : null,
    lastFailure: failed ? { at: r.at, step: r.step, error: r.error, message: r.message } : (prev && prev.lastFailure) || null,
    alert: prev && prev.alert ? prev.alert : null,
  };
  if (failed && !(prev && prev.alert && prev.alert.error === r.error && String(prev.alert.at).slice(0, 10) === String(r.at).slice(0, 10))) {
    try { entry.alert = { at: r.at, error: r.error, ...(await alertAdmins(env, org, failureAlert(org.name, r))) }; }
    catch { entry.alert = { at: r.at, error: r.error, sent: 0, total: 0, reason: "ALERT_FAILED" }; }
  }
  if (env.MAIK_KV) await env.MAIK_KV.put(backupLogKey(mig.tenantId), JSON.stringify(entry), { expirationTtl: 90 * 86400 }).catch(() => {});
  if (failed) console.error("wsq backup failed", mig.tenantId, r.step, r.error);
  return r;
}
/* One outpatient prescription, checked: the same call for the screen's question and for the write's own. */
async function opdRxCheck(request, env, wOrg, tenantId, ticket, rx) {
  const w = (wOrg && wOrg.wardsynq) || {};
  return checkOpdPrescription(request, env, { ticket, rx, tenantId, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, tenantId),
    rulePack: await orderEntryRulePack(env), lactationWindowDays: w.lactationWindowDays });
}
/* The one stock location the laboratory's own authority reaches (reagents and consumables). */
const LAB_STOCK_LOCATION = "Laboratory";
/* A RELEASED RESULT IS CHECKED AGAINST THE CRITICAL LIMITS, ALWAYS. openCriticalLoops was only
 * reachable through /ward/flag-critical, which nothing called - so a potassium of 7 released
 * through the laboratory screen opened no critical-result loop and alerted nobody. The loops are
 * now opened straight after the write, against the report ON THE RECORD (not the request body) and
 * with the site's own limits, so no client can release a result without it being checked. A failure
 * to open them is reported on the release, never swallowed: a result that could not be checked must
 * not read as a result that was checked and found normal. Shared by a typed release and an analyser's. */
async function wsqReleaseCriticalCheck(request, env, deps, wOrg, mig, wsqCfg, reportId, idempotencyKey) {
  try {
    const crit = await openCriticalLoops(request, env, {
      ...deps, reportId,
      limits: (wsqCfg && wsqCfg.criticalLimits) || null,
      notifyDeps: notifyDepsFor(env, wOrg, mig.tenantId, deps.recordDeps.repository),
      idempotencyKey: idempotencyKey ? idempotencyKey + ":critical" : null,
    });
    return crit && crit.ok
      ? { checked: true, opened: crit.opened != null ? crit.opened : (crit.loops || []).length, loops: crit.loops || [], ...(crit.uncomparable ? { uncomparable: crit.uncomparable } : {}) }
      : { checked: false, error: (crit && (crit.error || crit.detail)) || "critical_check_failed" };
  } catch (e) {
    return { checked: false, error: "critical_check_failed" };
  }
}
/* Observations (or a lactate) just went onto the record: is this a NEWS2 or a sepsis screen somebody must be
 * told about? Always after the write and never able to undo it; the answer goes back with the save. */
async function wsqDeteriorationCheck(env, wOrg, mig, deps, patientId) {
  const repository = deps.recordDeps.repository;
  return checkDeterioration({ repository, tenantId: mig.tenantId, patientId, notifyDeps: notifyDepsFor(env, wOrg, mig.tenantId, repository) });
}
async function wsqLactateCheck(env, wOrg, mig, deps, reportId) {
  try {
    const patientId = await lactateReportPatient(deps.recordDeps.repository, mig.tenantId, reportId);
    return patientId ? await wsqDeteriorationCheck(env, wOrg, mig, deps, patientId) : null;
  } catch (e) { return { checked: false, say: "The result was saved, but the sepsis screen could not be checked against it." }; }
}
/* ONE HOSPITAL'S BACKGROUND PASS, from either trigger: ordinary ward traffic, or the worker's cron through
 * /ops/tick-all (S3 P0, so a quiet hospital at 03:00 still escalates). The same two-minute gate serves
 * both, so the two triggers never double-run a hospital. Returns null when the gate said not yet. */
/** Credential expiry alerts (hr-records.js) and patient reminders and survey invitations (patient-messaging.js). */
async function engagementTick(env, org, mig, repository) {
  const gate = await rateHit({ kv: env && env.MAIK_KV }, { key: `engage:${mig.tenantId}`, limit: 1, windowMs: 600000 });
  if (!gate.allowed) return null;
  const wsqCfg = (org && org.wardsynq) || {};
  const alerts = await runCredentialAlerts({ repository, tenantId: mig.tenantId, wsqCfg });
  let messages = { ok: true, skipped: "off" };
  if (commsSettingsOf(wsqCfg.patientComms).enabled || (wsqCfg.feedback && wsqCfg.feedback.enabled === true)) {
    messages = await runPatientMessaging({ repository, tenantId: mig.tenantId, orgId: org.id, orgName: org.name, commsCfg: wsqCfg.patientComms, feedbackCfg: wsqCfg.feedback,
      off: wsqCfg.utcOffsetMinutes != null ? Number(wsqCfg.utcOffsetMinutes) || 0 : 330, ports: await commsPorts(env, org, repository, mig.tenantId) });
  }
  if (!alerts.ok || !messages.ok) console.error("wsq engagement tick", mig.tenantId, JSON.stringify({ alerts: alerts.error || null, messages: messages.error || null }));
  return { alerts, messages };
}
async function wsqTick(env, org, mig) {
  const gate = await rateHit({ kv: env && env.MAIK_KV }, { key: `tick:${mig.tenantId}`, limit: 1, windowMs: 120000 });
  if (!gate.allowed) return null;
  const wsqCfg = (org && org.wardsynq) || null;
  const repository = wsqRecordDeps(env, mig.tenantId).repository;
  /* P2.17: the chain head is anchored at most once an hour per hospital, beside the
   * two-minute tick gate. Hourly, not per tick: anchors are compared one by one, so an
   * anchor per tick would grow the log without adding evidence. The gate failing open only
   * means an extra anchor attempt; anchorHead() itself skips a head it already holds. */
  let anchorStores;
  try {
    const anchorGate = await rateHit({ kv: env && env.MAIK_KV }, { key: `audit-anchor:${mig.tenantId}`, limit: 1, windowMs: 3600000 });
    anchorStores = anchorGate.allowed ? anchorStoresFor(env) : null;
  } catch { anchorStores = null; }
  const t = await runTick(repository, mig.tenantId, { policy: (wsqCfg && wsqCfg.criticalEscalation) || null, notifyDeps: notifyDepsFor(env, org, mig.tenantId, repository), anchorStores: anchorStores || undefined, orgAuditChain: org && org.id ? orgAuditChain(env, org.id) : undefined, consumers: { ...exportConsumers({ repository, tenantId: mig.tenantId, store: documentStoreFromEnv(env), env }), ...webhookConsumers({ repository, tenantId: mig.tenantId, env, orgId: org.id }) } });
  /* Gap wave 2026-09-16: credential expiry alerts and patient reminders ride the same tick, after the critical results, at most once per ten
   * minutes per hospital. A failure here is logged by tenant id only and never stops the critical-result tick. */
  try { await engagementTick(env, org, mig, repository); }
  catch (e) { console.error("wsq engagement tick failed", mig.tenantId); }
  /* P2.15: the last run is kept (outcome flags only, no error text) so System health can say
   * whether escalation is actually running rather than assume it. P2.17: the anchor outcome
   * rides along the same way. A run that did not attempt an anchor carries the previous
   * run's anchor fields forward, so one failed hourly attempt stays visible until the next
   * attempt replaces it instead of being cleared two minutes later by a run that skipped. */
  if (env.MAIK_KV) {
    let prevAnchor = null;
    try { const prev = await env.MAIK_KV.get(tickLogKey(mig.tenantId)); prevAnchor = prev ? JSON.parse(prev) : null; } catch { prevAnchor = null; }
    const entry = { at: t.at, criticalsFailed: !!(t.criticals && t.criticals.error), outboxFailed: !!(t.outbox && t.outbox.error) };
    if (t.anchor && t.anchor.status !== "skipped") {
      entry.anchorFailed = !!t.anchor.error;
      entry.anchorStatus = t.anchor.error ? (t.anchor.failedIn ? `failed in ${t.anchor.failedIn}` : "failed") : t.anchor.status;
      entry.anchorAt = t.anchor.at || t.at;
    } else if (prevAnchor && (prevAnchor.anchorFailed || prevAnchor.anchorStatus)) {
      entry.anchorFailed = !!prevAnchor.anchorFailed;
      entry.anchorStatus = prevAnchor.anchorStatus;
      entry.anchorAt = prevAnchor.anchorAt;
    }
    await env.MAIK_KV.put(tickLogKey(mig.tenantId), JSON.stringify(entry), { expirationTtl: 30 * 86400 }).catch(() => {});
  }
  if ((t.criticals && t.criticals.error) || (t.outbox && t.outbox.error)) console.error("wsq tick", mig.tenantId, JSON.stringify({ criticals: t.criticals && t.criticals.error, outbox: t.outbox && t.outbox.error }));
  if (t.anchor && t.anchor.error) console.error("wsq tick anchor failed", mig.tenantId);
  return t;
}
/* S3 P0: a member's phones stop receiving alerts when their access is reset, their PIN or password
 * changes, they are disabled or removed, or they sign out everywhere. Audited under the hospital. A
 * failure is returned, never swallowed: an access change that left a phone still receiving alerts is
 * not a success. */
async function unbindMemberDevices(env, orgId, identity, actorId) {
  const dir = directoryFromEnv(env);
  if (!dir) return { ok: true, removed: 0, store: "none" };
  try {
    const r = await dir.unbind(orgId, identity);
    if (r.removed) await ORG.auditLogin(env, orgId, actorId, "push:devices_unbound", String(identity) + " x" + r.removed);
    return { ok: true, removed: r.removed };
  } catch (e) {
    return { ok: false, error: "push_unbind_failed" };
  }
}
/* P2.17 ANCHOR STORE. The audit-chain head anchored someplace a database write cannot move: KV is a
 * separate trust domain from D1 (different binding, different credentials). The domain logic only
 * needs {get, put} on strings, so this adapter keeps Cloudflare out of audit-chain.js. Anchors are
 * written with NO expiry: unlike the tick log, an anchor must still be there when it is compared.
 * Null when KV is not bound: without a second trust domain there is nothing worth anchoring to. */
const auditAnchorStore = (kv) => (!kv || typeof kv.get !== "function" || typeof kv.put !== "function") ? null
  : { name: "KV", get: (key) => kv.get(key), put: (key, value) => kv.put(key, value) };
/* G12: the second outside anchor, neither D1 nor KV (Firestore, behind the same {name, get, put} port).
 * Both chains are anchored into, and compared against, every store here. */
const anchorStoresFor = (env) => [auditAnchorStore(env && env.MAIK_KV), firestoreAnchorStore(env)].filter(Boolean);
async function documentStorageProbe(env) {
  const store = documentStoreFromEnv(env);
  if (!store) return { state: "not_configured" };
  if (docProbeCache && Date.now() - docProbeCache.at < 10 * 60 * 1000) return docProbeCache.result;
  let result;
  try {
    const key = "_health/probe";
    await store.put(key, new Uint8Array([111, 107]), "application/octet-stream");
    const got = await store.get(key);
    if (!got || got.bytes.length !== 2) throw Object.assign(new Error("read back nothing"), { op: "get" });
    await store.delete(key);
    result = { state: "ok" };
  } catch (e) {
    // The provider's own error code (e.g. InvalidArgument, SignatureDoesNotMatch, NoSuchBucket): never a setting or a key.
    const code = e && typeof e.detail === "string" && (e.detail.match(/<Code>([A-Za-z]{1,60})<\/Code>/) || [])[1];
    result = { state: "failed", step: (e && e.op) || "unknown", providerStatus: (e && e.status) || null, providerCode: code || null };
  }
  docProbeCache = { at: Date.now(), result };
  return result;
}

/* Routes that run before staff authentication because each carries its own proof (PIN or password with lockouts, a
 * signed link or ticket token, a gateway signature, a connector key) or serves only public data. Their callers are
 * browsers, patients and other servers, none of which can attest. Keep this in step with the routes above resolveActor. */
function queueSelfProved(method, seg, sub, url) {
  const t = !!url.searchParams.get("t");
  if (method === "POST") return (seg === "auth" && (sub === "pin" || sub === "email" || sub === "mfa"))
    || seg === "payment-callback" || seg === "nhcx-callback" || seg === "lab-connector" || (seg === "tele" && sub === "room");
  if (method !== "GET") return false;
  return (seg === "ward" && sub === "document-file") || seg === "portal" || (seg === "tele" && sub === "wait") || seg === "lab-connector"
    || ((seg === "timeline" || seg === "live" || seg === "display") && t) || seg === "branding" || seg === "vaccines";
}

export async function onRequest(context) {
  const __t0 = Date.now();
  const { request, env } = context;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request) });
  const url = new URL(request.url);
  const method = request.method;
  const parts = url.pathname.replace(/^\/api\/queue\/?/, "").replace(/\/+$/, "").split("/");
  const seg = parts[0] || "", sub = parts[1] || "";

  if (method === "GET" && seg === "ready") {
    if (!(await ownerOK(request, env))) return json({ ok: true }, 200, request);
    return json({ ok: true, enabled: queueEnabled(env), configured: isQueueConfigured(env), documentStorage: await documentStorageProbe(env) }, 200, request);
  }

  // When deployed under an auxiliary domain/project (e.g. wardsynq.com) without direct Firebase service account credentials,
  // proxy the queue request upstream to stewardmd.in where the service account and databases are configured.
  // Only the real deployment hosts (wardsynq.com, www.wardsynq.com, *.wardsynq.pages.dev; vault/Infra.md): a substring
  // match sent every in-memory test on a "wardsynq.test" origin out to the live server.
  if (!env.FIREBASE_SERVICE_ACCOUNT && /^(www\.)?wardsynq\.com$|(^|\.)wardsynq\.pages\.dev$/.test(url.hostname)) {
    const target = new URL(`https://stewardmd.in${url.pathname}${url.search}`);
    const h = new Headers(request.headers);
    h.set("host", "stewardmd.in");
    const init = {
      method: request.method,
      headers: h,
      body: request.method !== "GET" && request.method !== "HEAD" ? await request.clone().arrayBuffer() : undefined,
      redirect: "follow"
    };
    try {
      const res = await fetch(target.toString(), init);
      const rh = new Headers(res.headers);
      const cors = corsHeaders(request);
      Object.keys(cors).forEach((k) => rh.set(k, cors[k]));
      return new Response(res.body, { status: res.status, headers: rh });
    } catch (err) {
      return json({ ok: false, error: "upstream_proxy_error", message: err.message }, 502, request);
    }
  }

  if (!queueEnabled(env)) return json({ ok: false, error: "disabled" }, 404, request);

  // Fail-closed App Check gate for queue routes (exempting trusted ops: X-Admin-Token / verified Cf-Access).
  const _adminTok = request.headers.get("X-Admin-Token") || "";
  const _trustedOps = tokenMatch(_adminTok, env.UPDATES_ADMIN_TOKEN)
    || tokenMatch(_adminTok, env.VERIFY_ADMIN_TOKEN)
    || !!(await cfAccessEmail(request, env));
  if (!_trustedOps && !queueSelfProved(method, seg, sub, url)) {
    /* A browser (WardSynQ) cannot produce an App Check token, so a caller this router can already name passes: a verified
     * non-anonymous account or a live staff session. No credential, or an anonymous one, is still refused. */
    const acErr = await requireAppCheck(request, env);
    if (acErr && !(await resolveActor(request, env).catch(() => null))) {
      const h = new Headers(acErr.headers);
      const cors = corsHeaders(request);
      Object.keys(cors).forEach((k) => h.set(k, cors[k]));
      return new Response(acErr.body, { status: acErr.status, headers: h });
    }
  }

  try {
    // ---- StewardMD-native staff login (email / PIN) — GHIS-INDEPENDENT (Phase 5), pre-auth ----
    if (method === "POST" && seg === "auth" && (sub === "pin" || sub === "email" || sub === "mfa")) {   // SEC-15: one address, all sign-in doors
      const ipRl = await ipHit(env, request, "auth", 60, 60000);
      if (!ipRl.allowed) return json({ ok: false, error: "rate_limited", retryAfterSeconds: ipRl.retryAfterSeconds, message: "Too many sign-in attempts from this network. Wait a minute and try again." }, 429, request, { "Retry-After": String(ipRl.retryAfterSeconds) });
    }
    if (method === "POST" && seg === "auth" && (sub === "pin" || sub === "email")) {
      // Every sign-in record names the device it came from, so "Recent sign-ins" can show it.
      const loginAudit = (orgId, identity, action, meta) => ORG.auditLogin(env, orgId, identity, action, [meta, deviceLabel(request.headers.get("user-agent"))].filter(Boolean).join(" · "));
      if (!staffEnabled(env)) return json({ ok: false, error: "staff_disabled" }, 404, request);
      const b = await readBody(request);
      if (sub === "pin") {
        const cleanPin = String(b.pin || "").trim();
        const orgId = await ORG.resolveOrgId(env, b.clinicCode || b.orgId || "");   // accept the SMD-XXXXXX clinic code
        if (!orgId) {
          // L-1: burn the same PBKDF2 work as a wrong PIN so clinic-code non-existence is constant-time.
          await verifySecret(cleanPin || "000000", "0000000000000000", "0000000000000000000000000000000000000000000000000000000000000000");
          return json({ ok: false, error: "invalid_login" }, 401, request);
        }
        /* THE LOGIN NAME IS MATCHED EXACTLY FIRST, THEN IN LOWER CASE.
         *
         * The staff console lowercases a login name when it creates the member (mobile keyboards
         * auto-capitalise), and this path matched the stored key verbatim - so a nurse added as
         * "nurse1" who typed "Nurse1" was told her Clinic ID, login or PIN was wrong, with the
         * correct PIN, and no way to tell which of the three was supposedly at fault.
         *
         * Exact match still wins, so an org that already holds both "Nurse1" and "nurse1" keeps
         * answering as it did; the fallback only runs when the name as typed matches nobody. */
        const typed = String(b.identity || "").trim();
        const auth = (await ORG.getMemberAuth(env, orgId, typed))
          || (typed !== typed.toLowerCase() ? await ORG.getMemberAuth(env, orgId, typed.toLowerCase()) : null);
        /* EVERY OUTCOME IS AUDITED under the hospital, so "who tried to get in as this nurse at 3am"
         * has an answer. Unknown IDs are recorded too when the hospital resolved. Never the PIN. */
        if (!auth || !auth.active || !auth.pinHash) {
          await verifySecret(cleanPin || "000000", "0000000000000000", "0000000000000000000000000000000000000000000000000000000000000000");
          if (orgId) await loginAudit(orgId, b.identity, "login:pin_refused", !auth ? "unknown" : !auth.active ? "disabled" : "no_pin");
          return json({ ok: false, error: "invalid_login" }, 401, request);
        }
        const gate = pinLocked(auth, Date.now());
        if (gate.locked) { await loginAudit(auth.orgId, auth.identity, "login:pin_locked", ""); return json({ ok: false, error: "locked", retryInMs: gate.remainingMs }, 429, request); }
        const ok = await verifySecret(cleanPin, auth.pinSalt, auth.pinHash);
        const nx = nextPinState(auth, Date.now(), ok);
        await ORG.recordMemberPinAttempt(env, auth.orgId, auth.identity, nx);
        await loginAudit(auth.orgId, auth.identity, ok ? "login:pin_ok" : nx.pinLockedUntil ? "login:pin_lockout" : "login:pin_failed", ok ? "" : "attempt " + nx.pinAttempts);
        if (!ok) return json({ ok: false, error: "invalid_login" }, 401, request);   // SEC-13: no attemptsLeft, or a known login answers differently from an unknown one
        if (auth.mfaEnabled) return json({ ok: false, error: "mfa_required", challenge: await mintMfaChallenge(env, auth.orgId, auth.identity, Date.now()), message: "Enter the 6-digit code from your authenticator app." }, 401, request);
        let orgCode = "";
        try { const o = await ORG.getOrg(env, auth.orgId); if (o) orgCode = o.code || ""; } catch (e) {}
        return json({ ok: true, token: await mintStaffSession(env, auth.orgId, auth.identity, Date.now()), orgId: auth.orgId, orgCode: orgCode, identity: auth.identity }, 200, request);
      }
      const m = await ORG.findMemberByEmail(env, b.email || "");
      if (!m || !m.active || !m.passHash) {
        if (m && m.orgId) await loginAudit(m.orgId, m.identity, "login:password_refused", !m.active ? "disabled" : "no_password");
        return json({ ok: false, error: "invalid_login" }, 401, request);
      }
      /* Password sign-in had NO attempt limit, so a password could be guessed without end while the
       * PIN beside it locked after five. Same machine now, its own counters. */
      const pGate = passLocked(m, Date.now());
      if (pGate.locked) { await loginAudit(m.orgId, m.identity, "login:password_locked", ""); return json({ ok: false, error: "locked", retryInMs: pGate.remainingMs }, 429, request); }
      const pOk = await verifySecret(String(b.password || ""), m.passSalt, m.passHash);
      const pNx = nextPassState(m, Date.now(), pOk);
      await ORG.recordMemberPassAttempt(env, m.orgId, m.identity, pNx);
      await loginAudit(m.orgId, m.identity, pOk ? "login:password_ok" : pNx.passLockedUntil ? "login:password_lockout" : "login:password_failed", pOk ? "" : "attempt " + pNx.passAttempts);
      if (!pOk) return json({ ok: false, error: "invalid_login" }, 401, request);   // SEC-13: same shape as an unknown email
      if (m.mfaEnabled) return json({ ok: false, error: "mfa_required", challenge: await mintMfaChallenge(env, m.orgId, m.identity, Date.now()), message: "Enter the 6-digit code from your authenticator app." }, 401, request);
      return json({ ok: true, token: await mintStaffSession(env, m.orgId, m.identity, Date.now()), orgId: m.orgId, identity: m.identity }, 200, request);
    }
    /* THE SECOND STEP. The challenge proves the PIN or password was right in the last five minutes; it
     * is signed with a different version from a session, so it can never be used as one. The member is
     * re-read: a person disabled between the two steps does not get in. */
    if (method === "POST" && seg === "auth" && sub === "mfa") {
      if (!staffEnabled(env)) return json({ ok: false, error: "staff_disabled" }, 404, request);
      const b = await readBody(request);
      const ch = await verifyMfaChallenge(env, b.challenge || "", Date.now());
      if (!ch) return json({ ok: false, error: "challenge_expired", message: "That sign-in took too long. Start again." }, 401, request);
      const member = await ORG.getMemberAuth(env, ch.orgId, ch.identity);
      if (!member || !member.active) return json({ ok: false, error: "invalid_login" }, 401, request);
      const r = await ORG.checkMfa(env, ch.orgId, ch.identity, b.code);
      if (!r.ok) return json({ ok: false, error: r.error, attemptsLeft: r.attemptsLeft, retryInMs: r.retryInMs }, r.error === "locked" ? 429 : 401, request);
      return json({ ok: true, token: await mintStaffSession(env, ch.orgId, ch.identity, Date.now()), orgId: ch.orgId, identity: ch.identity, via: r.via, recoveryLeft: r.recoveryLeft }, 200, request);
    }

    /* A PATIENT DOCUMENT OPENED THROUGH ITS SIGNED LINK. Before authentication on purpose: a new tab or a
     * print dialog carries no staff header. The five-minute token, minted for a named person who could
     * read the document, is the authorisation, and serveDocumentLink audits every use under that person. */
    if (method === "GET" && seg === "ward" && sub === "document-file") {
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 200, request);
      const r = await serveDocumentLink(env, url.searchParams.get("t") || "", { store: documentStoreFromEnv(env), recordDepsFor: (tenantId) => wsqRecordDeps(env, tenantId) });
      if (!r.ok) return json(r, r.status || 502, request);
      return new Response(r.bytes, { status: 200, headers: Object.assign({
        "Content-Type": r.contentType, "Content-Disposition": `inline; filename="${r.filename}"`,
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      }, corsHeaders(request)) });
    }
    /* A PAYMENT GATEWAY'S NOTICE (owner S2, payment-links.js). Before authentication on purpose: the
     * gateway carries no staff session. Its signature over the raw body, checked with this hospital's
     * sealed webhook secret, and the gateway's own API confirming the payment are the authorisation; an
     * unsigned or mis-signed notice writes nothing. The path names the hospital, never a patient. */
    if (method === "POST" && seg === "payment-callback" && parts[1]) {
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 503, request);
      const payOrg = await ORG.getOrg(env, parts[1]);
      const payMig = await wsqForcedMigration(env, payOrg);
      if (!payMig || payMig.error) return json({ ok: false, error: "not_found" }, 404, request);
      const r = await receivePaymentCallback(request, env, { migration: payMig, recordDeps: wsqRecordDeps(env, payMig.tenantId), fetchImpl: typeof env.WSQ_PAY_FETCH === "function" ? env.WSQ_PAY_FETCH : undefined });
      return json(r.body, r.status, request);
    }
    /* AN NHCX PAYER'S ANSWER (nhcx.js): /nhcx-callback/<orgId>/<resource>/<action>, the address a hospital registers
     * as its endpoint URL in the participant registry. Before authentication on purpose, like the payment notice: the
     * gateway's RS256 bearer token, decryption with this hospital's own key, the recipient code and a correlation id
     * this hospital sent are the authorisation. The path names the hospital and the protocol action, never a patient. */
    if (method === "POST" && seg === "nhcx-callback" && parts[1] && parts[2] && parts[3] && !parts[4]) {
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 503, request);
      const hcxMig = await wsqForcedMigration(env, await ORG.getOrg(env, parts[1]));
      if (!hcxMig || hcxMig.error) return json({ ok: false, error: "not_found" }, 404, request);
      const r = await receiveNhcxCallback(request, env, { migration: hcxMig, recordDeps: wsqRecordDeps(env, hcxMig.tenantId), action: `${parts[2]}/${parts[3]}` });
      return json(r.body, r.status, request);
    }
    /* S3 P0: THE ESCALATION TIMER THAT DOES NOT NEED ANYBODY ON THE WARD. The stewardmd-api worker's
     * cron POSTs here every five minutes with the admin token; every WardSynQ hospital gets the same
     * tick ordinary ward traffic gives it, behind the same two-minute gate. WSQ_TICK_OFF stops both. */
    if (method === "POST" && seg === "ops" && sub === "tick-all") {
      if (!(await ownerOK(request, env))) {
        const who = await resolveActor(request, env);
        return json({ ok: false, error: who ? "forbidden" : "auth_required" }, who ? 403 : 401, request);
      }
      if (env.WSQ_TICK_OFF === "1") return json({ ok: true, skipped: "WSQ_TICK_OFF", tenants: 0 }, 200, request);
      /* ponytail: one sequential pass over at most 300 hospitals in one request. Fan out per hospital
       * (a queue, or one request each) when a deployment has enough hospitals to near the time limit. */
      const orgs = (await ORG.listAllOrgs(env, 300)).filter((o) => o && o.mode === "wardsynq" && o.connectTenantId);
      const results = [];
      for (const o of orgs) {
        try {
          const mig = await wsqForcedMigration(env, o);
          if (!mig || mig.error) { results.push({ orgId: o.id, skipped: (mig && mig.error) || "not_configured" }); continue; }
          const t = await wsqTick(env, o, mig);
          results.push(t ? { orgId: o.id, ran: true, escalated: (t.criticals && t.criticals.escalated) || 0, criticalsFailed: !!(t.criticals && t.criticals.error), outboxFailed: !!(t.outbox && t.outbox.error) } : { orgId: o.id, ran: false, skipped: "gate" });
        } catch (e) {
          console.error("wsq tick-all failed", o.id, String((e && e.message) || e).slice(0, 200));
          results.push({ orgId: o.id, ran: false, failed: true });
        }
      }
      return json({ ok: results.every((x) => !x.failed && !x.criticalsFailed), tenants: orgs.length, results }, 200, request);
    }
    /* Owner ask G2: THE DAY CLOSE ON WHATSAPP. The stewardmd-api worker's hourly cron POSTs here with the admin token;
     * each hospital whose chosen hour has come on its own clock gets one message a day (claimed create-only, a failed
     * send retried on later hours at most three times). Any hospital with the setting on, WardSynQ or clinic. */
    if (method === "POST" && seg === "ops" && sub === "day-close-all") {
      if (!(await ownerOK(request, env))) {
        const who = await resolveActor(request, env);
        return json({ ok: false, error: who ? "forbidden" : "auth_required" }, who ? 403 : 401, request);
      }
      /* ponytail: sequential over at most 300 hospitals in one request, like tick-all; the ones due in one hour are few. */
      const orgs = (await ORG.listAllOrgs(env, 300)).filter((o) => o && o.wardsynq && o.wardsynq.dayClose && o.wardsynq.dayClose.enabled === true);
      const results = [], now = Date.now();
      for (const o of orgs) {
        try {
          const st = DC.dayCloseSettings(o.wardsynq.dayClose), due = DC.dayCloseDue(st, now, orgOffsetMinutes(o));
          if (!due.due) { results.push({ orgId: o.id, due: false }); continue; }
          if (!(await DC.claimSend(env, o.id, due.date, now))) { results.push({ orgId: o.id, due: true, skipped: "already" }); continue; }
          const report = await dayCloseReport(env, o);
          report.date = due.date;
          const r = await DC.sendDayClose(env, o, report, st, "scheduled", now);
          results.push({ orgId: o.id, due: true, sent: r.ok, reason: r.reason || null });
        } catch (e) {
          console.error("day-close-all failed", o.id, String((e && e.message) || e).slice(0, 200));
          results.push({ orgId: o.id, failed: true });
        }
      }
      return json({ ok: results.every((x) => !x.failed), hospitals: orgs.length, results }, 200, request);
    }
    /* THE SCHEDULED BACKUP (backup-schedule.js). The stewardmd-api worker's hourly cron POSTs here with the admin
     * token; each WardSynQ hospital with a backup destination gets a daily backup, retention pruning and a weekly
     * restore dry run. Hourly so a failed or unfinished backup is retried the same day; the plan inside decides
     * whether one is due. */
    if (method === "POST" && seg === "ops" && sub === "backup-all") {
      if (!(await ownerOK(request, env))) {
        const who = await resolveActor(request, env);
        return json({ ok: false, error: who ? "forbidden" : "auth_required" }, who ? 403 : 401, request);
      }
      /* ponytail: sequential over at most 300 hospitals in one request, like tick-all. Fan out per hospital when
       * backups of large hospitals near the request time limit. */
      const orgs = (await ORG.listAllOrgs(env, 300)).filter((o) => o && o.mode === "wardsynq" && o.connectTenantId);
      const results = [];
      for (const o of orgs) {
        try {
          const mig = await wsqForcedMigration(env, o);
          if (!mig || mig.error) { results.push({ orgId: o.id, skipped: (mig && mig.error) || "not_configured" }); continue; }
          const r = await wsqBackup(env, o, mig);
          results.push(r ? { orgId: o.id, ok: !!r.ok, notConfigured: !!r.notConfigured, step: r.ok ? null : r.step || null, error: r.ok ? null : r.error || null, backup: r.backup || null, pruned: r.pruned || 0, restoreTest: r.restoreTest ? r.restoreTest.outcome : null } : { orgId: o.id, skipped: "gate" });
        } catch (e) {
          console.error("wsq backup-all failed", o.id, String((e && e.message) || e).slice(0, 200));
          results.push({ orgId: o.id, ok: false, failed: true });
        }
      }
      return json({ ok: results.every((x) => x.skipped || x.ok || x.notConfigured), tenants: orgs.length, results }, 200, request);
    }
    /* THE LABORATORY ANALYSER CONNECTOR (lab-analysers.js). Before staff authentication on purpose: it is a
     * program on the hospital's own network, not a person, and carries no staff session. Its authority is the
     * hospital's connector key (issued once on Admin, stored sealed, compared in constant time). A key that does
     * not open the named hospital's record is a 401 with no detail. It can file a received result or a QC run and
     * ask what was ordered on a specimen; it can never put anything on a chart. */
    if (seg === "lab-connector") {
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 503, request);
      const lcKey = parseConnectorKey((request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
      if (!lcKey) return json({ ok: false, error: "auth" }, 401, request);
      const lcOrg = await ORG.getOrg(env, lcKey.orgId);
      const lcMig = lcOrg ? await wsqForcedMigration(env, lcOrg) : null;
      if (!lcMig || lcMig.error) return json({ ok: false, error: "auth" }, 401, request);
      const lc = { repo: wsqRecordDeps(env, lcMig.tenantId).repository, tenantId: lcMig.tenantId };
      const lcAuth = await authenticateConnector(env, lc.repo, lc.tenantId, lcKey);
      if (!lcAuth.ok) return json({ ok: false, error: lcAuth.error }, lcAuth.status, request);
      const lcRl = await rateHit({ binding: env && env.WSQ_RL, kv: env && env.MAIK_KV }, { key: `wsqlab:${lcOrg.id}`, limit: 1200, windowMs: 60000 });
      if (!lcRl.allowed) return json({ ok: false, error: "rate_limited", retryAfterSeconds: lcRl.retryAfterSeconds }, 429, request, { "Retry-After": String(lcRl.retryAfterSeconds) });
      let lcOut = null;
      if (sub === "analyser-config" && method === "GET") lcOut = await connectorConfig(lc);
      else if (sub === "analyser-results" && method === "POST") lcOut = await connectorResults(lc, await readBody(request));
      else if (sub === "analyser-orders" && method === "POST") lcOut = await connectorOrders(lc, await readBody(request));
      if (!lcOut) return json({ ok: false, error: "not_found" }, 404, request);
      return json(lcOut.body, lcOut.status, request, { "Cache-Control": "no-store" });
    }
    // ---- PATIENT: token only, no auth ----
    if (method === "GET" && seg === "portal") {   // PHI-free live position
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 200, request);
      return json(await Q.portalContext(env, url.searchParams.get("t") || ""), 200, request);
    }
    /* VIDEO VISIT, THE PATIENT'S SIDE (functions/_telehealth.js). The ticket's own signed token, no login. /tele/wait is the
     * waiting page's poll: the portal's PHI-free snapshot plus whether the doctor has started. /tele/room hands out the
     * room address ONLY while the visit is in consultation, and records that the patient joined. A closed visit's token
     * is already dead (tokenVer), and a hospital that switched video off gets no room either. */
    if (seg === "tele" && (sub === "wait" || sub === "room")) {
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 200, request);
      const tk = url.searchParams.get("t") || "";
      const snap = await Q.portalContext(env, tk);
      if (!snap.ok) return json({ ok: false, error: snap.error }, 200, request);
      const t = await Q.getTicket(env, ticketIdFromToken(tk));
      const js = TELE.joinState(t);
      if (js.reason === "not_teleconsult") return json({ ok: false, error: "invalid_link" }, 200, request);
      const cfg = TELE.telehealthSettings(await ORG.getOrg(env, t.hospitalId), env);
      if (!cfg.on) return json({ ok: false, error: "video_off" }, 200, request);
      if (sub === "wait" && method === "GET") {
        return json({ ok: true, video: true, ready: js.ready, closed: !js.live, status: snap.status, position: snap.position, ahead: snap.ahead,
          clinicName: snap.clinicName, clinicLogo: snap.clinicLogo, doctorStatus: snap.doctorStatus, lastUpdated: snap.lastUpdated }, 200, request);
      }
      if (sub === "room" && method === "POST") {
        if (!js.ready) return json({ ok: false, error: js.live ? "not_started" : "visit_closed" }, 409, request);
        await Q.qAudit(env, { hospitalId: t.hospitalId, ticketId: t.id, actor: "patient", action: "tele_join", meta: "patient" });
        return json({ ok: true, roomUrl: TELE.roomUrl(cfg.baseUrl, t.teleRoom) }, 200, request, { "Cache-Control": "no-store" });
      }
      return json({ ok: false, error: "not_found" }, 404, request);
    }
    // Patient's own sealed encounter timeline (their data, secure token, 7-30d window). No auth/login.
    if (method === "GET" && seg === "timeline" && url.searchParams.get("t")) {
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 200, request);
      return json(await QT.getTimelineByToken(env, url.searchParams.get("t") || ""), 200, request);
    }
    // WALL DISPLAY: org-scoped signed token, no auth/login (a waiting-room screen). PHI-minimal
    // (first name + last initial only — never MRN/phone). Read-only projection of the nurse board.
    if (method === "GET" && seg === "live" && url.searchParams.get("t")) {   // plan item 16: the wall display's live stream
      const orgId = await verifyDisplayToken(env, url.searchParams.get("t") || "");
      if (!orgId) return json({ ok: false, error: "invalid" }, 401, request);
      return liveStream(env, orgId, request);
    }
    if (method === "GET" && seg === "display" && url.searchParams.get("t")) {
      if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 200, request);
      const orgId = await verifyDisplayToken(env, url.searchParams.get("t") || "");
      if (!orgId) return json({ ok: false, error: "invalid" }, 200, request);
      const org = await ORG.getOrg(env, orgId);
      if (!org) return json({ ok: false, error: "not_found" }, 200, request);
      const board = displayBoard(org, await boardForOrg(env, org, url.searchParams.get("date") || ""));
      try { const b = await brandingFor(env, org.id); if (b && board.org) { board.org.logo = b.clinicLogo; if (b.clinicName) board.org.name = b.clinicName; } } catch (e) {}
      return json(board, 200, request);
    }
    // White-label logo (Pro clinic): served SAME-ORIGIN, public (a logo, no PHI). GET .../branding/logo?orgId=
    if (method === "GET" && seg === "branding") {
      const orgId = url.searchParams.get("orgId") || "";
      const b = await brandingFor(env, orgId), bkt = brandBucket(env);
      if (!b || !bkt) return json({ ok: false, error: "no_logo" }, 404, request);
      try {
        const obj = await bkt.get(logoKey(orgId, b.ext));
        if (!obj) return json({ ok: false, error: "no_logo" }, 404, request);
        const ctype = b.ext === "png" ? "image/png" : b.ext === "webp" ? "image/webp" : "image/jpeg";
        return new Response(obj.body, { status: 200, headers: Object.assign({ "Content-Type": ctype, "Cache-Control": "public, max-age=300" }, corsHeaders(request)) });
      } catch (e) { return json({ ok: false, error: "no_logo" }, 404, request); }
    }

    // The immunisation picker's options (NDHM IG value set, functions/_vaccines.js). Static, so cacheable; no PHI
    // and no session. On the branch this sat inside the POST block, so the client's GET never reached it.
    if (method === "GET" && seg === "vaccines") return json({ ok: true, catalogue: vaccineCatalogue() }, 200, request, { "Cache-Control": "public, max-age=86400" });

    // ---- authenticated: doctor (Firebase) OR staff (GHIS token, when QUEUE_STAFF_ENABLED) ----
    const actor = await resolveActor(request, env);
    if (!actor) return json({ ok: false, error: "unauthorized" }, 401, request);
    if (!isQueueConfigured(env)) return json({ ok: false, error: "not_configured" }, 200, request);
    const who = actor;   // compat alias: a plain doctor's actor.id === their Firebase uid
    /* THE HOSPITAL REQUIRES TWO-STEP SIGN-IN FOR THIS ROLE and it is not set up: set-up and "who am I"
     * only. Enforced here, server-side, for every route - a screen that forgot to check changes nothing. */
    if (actor.mfaSetupOnly && seg !== "mfa" && seg !== "whoami") {
      return json({ ok: false, error: "two_step_required", message: "Your hospital requires two-step sign-in for your role. Set it up under Sign-in security on wardsynq.com before continuing." }, 403, request);
    }

    // Upload/replace a Pro clinic's white-label logo (owner/admin of the org, and must be Pro).
    // Body = raw image bytes; query ?orgId=&name=. Stored in R2, recorded in q_org_branding.
    if (method === "POST" && seg === "branding") {
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json({ ok: false, error: "forbidden" }, 403, request);
      const name = url.searchParams.get("name") || "";
      const ct = request.headers.get("Content-Type") || "";
      if (ct.indexOf("application/json") > -1) {
        const b = await readBody(request).catch(() => ({}));
        const clinicName = (b && b.name) || name;
        if (clinicName) await ORG.updateOrg(env, orgId, { name: clinicName }, actor.id);
        return json({ ok: true, clinicName: clinicName }, 200, request);
      }
      let _pg = { ok: false, reason: "none" };
      try { _pg = await requirePro(env, request); } catch (e) {}
      // Keep the legacy `error: "pro_required"` key for any older client, and add the reason.
      if (!_pg.ok) return json(needsProBody(_pg, { ok: false, error: "pro_required", feature: "queue-branding" }), 402, request);
      const bkt = brandBucket(env);
      if (!bkt) return json({ ok: false, error: "storage_unavailable" }, 503, request);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength && name) {
        await ORG.updateOrg(env, orgId, { name: name }, actor.id);
        return json({ ok: true, clinicName: name }, 200, request);
      }
      const v = validateLogo(ct, bytes.byteLength);
      if (!v.ok) return json({ ok: false, error: v.error }, 400, request);
      await bkt.put(logoKey(orgId, v.ext), bytes, { httpMetadata: { contentType: ct } });
      const res = await putBranding(env, orgId, { clinicName: name, ext: v.ext, updatedBy: actor.id || "" });
      if (name) await ORG.updateOrg(env, orgId, { name: name }, actor.id);
      return json(Object.assign({ ok: true }, res), 200, request);
    }

    /* ---- HOSPITAL GROUPS (P2.14) ------------------------------------------------------------------
     *
     * The only entity above a hospital, and it is deliberately thin: see _hospital_group_store.js for
     * the model and vault/decisions/Decisions.md for why only aggregate counts cross hospitals.
     * Nothing here authorises anything inside a member hospital. The group view never goes through a
     * clinical actor, so a group admin who is not also that hospital's staff still gets 403 on its
     * chart, patient and record routes, exactly as before this existed.
     *
     * Authority per route, failing closed on anything unnamed:
     *   account          any StewardMD account (never a staff sign-in: a group's admins are accounts)
     *   group_admin      an account named on THIS group
     *   hospital_owner   the account that owns THIS hospital - the only one who can accept a group
     *   either           the group admin or the hospital owner (either side can end a membership)
     *   staff.admin      the hospital's own admin, for its side of the list and for adopting a policy
     */
    if (seg === "group") {
      const ACCOUNT = "account", GROUP_ADMIN = "group_admin", OWNER = "hospital_owner", EITHER = "either";
      const capFor = {
        "my-groups": ACCOUNT, create: ACCOUNT, invite: GROUP_ADMIN, policy: GROUP_ADMIN, overview: GROUP_ADMIN,
        "admin-add": GROUP_ADMIN, "admin-remove": GROUP_ADMIN,
        remove: EITHER, accept: OWNER, decline: OWNER, memberships: CAPS.STAFF_ADMIN, adopt: CAPS.STAFF_ADMIN,
        // D4 B: the hospital's own admin publishes its counts; the group admin sets when a snapshot reads as stale.
        "publish-counts": CAPS.STAFF_ADMIN, "stale-after": GROUP_ADMIN,
      };
      const need = capFor[sub]; if (!need) return json({ ok: false, error: "not_found" }, 404, request);
      const GET_SUBS = new Set(["my-groups", "overview", "memberships"]);
      if (method !== (GET_SUBS.has(sub) ? "GET" : "POST")) return json({ ok: false, error: "not_found" }, 404, request);
      const body = method === "POST" ? await readBody(request) : {};
      const arg = (k) => String(url.searchParams.get(k) || (body && body[k]) || "").trim();
      const refuse = (status, error, message) => json({ ok: false, error, message }, status, request);
      const isAccount = actor.kind === "firebase" && !!actor.id;
      if (need !== CAPS.STAFF_ADMIN && !isAccount) return refuse(403, "account_required", "Hospital groups are run from a StewardMD account, not a staff sign-in.");

      let g = null, org = null, side = "";
      if (need === GROUP_ADMIN || need === EITHER) g = await GROUP.getGroup(env, arg("groupId"));
      if (need === OWNER || need === EITHER || sub === "invite") {
        const oid = await ORG.resolveOrgId(env, arg("orgId"));
        org = oid ? await ORG.getOrg(env, oid) : null;
      }
      if (need === GROUP_ADMIN && !GROUP.isGroupAdmin(g, actor)) return refuse(403, "not_group_admin", "Only an administrator of this hospital group can do that.");
      if (need === OWNER) {
        if (!org) return refuse(404, "org_not_found", "No hospital with that id.");
        if (!isOwnerOfOrg(org, actor.id)) return refuse(403, "not_hospital_owner", "Only the owner of this hospital can accept or decline a group.");
      }
      if (need === EITHER) {
        side = GROUP.isGroupAdmin(g, actor) ? "group" : (org && isOwnerOfOrg(org, actor.id)) ? "hospital" : "";
        if (!side) return refuse(403, "forbidden", "Only the group's administrator or the hospital's owner can end this membership.");
      }
      if (need === CAPS.STAFF_ADMIN) {
        const az = await ORG.authorizeOrg(env, actor, arg("orgId"), CAPS.STAFF_ADMIN);
        if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      }
      const done = (r) => json(r, r.ok ? 200 : (r.status || 502), request);

      if (sub === "my-groups") {
        const groups = await GROUP.listGroupsForAdmin(env, actor.id);
        const out = [];
        for (const gr of groups) {
          const links = await GROUP.linksForGroup(env, gr.id);
          const members = [];
          for (const l of links.filter((x) => x.state === "member")) {
            const o = await ORG.getOrg(env, l.orgId);
            members.push({ orgId: l.orgId, name: o ? o.name : null });
          }
          out.push({ id: gr.id, name: gr.name, policy: gr.policy, policyVersion: gr.policyVersion, staleAfterMinutes: gr.staleAfterMinutes, members,
            invited: links.filter((x) => x.state === "invited").map((x) => ({ orgId: x.orgId, invitedAt: x.invitedAt })),
            adminUids: gr.adminUids });
        }
        return json({ ok: true, groups: out }, 200, request);
      }
      if (sub === "create") {
        const name = arg("name");
        if (!name) return refuse(422, "name_required", "Give the group a name.");
        return json({ ok: true, group: await GROUP.createGroup(env, name, actor.id) }, 200, request);
      }
      if (sub === "admin-add") {
        const email = String(body.email || "").trim().toLowerCase();
        if (!email || email.indexOf("@") < 0) return refuse(422, "email_required", "Give the StewardMD account email to add as an administrator.");
        /* lookupUidByEmail resolves to { uid, email, name }, NOT a bare uid: taking the object made
         * identity "fb:[object Object]" on the tenants and pglog routes, a college owned by nobody.
         * The directory hands back the bare Firebase localId; group membership is keyed on actor
         * ids, which carry their namespace ("fb:" for Firebase-token sign-ins, "cfa:" for Cloudflare
         * Access), so a bare uid is namespaced here and an already-namespaced one passes through. */
        let found = null;
        try { found = await lookupUidByEmail(env, email); } catch (e) { found = null; }
        if (!found || !found.uid) return refuse(404, "account_not_found", "No StewardMD account uses that email. They need to have signed in to StewardMD at least once.");
        const raw = String(found.uid).trim();
        return done(await GROUP.addGroupAdmin(env, g.id, raw.indexOf(":") >= 0 ? raw : "fb:" + raw, actor.id));
      }
      if (sub === "admin-remove") {
        const target = String(body.uid || "").trim();
        if (!target) return refuse(422, "uid_required", "Name the administrator to remove.");
        return done(await GROUP.removeGroupAdmin(env, g.id, target, actor.id));
      }
      if (sub === "invite") {
        if (!org) return refuse(404, "org_not_found", "No hospital with that id or code.");
        return done(await GROUP.transition(env, "invite", g.id, org.id, actor.id, "group"));
      }
      if (sub === "remove") {
        if (!org) return refuse(404, "org_not_found", "No hospital with that id.");
        return done(await GROUP.transition(env, "remove", g ? g.id : arg("groupId"), org.id, actor.id, side));
      }
      if (sub === "accept" || sub === "decline") return done(await GROUP.transition(env, sub, arg("groupId"), org.id, actor.id, "hospital"));
      if (sub === "policy") {
        const p = body && body.policy;
        if (p != null && !GROUP.policySubset(p)) return refuse(422, "no_recognised_settings", "None of those settings can be recommended by a group. Allowed: " + GROUP.POLICY_KEYS.join(", ") + ".");
        // A group recommendation is copied into hospitals on adoption, so it may not carry an unbuilt level-2 ward rule either.
        const groupWardRule = level2WardRuleRefusal(p && p.criticalEscalation);
        if (groupWardRule) return refuse(422, "level2_ward_rule_not_built", groupWardRule);
        // R3-2: a recommended formulary is copied into hospitals on adoption, so it passes the same check as the hospital's own.
        if (p && p.formulary != null && (!Array.isArray(p.formulary) || FORMULARY.checkFormulary(p.formulary).problems.length))
          return refuse(422, "invalid_formulary", "The recommended formulary has entries a hospital could not use (a restriction nobody can clear, a name or code used twice, or a value that cannot be read). Nothing was saved.");
        // R4-4: recommended critical limits, delta limits, autoverification, MAR times and note templates pass the hospital's own check.
        const badContent = p ? CONTENT.CONTENT_KEYS.filter((k) => p[k] != null && CONTENT.checkContent(k, p[k]).problems.length) : [];
        if (badContent.length) return refuse(422, "invalid_clinical_content", "The recommendation has settings a hospital could not use (" + badContent.join(", ") + "). Nothing was saved.");
        return json({ ok: true, group: await GROUP.setPolicy(env, g, p, actor.id) }, 200, request);
      }
      if (sub === "overview") {
        /* D4 B: the group reads each member's PUBLISHED snapshot, never the member's record. A hospital that
         * never published is "not_published" with no counts (never zeros); an old one is marked stale after
         * the group's own age setting. The hospital's audit trail still records the group's read first. */
        const links = (await GROUP.linksForGroup(env, g.id)).filter((l) => l.state === "member");
        const at = Date.now();
        const hospitals = await Promise.all(links.map(async (l) => {
          const o = await ORG.getOrg(env, l.orgId).catch(() => null);
          const row = { orgId: l.orgId, name: o ? o.name : null, code: o ? o.code : null };
          if (!o) return { ...row, status: "unreadable", why: "hospital_not_found", counts: null };
          try { await GROUP.auditSummaryRead(env, o.id, g.id, actor.id); }
          catch { return { ...row, status: "unreadable", why: "audit_failed", counts: null }; }
          let snap;
          try { snap = await GROUP.getSnapshot(env, o.id); }
          catch { return { ...row, status: "unreadable", why: "snapshot_unreadable", counts: null }; }
          return { ...row, ...GROUP.snapshotView(snap, g.staleAfterMinutes, at) };
        }));
        return json({ ok: true, group: { id: g.id, name: g.name, staleAfterMinutes: g.staleAfterMinutes }, generatedAt: new Date(at).toISOString(), hospitals }, 200, request);
      }
      if (sub === "publish-counts") {
        // The hospital's own counts, read in its own tenant exactly as the overview used to, then published.
        const o = await ORG.getOrg(env, arg("orgId"));
        if (!o) return refuse(404, "org_not_found", "No hospital with that id.");
        const mig = await wsqForcedMigration(env, o).catch(() => null);
        const tenantId = mig && !mig.error ? mig.tenantId : null;
        const counts = await hospitalCounts({
          tenantId, repository: tenantId ? wsqRecordDeps(env, tenantId).repository : null,
          listBeds: () => ORG.listBeds(env, o.id),
          staffing: () => rosterStaffing(env, o.id, o.wardsynq, ORG.listMembers, Date.now()),
        });
        return done(await GROUP.publishSnapshot(env, o.id, counts, actor.id));
      }
      if (sub === "stale-after") return done(await GROUP.setStaleAfter(env, g, body.minutes, actor.id));
      if (sub === "memberships") {
        const links = (await GROUP.linksForOrg(env, arg("orgId"))).filter((l) => l.state === "invited" || l.state === "member");
        const rows = [];
        for (const l of links) {
          const gr = await GROUP.getGroup(env, l.groupId);
          rows.push({ groupId: l.groupId, name: gr ? gr.name : null, state: l.state, invitedAt: l.invitedAt,
            ...(l.state === "member" && gr ? { policy: gr.policy, policyVersion: gr.policyVersion } : {}) });
        }
        // D4 B: what this hospital last published (null = never), so its admin sees what groups are reading.
        let snapshot;
        try { snapshot = await GROUP.getSnapshot(env, arg("orgId")); } catch { snapshot = false; }
        return json({ ok: true, groups: rows, snapshot }, 200, request);
      }
      if (sub === "adopt") {
        const { link: l } = await GROUP.getLink(env, arg("groupId"), arg("orgId"));
        if (!l || l.state !== "member") return refuse(409, "not_a_member", "This hospital is not a member of that group.");
        const [gr, o] = await Promise.all([GROUP.getGroup(env, arg("groupId")), ORG.getOrg(env, arg("orgId"))]);
        if (!gr || !o) return refuse(404, "not_found", "The group or the hospital could not be found.");
        // A recommendation saved before the formulary was checked is refused here rather than copied in unchecked (R3-2).
        if (gr.policy && gr.policy.formulary != null && (!Array.isArray(gr.policy.formulary) || FORMULARY.checkFormulary(gr.policy.formulary).problems.length))
          return refuse(422, "invalid_formulary", "The group's recommended formulary has entries this hospital could not use, so nothing was adopted. Ask the group to correct it.");
        const badAdopt = gr.policy ? CONTENT.CONTENT_KEYS.filter((k) => gr.policy[k] != null && CONTENT.checkContent(k, gr.policy[k]).problems.length) : [];
        if (badAdopt.length) return refuse(422, "invalid_clinical_content", "The group's recommended " + badAdopt.join(", ") + " could not be used by this hospital, so nothing was adopted. Ask the group to correct it.");
        return done(await GROUP.adoptPolicy(env, o, gr, actor.id));
      }
    }

    // ---- Patient registration (ABDM-ready identity + MR allocation) -----------------------------
    // ONE place decides who issues the MR: the WORKPLACE, never whether a number was typed in.
    // The client does not re-implement validation - it renders the field-keyed errors returned here.
    /* ---- INPATIENT WARD + eMAR (wardsynq-native hospitals only) --------------------------------
     *
     * Admission -> ward list -> ward vitals -> inpatient medication order -> the medication round ->
     * the governed administration. Every one of these is refused for any org that is not
     * org.mode "wardsynq": this vertical writes to the WardSynQ record and has NO GHIS path, by
     * design. The OPD routes above are untouched.
     *
     * Capabilities, deliberately split so the record can tell who did what:
     *   admit / vitals      QUEUE_ADD / EMR_VITALS   the ward clerk and the nurse
     *   medication order    EMR_TREAT                the doctor, and only the doctor
     *   verify / dispense   ORDER_DISPENSE           pharmacy releasing the dose
     *   scan / administer   MED_ADMINISTER           the nurse at the bedside
     */
    // The clinical ward block owns /ward/<sub>. The org-configuration routes POST /ward (create a
    // ward master record) and POST /ward/update live further down with the other admin routes and
    // were unreachable from here: every such call fell through capFor and answered not_found, so a
    // hospital could never add a ward from the console. They are let past on purpose.
    if (seg === "ward" && sub && !(method === "POST" && sub === "update")) {
      // PUT carries a body too, since 2026-09-08: a FHIR update is a PUT of the whole resource.
      // The HL7 door takes the message as text (ER7), never as JSON.
      const isHl7 = parts[1] === "hl7";
      const rawText = isHl7 && method === "POST" ? await request.text().catch(() => "") : null;
      const body = isHl7 ? {} : ((method === "POST" || method === "PUT") ? await readBody(request) : {});
      const wOrgId = url.searchParams.get("orgId") || body.orgId || "";
      // TASK 4.13: the subs each new narrow capability is an ALTERNATIVE authority for - see the
      // ROI_SUBS/TRANSFUSION_SUBS fallback checks below, right after wAz is first computed.
      const ROI_SUBS = new Set(["roi-request", "roi-authorize", "roi-deny", "roi-cancel", "roi-fulfill", "roi", "roi-requests"]);
      /* Who records which discharge step (discharge-milestones.js). A step not listed takes the route's own entry. */
      const DISCHARGE_STEP_CAPS = Object.freeze({ advised: CAPS.EMR_TREAT, "pharmacy-cleared": CAPS.ORDER_VERIFY, "bill-ready": CAPS.BILLING_CHARGE,
        "tpa-final-requested": CAPS.BILLING_CHARGE, "tpa-final-received": CAPS.BILLING_CHARGE, left: CAPS.QUEUE_ADD });
      const TRANSFUSION_BEDSIDE_SUBS = new Set(["transfusion-bedside-check", "transfusion-start", "transfusion-observe", "transfusion-reaction", "transfusion-complete"]);
      const TRANSFUSION_SUBS = new Set(["transfusion-request", "transfusion-crossmatch", "transfusion-issue", "transfusion-bedside-check", "transfusion-start", "transfusion-observe", "transfusion-reaction", "transfusion-complete"]);
      /* TASK 9.15. Whole-hospital or whole-ward reads. Rationed tightly because they are rare and
       * deliberate, and because they are the one shape that turns an authenticated account into a
       * bulk exfiltration tool in a loop. */
      const RL_BULK = new Set(["backup", "downtime", "analytics-extract", "roi-export", "twin-reconstruct", "operational-health", "security-report", "system-health", "fhir-export", "nabh-indicators", "hmis-monthly", "report-run", "report-csv"]);
      /* Emergency access is bounded but never scarce: the limit is here to make scripted break-glass
       * abuse visible and finite, and it sits far above the handful of declarations a real shift
       * produces. Refusing a genuine emergency to enforce a quota would be the worse failure. */
      const RL_EMERGENCY = new Set(["break-glass", "emergency-chart", "emergency-declare", "emergency-deactivate"]);
      const RL_LIMITS = { bulk: 12, emergency: 60, write: 600, read: 3000 };

      const capFor = {
        admit: CAPS.QUEUE_ADD, list: CAPS.QUEUE_VIEW, vitals: CAPS.EMR_VITALS,
        /* The whole-consultation save. The route bar is deliberately the LOWEST capability that
         * means "this person has clinical business writing to a chart", the same reading break-glass
         * uses, because the composite endpoint carries whatever mix of pieces the caller is entitled
         * to - a nurse sending vitals alone must not be turned away at the door by a bar set for the
         * prescription she was never going to send. The real authority is per piece and lives in
         * _wardsynq/consultation.js, which resolves the actor once and refuses the entire save if
         * any single piece is outside their grant. A tighter bar here would be a false comfort: it
         * would narrow who may call, and change nothing about what anyone may write. */
        consultation: CAPS.EMR_VITALS,
        /* Approvals. ASKING for one is the lowest clinical bar - the prescriber who was just blocked
         * is the person who asks. GRANTING one is emr.treat, because the thing being approved is a
         * prescribing decision and the hospital named a consultant as the grantor. The rule that
         * actually protects this is neither of those: verification.js refuses to let the person who
         * asked be the person who grants, whatever capability they hold. */
        /* Purchasing. Ordering stock and booking it in is the pharmacy's own work, so it sits on
         * the capability the pharmacy already holds for dispensing rather than on any clinical one -
         * a doctor has no business raising a purchase order, and a storekeeper has none prescribing.
         * WHO APPROVES the order is a separate question answered by the approval chain, which will
         * not let whoever raised it also grant it. */
        /* Recording a death is a doctor's act - it is the clinical statement a certificate rests on,
         * and emr.treat is the capability that already means "may make clinical decisions about this
         * patient". Withdrawing one sits at the same bar deliberately: an error serious enough to
         * need a doctor to make is serious enough to need a doctor to take back. */
        /* Looking at the record behind a line on the timeline is READING THE CHART, and it is
         * gated exactly as reading the chart is. The record service applies the actor's own read
         * scope on top, so a role that may not read a type is refused there too - this route adds
         * no authority of its own and is not a side door around the governed store. */
        /* The safety inbox is READING the ward's charts, merged. Gated at emr.view, the same bar
         * every other chart read sits at - and the record service applies each reader's own grant
         * on top, so a patient a reader may not read never enters the list. The role filter inside
         * is an ORDERING convenience and never a permission: it can only narrow what the reader was
         * already entitled to see. */
        "safety-inbox": CAPS.EMR_VIEW,
        "record-detail": CAPS.EMR_VIEW,
        deceased: CAPS.EMR_TREAT, "deceased-correct": CAPS.EMR_TREAT,
        /* Contacts are the front desk's work, on the capability that registers a patient. Reading
         * them is emr.view: a nurse looking for somebody to ring must not need prescribing rights. */
        "related-person": CAPS.QUEUE_ADD, "related-person-remove": CAPS.QUEUE_ADD,
        "related-people": CAPS.EMR_VIEW,
        /* Giving a vaccine and charting it is ward nursing work, the same bar as a vital sign; withdrawing a
         * wrong entry sits at the same bar and needs a reason. Reading the list is emr.view. */
        immunization: CAPS.EMR_VITALS, "immunization-error": CAPS.EMR_VITALS, immunizations: CAPS.EMR_VIEW,
        "purchase-orders": CAPS.ORDER_DISPENSE, "purchase-order": CAPS.ORDER_DISPENSE,
        "goods-receive": CAPS.ORDER_DISPENSE,
        /* Supply chain depth (R2-4): returning stock to a supplier, rate contracts and reorder drafts are the same
         * purchasing authority as raising an order; the store keeper reaches them through the stores fallback below. */
        "supply-chain": CAPS.ORDER_DISPENSE, "supplier-return": CAPS.ORDER_DISPENSE, "supplier-debit-notes": CAPS.ORDER_DISPENSE, "rate-contract": CAPS.ORDER_DISPENSE, "reorder-suggestions": CAPS.ORDER_DISPENSE,
        /* General stores (stores.js). The overview is every stores role's own screen; each write sits on the
         * authority of the person who does it: the ward raises and acknowledges, the in-charge decides (and the
         * route narrows that to the departments in the membership's scope), the store keeper runs the store. */
        stores: CAPS.DEPT_REQUEST, indent: CAPS.DEPT_REQUEST, "indent-acknowledge": CAPS.DEPT_REQUEST,
        "indent-decide": CAPS.INDENT_APPROVE,
        "store-item": CAPS.STORES_MANAGE, "store-location": CAPS.STORES_MANAGE, "store-move": CAPS.STORES_MANAGE,
        "indent-issue": CAPS.STORES_MANAGE, "indent-close": CAPS.STORES_MANAGE, "store-purchase-order": CAPS.STORES_MANAGE,
        "store-consumption": CAPS.STORES_MANAGE,
        /* Biomedical assets (assets.js). Anyone on the floor may see the register and report a fault; the register,
         * schedules and job cards are the engineer's. */
        /* The dialysis unit (dialysis.js). Reading the schedule and a patient's dialysis record is reading the chart; the
         * session, the dialyzer log, the serology group and putting a patient on a station are the dialysis nurse's bedside
         * charting, emr.vitals, which the doctor holds too. The unit's settings are staff.admin on /org/dialysis-settings. */
        "dialysis-unit": CAPS.EMR_VIEW, "dialysis-patient": CAPS.EMR_VIEW,
        "dialysis-session": CAPS.EMR_VITALS, "dialyzer-event": CAPS.EMR_VITALS, "dialysis-serology": CAPS.EMR_VITALS, "dialysis-book": CAPS.EMR_VITALS,
        assets: CAPS.DEPT_REQUEST, "equipment-complaint": CAPS.DEPT_REQUEST,
        asset: CAPS.ASSET_MANAGE, "asset-event": CAPS.ASSET_MANAGE, "maintenance-schedule": CAPS.ASSET_MANAGE,
        "job-card": CAPS.ASSET_MANAGE, "job-card-update": CAPS.ASSET_MANAGE,
        /* The blood bank's registers (blood-bank.js): the blood bank's own authority, which admin also holds. */
        "blood-bank": CAPS.TRANSFUSION_ISSUE, "blood-donor": CAPS.TRANSFUSION_ISSUE, "donor-screening": CAPS.TRANSFUSION_ISSUE,
        "blood-donation": CAPS.TRANSFUSION_ISSUE, "blood-test-result": CAPS.TRANSFUSION_ISSUE, "blood-components": CAPS.TRANSFUSION_ISSUE,
        "blood-unit-event": CAPS.TRANSFUSION_ISSUE, "blood-pool": CAPS.TRANSFUSION_ISSUE, "blood-sample": CAPS.TRANSFUSION_ISSUE,
        "blood-sample-discard": CAPS.TRANSFUSION_ISSUE, "donor-notification": CAPS.TRANSFUSION_ISSUE,
        /* Hospital support services (2026-09-16). A diet order is a clinical order, emr.treat, with diet.order
         * as the dietitian's alternative (SUPPORT_ALT below); reading one is reading the chart. The kitchen's
         * board and marks are diet.kitchen. CSSD, housekeeping, transport and the mortuary each sit on their
         * own capability; a theatre case's sets are read with the chart. Inspecting a clean is decided below. */
        "diet-order": CAPS.EMR_TREAT, "diet-order-stop": CAPS.EMR_TREAT, "diet-order-history": CAPS.EMR_VIEW,
        "meal-board": CAPS.DIET_KITCHEN, "meal-mark": CAPS.DIET_KITCHEN,
        "cssd-set": CAPS.CSSD_PROCESS, "cssd-load": CAPS.CSSD_PROCESS, "cssd-load-result": CAPS.CSSD_PROCESS,
        "cssd-step": CAPS.CSSD_PROCESS, "cssd-board": CAPS.CSSD_PROCESS, "cssd-case-sets": CAPS.EMR_VIEW,
        "housekeeping-board": CAPS.HOUSEKEEPING_TASK, "housekeeping-task": CAPS.HOUSEKEEPING_TASK,
        "housekeeping-step": CAPS.HOUSEKEEPING_TASK, "housekeeping-report": CAPS.HOUSEKEEPING_TASK,
        "ambulance-vehicle": CAPS.TRANSPORT_DISPATCH, "ambulance-trip": CAPS.TRANSPORT_DISPATCH,
        "ambulance-trip-step": CAPS.TRANSPORT_DISPATCH, "transport-board": CAPS.TRANSPORT_DISPATCH,
        "mortuary-receive": CAPS.MORTUARY_MANAGE, "mortuary-update": CAPS.MORTUARY_MANAGE,
        "mortuary-release": CAPS.MORTUARY_MANAGE, "mortuary-board": CAPS.MORTUARY_MANAGE,
        "approval-request": CAPS.EMR_VITALS, approvals: CAPS.EMR_VIEW,
        "approval-decide": CAPS.EMR_TREAT,
        "medication-order": CAPS.EMR_TREAT, "medication-stop": CAPS.EMR_TREAT, allergy: CAPS.EMR_TREAT, round: CAPS.QUEUE_VIEW, "nurse-worklist": CAPS.EMR_VIEW, mar: CAPS.MED_ADMINISTER,
        // Reading what is due is reading the ward, not acting on it: the same view capability the
        // ward list uses. Nothing here writes, so this grants no ability to move a dose.
        schedule: CAPS.QUEUE_VIEW,
        // The chart's own timeline: the same governed read every one of its sections already uses,
        // just merged and ordered. Seeing it is emr.view, same as flowsheet/criticals — it writes
        // nothing and grants no new authority over the chart.
        timeline: CAPS.EMR_VIEW,
        /* Critical results. SEEING the list is emr.view - a ward that cannot see its open critical
         * results is the failure this whole path exists to prevent, so it is not gated behind the
         * authority to act. ACKNOWLEDGING is emr.treat: it is a clinical decision recorded against a
         * named clinician, and the store enforces the write scope independently. */
        criticals: CAPS.EMR_VIEW, acknowledge: CAPS.EMR_TREAT, "flag-critical": CAPS.EMR_TREAT,
        // S3 P0: whether critical results reach phones, the ladder in force, and which loops told nobody. Ids only.
        "alert-status": CAPS.STAFF_ADMIN, "alert-test": CAPS.STAFF_ADMIN,
        // Who the level-2 ward rule would tell NOW, per ward, as counts per role (no names): the ward list's own bar.
        "alert-cover": CAPS.QUEUE_VIEW,
        // Moving a patient between beds is the same administrative act as admitting them to one.
        transfer: CAPS.QUEUE_ADD, beds: CAPS.QUEUE_VIEW,
        /* The expected discharge date is the treating team's plan: emr.treat to set or revise, emr.view to read.
         * Asking for a transfer is a clinical decision (emr.treat); answering it, assigning the bed, moving the
         * patient and cancelling are the bed-management acts /ward/transfer is already gated on (queue.add). */
        "expected-discharge": CAPS.EMR_TREAT, "expected-discharge-history": CAPS.EMR_VIEW,
        /* NABH KPI 1 times (admission-times.js): the receiving nurse records when the patient reached the bed (emr.vitals);
         * a doctor marks the signed note that is the initial assessment (emr.treat); anyone who reads the chart sees both. */
        "bed-arrival": CAPS.EMR_VITALS, "initial-assessment": CAPS.EMR_TREAT, "admission-times": CAPS.EMR_VIEW,
        /* Hospital-loaded code sets (code-sets.js): loading a licensed release is hospital administration
         * (staff.admin); seeing what is loaded and searching it is anyone who reads the chart (emr.view). */
        "code-set-import": CAPS.STAFF_ADMIN, "code-sets": CAPS.EMR_VIEW, "code-search": CAPS.EMR_VIEW,
        /* Closing the orders this hospital resulted before a result closed anything (order-backfill.js).
         * staff.admin, both halves: it is a maintenance job over the whole archive, not a clinical act,
         * and the dry run reads every open order in the hospital rather than one patient's chart. The
         * write it performs is the ordinary order closure, through the closure actor, on this admin's
         * authority and with their id on every version. */
        "order-backfill-scan": CAPS.STAFF_ADMIN, "order-backfill-close": CAPS.STAFF_ADMIN,
        /* R6-3: closing INGESTED orders the sending system has finished with (source-order-close.js).
         * Same capability and for the same reasons: a maintenance pass over the whole archive whose
         * dry run reads every open order in the hospital. The adapter that sent them may not close
         * an order; this admin, through the local closure actor, may. */
        "source-order-scan": CAPS.STAFF_ADMIN, "source-order-close": CAPS.STAFF_ADMIN,
        /* A hospital's own licensed growth tables (growth-tables.js): loading or withdrawing them is hospital
         * administration; which reference the chart uses is readable by anyone who can see the chart. */
        "growth-table-import": CAPS.STAFF_ADMIN, "growth-tables": CAPS.EMR_VIEW,
        "transfer-request": CAPS.EMR_TREAT, "transfer-respond": CAPS.QUEUE_ADD, "transfer-assign-bed": CAPS.QUEUE_ADD,
        "transfer-execute": CAPS.QUEUE_ADD, "transfer-cancel": CAPS.QUEUE_ADD, "transfer-requests": CAPS.EMR_VIEW,
        /* Discharge milestones (discharge-milestones.js): each step is its own holder's act, chosen from the body below by
         * DISCHARGE_STEP_CAPS; this entry is the strictest, for a step that names none. The board is readable by every
         * desk that records a step (queue.view), and the record grant still decides what each role sees. */
        "discharge-milestone": CAPS.EMR_TREAT, "discharge-progress": CAPS.QUEUE_VIEW,
        /* The transfer centre (transfer-centre.js): taking an outside hospital's call and recording its withdrawal is the
         * admission desk's act (queue.add); accepting or declining a patient is a consultant's (emr.treat); reading the
         * calls, which carry a clinical summary, is a chart read (emr.view). */
        "transfer-centre-request": CAPS.QUEUE_ADD, "transfer-centre-cancel": CAPS.QUEUE_ADD, "transfer-centre-decide": CAPS.EMR_TREAT, "transfer-centre": CAPS.EMR_VIEW,
        /* Staff messaging (staff-messaging.js): whoever may read the chart may talk to colleagues about it. Who may see a
         * patient thread is decided again inside, by reading the patient as the caller; only the author edits or recalls. */
        "staff-messages": CAPS.EMR_VIEW, "staff-message-send": CAPS.EMR_VIEW, "staff-message-edit": CAPS.EMR_VIEW,
        "staff-message-recall": CAPS.EMR_VIEW, "staff-message-read": CAPS.EMR_VIEW, "staff-message-escalate": CAPS.EMR_VIEW,
        "staff-message-people": CAPS.EMR_VIEW,
        /* Patient education (patient-education.js): the library is read by whoever reads the chart; writing, approving and
         * retiring a leaflet and giving one to a patient are a treating clinician's acts. The second-person rule on approval
         * and the approved-only rule on giving are decided inside. */
        "education-leaflets": CAPS.EMR_VIEW, "education-attachments": CAPS.EMR_VIEW,
        "education-leaflet-save": CAPS.EMR_TREAT, "education-leaflet-import-starter": CAPS.EMR_TREAT, "education-leaflet-approve": CAPS.EMR_TREAT, "education-leaflet-retire": CAPS.EMR_TREAT,
        "education-attach": CAPS.EMR_TREAT, "education-detach": CAPS.EMR_TREAT,
        /* Emergency department. Arrival is the same administrative act as admit (queue.add) - it
         * opens a visit, it does not treat one. Triage acuity is the nurse's own record, the same
         * authority as vitals. Disposition closes the visit - the SAME capability discharge already
         * uses below (queue.add) - whether that closing is a discharge home or, via "admitted",
         * a hand-off into admitPatient(), which itself needs only queue.add too. */
        "ed-arrival": CAPS.QUEUE_ADD, "ed-triage": CAPS.EMR_VITALS, "ed-disposition": CAPS.QUEUE_ADD,
        "ed-list": CAPS.QUEUE_VIEW,
        // The triage history, reassessment clock and procedures of one ED visit are chart reads;
        // recording a procedure done is a clinical act of the same standing as an order.
        "ed-record": CAPS.EMR_VIEW, "ed-procedure": CAPS.EMR_TREAT,
        /* Resuscitation bundles. Starting one is "a clinical commitment" (wardsynq-emergency.js's own
         * words) - emr.treat. Reading a running bundle's status is emr.view, the same as the chart
         * it hangs off. */
        "resus-start": CAPS.EMR_TREAT, "resus-mark": CAPS.EMR_TREAT, "resus-waive": CAPS.EMR_TREAT,
        "resus-void": CAPS.EMR_TREAT, resus: CAPS.EMR_VIEW,
        /* ICU device association (HAZ-DEV-01). Scanning a wristband and an asset tag onto each other
         * is the nurse's own bedside act, the same authority as charting a vital - emr.vitals, the
         * same capability that governs everything else DeviceAssociation is granted through
         * (VITALS_TYPES in actor.js). A reading is the same act repeated by the device's own gateway. */
        "device-associate": CAPS.EMR_VITALS, "device-dissociate": CAPS.EMR_VITALS,
        // TASK 6.14: a wristband/QR/NFC tag is the same bedside act as a device association -
        // assign/verify/replace/deactivate/lost/log all EMR_VITALS, same as device-* above.
        // Patient documents (documents.js). Reading and opening is chart access; uploading and withdrawing
        // is the clinician's act; deleting stored bytes after retention is an administrator's.
        documents: CAPS.EMR_VIEW, "document-versions": CAPS.EMR_VIEW, "document-link": CAPS.EMR_VIEW,
        // Referrals (referral.js): making and answering one is a prescriber's act; reading them is chart access.
        referrals: CAPS.EMR_VIEW, "referral-inbox": CAPS.EMR_VIEW, "referral-create": CAPS.EMR_TREAT, "referral-act": CAPS.EMR_TREAT,
        /* Nursing command center (nursing.js). Deciding who looks after a patient is queue.assign, the capability
         * that already means "may decide who takes a patient"; interns and residents do not hold it. The store still
         * checks the write (NurseAssignment is EMR_VITALS scope). Tasks and the obs frequency are the nurse's own
         * charting authority, emr.vitals; reading the panel is chart access. */
        "nurse-assign": CAPS.QUEUE_ASSIGN, "nursing-patient": CAPS.EMR_VIEW, "nursing-task": CAPS.EMR_VITALS,
        "nursing-task-act": CAPS.EMR_VITALS, "obs-frequency": CAPS.EMR_VITALS,
        // Completed hospital forms: nurses document them too (FormResponse is in the nurse write scope).
        "form-responses": CAPS.EMR_VIEW, "form-submit": CAPS.EMR_VITALS,
        /* Pre-admission forms a patient filled in on the portal. Reading them is chart access; accepting or returning one is a
         * clinician's act (it says a clinician read what the patient reported), emr.treat. */
        "intake-responses": CAPS.EMR_VIEW, "intake-review": CAPS.EMR_TREAT,
        "document-upload": CAPS.EMR_TREAT, "document-withdraw": CAPS.EMR_TREAT, "document-purge": CAPS.STAFF_ADMIN,
        // Releasing a document version to the patient portal is the same act as handing over the patient's copy.
        "document-release": CAPS.EMR_TREAT,
        "tag-assign": CAPS.EMR_VITALS, "tag-verify": CAPS.EMR_VITALS, "tag-replace": CAPS.EMR_VITALS,
        "tag-deactivate": CAPS.EMR_VITALS, "tag-lost": CAPS.EMR_VITALS, "tag-log": CAPS.EMR_VITALS,
        // What a printed wristband, tube label or ID slip says about the patient. A read; printing writes nothing.
        "label-data": CAPS.EMR_VIEW,
        "device-ingest": CAPS.EMR_VITALS, "device-status": CAPS.EMR_VIEW, "device-list": CAPS.EMR_VIEW,
        /* The WHO checklist gate (Task 2.3). Every write here is "a clinical commitment" in the same
         * sense wardsynq-emergency.js's own resus bundle already is - emr.treat, unrestricted.
         * Reading a case, an anaesthesia record or an implant log is emr.view, the same as the
         * chart they hang off. */
        "surgery-book": CAPS.EMR_TREAT, "surgery-consent": CAPS.EMR_TREAT, "surgery-marksite": CAPS.EMR_TREAT,
        "surgery-signin": CAPS.EMR_TREAT, "surgery-timeout": CAPS.EMR_TREAT, "surgery-incise": CAPS.EMR_TREAT,
        "surgery-signout": CAPS.EMR_TREAT, "surgery-abandon": CAPS.EMR_TREAT, "surgery-note": CAPS.EMR_TREAT,
        "surgery-disposition": CAPS.EMR_TREAT, "surgery-leave-recovery": CAPS.EMR_TREAT, "surgery-get": CAPS.EMR_VIEW, "surgery-list": CAPS.EMR_VIEW,
        "surgery-board": CAPS.EMR_VIEW,
        /* Theatre times, rescheduling and the unplanned-return flag are written on the case, by the team that writes the
         * case (P3, 2026-09-17). Theatre sessions are the theatre's diary, booked on the same authority as the theatre
         * itself (book-resource, below); utilisation reads that diary. */
        "surgery-reschedule": CAPS.EMR_TREAT, "surgery-times": CAPS.EMR_TREAT, "surgery-return": CAPS.EMR_TREAT,
        "theatre-session": CAPS.QUEUE_ADD, "theatre-session-release": CAPS.QUEUE_ADD, "theatre-utilisation": CAPS.QUEUE_VIEW,
        /* The diagnostics counter checks a patient in the way the OPD desk does; the waiting-time list reads the same
         * diary and visit records the desk already reads. */
        "diagnostic-arrival": CAPS.QUEUE_ADD, "diagnostic-start": CAPS.QUEUE_ADD, "access-times": CAPS.QUEUE_VIEW,
        "anesthesia-start": CAPS.EMR_TREAT, "anesthesia-event": CAPS.EMR_TREAT, "anesthesia-end": CAPS.EMR_TREAT,
        "anesthesia-get": CAPS.EMR_VIEW, implant: CAPS.EMR_TREAT, "implant-list": CAPS.EMR_VIEW,
        // The pre-anaesthetic checkup is the anaesthetist's fitness decision: emr.treat to record, emr.view to read.
        pac: CAPS.EMR_TREAT, "pac-get": CAPS.EMR_VIEW,
        /* Maternity (Task 2.4). Antenatal history, delivery and newborn linkage are clinical
         * commitments the same way a resus bundle or a surgical checklist step is - emr.treat. A
         * partogram observation is the midwife's own bedside charting - emr.vitals, the same
         * authority as a vital sign (VITALS_TYPES/writeCategories "labour" in actor.js). Reading any
         * of it is emr.view, the same as the rest of the chart. */
        pregnancy: CAPS.EMR_TREAT, "pregnancy-get": CAPS.EMR_VIEW, "maternity-status": CAPS.EMR_VIEW, meows: CAPS.EMR_VIEW,
        labour: CAPS.EMR_VITALS, "blood-loss": CAPS.EMR_VITALS, "blood-loss-list": CAPS.EMR_VIEW,
        delivery: CAPS.EMR_TREAT, "delivery-get": CAPS.EMR_VIEW,
        newborn: CAPS.EMR_TREAT, "family-links": CAPS.EMR_VIEW,
        /* APGAR at 1, 5 and 10 minutes: the delivery staff's own bedside scoring - emr.vitals (nurse, midwife,
         * resident, doctor), the same authority as blood loss. A correction is the same write with a reason. */
        apgar: CAPS.EMR_VITALS, "apgar-get": CAPS.EMR_VIEW,
        /* Pediatrics/NICU (Task 2.5). weight-rate/dose-ceiling/age-band are read-only calculators -
         * emr.view, the same authority as reading the chart they help interpret; they persist
         * nothing. A neonatal respiratory/device-settings reading is the same bedside charting act
         * as a vital sign - emr.vitals. A line is a clinical commitment, the same authority
         * migrate-surgery.js's ImplantRecord already uses - emr.treat. */
        "weight-rate": CAPS.EMR_VIEW, "dose-ceiling": CAPS.EMR_VIEW, "age-band": CAPS.EMR_VIEW,
        neonatal: CAPS.EMR_VITALS, line: CAPS.EMR_TREAT, "line-remove": CAPS.EMR_TREAT, "line-list": CAPS.EMR_VIEW,
        /* WHO growth centiles: recorded weights read against a reference, persists nothing - emr.view. */
        growth: CAPS.EMR_VIEW,
        /* The ONCqis bridge (Task 2.6). Linking a plan, recording the oncology diagnosis, an
         * adverse event or a chemo administration are all clinical commitments - emr.treat, the
         * same authority every other cross-module link in this file already needs. Reading any of
         * it is emr.view, the same as the rest of the chart. */
        "onco-link": CAPS.EMR_TREAT, "onco-link-get": CAPS.EMR_VIEW, "onco-diagnosis": CAPS.EMR_TREAT,
        "onco-ae": CAPS.EMR_TREAT, "onco-ae-list": CAPS.EMR_VIEW,
        "onco-chemo": CAPS.EMR_TREAT, "onco-chemo-list": CAPS.EMR_VIEW, "onco-timeline": CAPS.EMR_VIEW,
        "cardio-link": CAPS.EMR_TREAT, "cardio-link-get": CAPS.EMR_VIEW, "cardio-ecg": CAPS.EMR_TREAT,
        "cardio-ecg-list": CAPS.EMR_VIEW, "cardio-timeline": CAPS.EMR_VIEW,
        // TASK 3.5: role separation between blood-bank crossmatch/issue and ward-side bedside
        // administration is NOT implemented here - every stage rides the same emr.treat capability
        // every other "clinical commitment" resource in this file uses, stated explicitly rather
        // than decided unilaterally (see migrate-transfusion.js's own header).
        "transfusion-request": CAPS.EMR_TREAT, "transfusion-crossmatch": CAPS.EMR_TREAT,
        "transfusion-issue": CAPS.EMR_TREAT, "transfusion-bedside-check": CAPS.EMR_TREAT,
        "transfusion-start": CAPS.EMR_TREAT, "transfusion-observe": CAPS.EMR_TREAT,
        "transfusion-reaction": CAPS.EMR_TREAT, "transfusion-complete": CAPS.EMR_TREAT,
        "transfusion-queue": CAPS.EMR_VIEW, "transfusion-trace": CAPS.EMR_VIEW,
        // Charting fluid is the nurse's own record, the same authority as recording a vital.
        fluid: CAPS.EMR_VITALS, balance: CAPS.EMR_VIEW,
        // Handing a patient over is the clinical account of a shift: the same authority as recording
        // a vital, because it is the nurse's own record of their own patients.
        handover: CAPS.EMR_VITALS, "receive-handover": CAPS.EMR_VITALS, handovers: CAPS.EMR_VIEW,
        /* Pharmacy verification is its OWN authority now, not borrowed from the nurse's. The queue
         * is readable by the same capability, because a pharmacist with no way to SEE the orders
         * cannot verify them - which is what made this impossible to do honestly before. */
        "verify-order": CAPS.ORDER_VERIFY, "verification-queue": CAPS.ORDER_VERIFY,
        /* Issuing stock is the same pharmacy authority as verifying. It is NOT med.administer, and
         * that separation is the point: this writes a supply record and never an administration. */
        dispense: CAPS.ORDER_VERIFY, "dispense-return": CAPS.ORDER_VERIFY, dispenses: CAPS.ORDER_VERIFY,
        /* Break-glass. ONLY A CLINICIAN may declare one: emr.vitals is the lowest capability that
         * means "this person has clinical business with patients", which a cashier or an HR user
         * does not hold. It widens what a clinician may SEE in an emergency; it never turns a
         * non-clinician into one. The list is deliberately readable by any clinical role - the whole
         * value of break-glass is that the ward can see it happened, not only an administrator. */
        "break-glass": CAPS.EMR_VITALS, "emergency-chart": CAPS.EMR_VITALS, "break-glass-log": CAPS.EMR_VITALS,
        // TASK 4.15: declaring/deactivating a hospital emergency is EMERGENCY_DECLARE only - never
        // the broader emr.vitals break-glass rides on above, which is a per-patient clinical read,
        // not a governance act. Status/log are EMR_VIEW - the same visibility tier ward-metrics and
        // cosign-queue already use, so most clinical roles see a live emergency banner.
        "emergency-declare": CAPS.EMERGENCY_DECLARE, "emergency-deactivate": CAPS.EMERGENCY_DECLARE,
        "emergency-status": CAPS.EMR_VIEW, "emergency-log": CAPS.EMR_VIEW,
        "emergency-reconciliation": CAPS.EMERGENCY_DECLARE,
        // TASK 5.14: filing an incident is broad (INCIDENT_REPORT); triage/RCA/CAPA/close and the
        // ledger itself are INCIDENT_INVESTIGATE (safety_officer/admin) - the same split
        // EMERGENCY_DECLARE's declare/deactivate hold over one shared resource scope.
        "incident-report": CAPS.INCIDENT_REPORT, "incident-signal": CAPS.INCIDENT_REPORT,
        // P1.14: deciding a signal is (or is not) an incident is the investigator's act.
        "incident-confirm": CAPS.INCIDENT_INVESTIGATE,
        "incident-triage": CAPS.INCIDENT_INVESTIGATE, "incident-rca": CAPS.INCIDENT_INVESTIGATE,
        "incident-capa": CAPS.INCIDENT_INVESTIGATE, "incident-capa-complete": CAPS.INCIDENT_INVESTIGATE,
        "incident-close": CAPS.INCIDENT_INVESTIGATE, "incident-log": CAPS.INCIDENT_INVESTIGATE,
        /* DPDP Act 2023 (dpdp.js). Reading the published notice is for anyone at the desk; recording that a patient
         * was given it is the registering act (queue.add). Publishing it, the data principal request queue, the
         * access answer and the breach register are the Data Protection Officer's (dpdp.manage). */
        "privacy-notices": CAPS.QUEUE_VIEW, "privacy-acknowledgements": CAPS.QUEUE_VIEW, "privacy-acknowledge": CAPS.QUEUE_ADD,
        "privacy-notice": CAPS.DPDP_MANAGE, "data-requests": CAPS.DPDP_MANAGE, "data-request": CAPS.DPDP_MANAGE,
        "data-request-act": CAPS.DPDP_MANAGE, "data-holdings": CAPS.DPDP_MANAGE, "data-breach": CAPS.DPDP_MANAGE, "data-breach-update": CAPS.DPDP_MANAGE,
        /* Retention and legal holds (retention.js, legal opinion H.4). The DPO reads what erasure must keep and places a
         * hold; the medical records officer (register.records) may do both, and only the records officer lifts a hold,
         * with the reference to the disposal of the matter (H.4.4). */
        retention: CAPS.DPDP_MANAGE, "legal-hold": CAPS.DPDP_MANAGE, "legal-hold-lift": CAPS.REGISTER_RECORDS,
        /* The classes with their legal and policy layers (owner's guidance 17 Sep 2026): the same readers as retention. */
        "retention-classes": CAPS.DPDP_MANAGE,
        /* Returns (compliance.js). The indicator tables name no patient and no clinician: analytics.view, the same
         * gate as quality-safety. The DHS self-assessment is the hospital's own statement about itself: staff.admin. */
        "nabh-indicators": CAPS.ANALYTICS_VIEW, "hmis-monthly": CAPS.ANALYTICS_VIEW,
        /* Infection control and quality (infection-control.js, quality-registers.js). Confirming an HAI, reviewing surgical
         * prophylaxis and the antibiogram are infection.control (the laboratory may also read the antibiogram, below);
         * checklists, audits, drills and the registers they feed are quality.audit. Filing an ADR is as broad as filing an
         * incident. An emergency medicine stock-out is written by the ward or pharmacy that finds it. Whether an emergency
         * return was for a similar complaint is a prescriber's call; the list is reading the chart. */
        "infection-control": CAPS.INFECTION_CONTROL, "hai-case": CAPS.INFECTION_CONTROL, "surgical-prophylaxis": CAPS.INFECTION_CONTROL,
        antibiogram: CAPS.INFECTION_CONTROL,
        "quality-registers": CAPS.QUALITY_AUDIT, "audit-template": CAPS.QUALITY_AUDIT, "quality-audit": CAPS.QUALITY_AUDIT, "mock-drill": CAPS.QUALITY_AUDIT,
        "adr-report": CAPS.INCIDENT_REPORT,
        "emergency-stock": CAPS.DEPT_REQUEST, "stock-out": CAPS.DEPT_REQUEST, "stock-out-restore": CAPS.DEPT_REQUEST,
        "ed-returns": CAPS.EMR_VIEW, "ed-return-review": CAPS.EMR_TREAT,
        "dhs-checklist": CAPS.STAFF_ADMIN, "dhs-checklist-save": CAPS.STAFF_ADMIN,
        /* Nurse staffing (nurse-staffing.js, P4). The staffing table reads the ward census, so it is emr.view; recording the
         * running shift's staffing is the ward nurse's act (emr.vitals); a draft roster is the rota manager's (staff.admin),
         * and publishing it is /roster/draft-publish, staff.admin again. A staff injury is reported as broadly as an incident
         * and read by the quality team, the NABH #30 register. */
        "nurse-staffing": CAPS.EMR_VIEW, "nurse-staffing-record": CAPS.EMR_VITALS, "staffing-draft": CAPS.STAFF_ADMIN,
        "staff-injury": CAPS.INCIDENT_REPORT, "staff-injuries": CAPS.QUALITY_AUDIT,
        /* The report builder (report-builder.js). staff.admin at the door, and each dataset re-checks its own read
         * capability, plus emr.view for any column that identifies a patient, inside. */
        "report-run": CAPS.STAFF_ADMIN, "report-save": CAPS.STAFF_ADMIN, "reports-saved": CAPS.STAFF_ADMIN, "report-csv": CAPS.STAFF_ADMIN,
        /* The FHIR export. emr.view because it renders the chart: exporting a record is reading it,
         * and an export door that was easier to open than the chart itself would be the way around
         * every other control on this file. The record service still applies the actor's own read
         * scope on top, so the bundle contains only what that clinician could already see. */
        fhir: CAPS.EMR_VIEW,
        // What another system sent that WardSynQ would not write without a person deciding.
        "fhir-exceptions": CAPS.EMR_VIEW,
        /* FHIR Bulk Data export: the whole hospital's record, by type. staff.admin, the backup
         * export's own gate, plus a clinical read of every type inside fhir-bulk.js. */
        "fhir-export": CAPS.STAFF_ADMIN, "fhir-exports": CAPS.STAFF_ADMIN, "fhir-export-cancel": CAPS.STAFF_ADMIN,
        /* P2.13 webhooks: the integration administrator's act, like the outbound destinations below.
         * staff.admin here AND a clinical actor that may write the record, inside webhooks.js. */
        webhooks: CAPS.STAFF_ADMIN, webhook: CAPS.STAFF_ADMIN, "webhook-update": CAPS.STAFF_ADMIN,
        "webhook-rotate": CAPS.STAFF_ADMIN, "webhook-test": CAPS.STAFF_ADMIN, "webhook-deliveries": CAPS.STAFF_ADMIN,
        /* Owner S2/S4/S5 connectors (connectors.js), Admin Center > Integrations: the webhooks' own double
         * gate, staff.admin here AND a clinical actor that may write the record inside the handler. */
        connectors: CAPS.STAFF_ADMIN, "connector-save": CAPS.STAFF_ADMIN, "connector-test": CAPS.STAFF_ADMIN,
        // Owner S6 A1: the hospital's ABDM profile is the "abdm" connector; this is its checklist view.
        "abdm-profile": CAPS.STAFF_ADMIN,
        /* S6 A5, ABHA at the check-in sheet: the person who registers patients, with owner A5's role table
         * (abhaDeskCan) applied per step inside abdm-desk.js. */
        "abdm-desk": CAPS.QUEUE_ADD, abha: CAPS.QUEUE_ADD,
        /* Scan and Share (abdm-share.js): the counter QRs and today's shared profiles are the desk's queue view;
         * putting the MR number on a shared token is registering, the desk's add. */
        "abdm-share": CAPS.QUEUE_VIEW, "abdm-share-register": CAPS.QUEUE_ADD,
        /* ABDM on the chart (abdm-chart.js): reading what is linked and requested is reading the chart; asking another
         * facility for records, fetching them, and linking a stay are the treating clinician's acts. */
        "abdm-records": CAPS.EMR_VIEW, "abdm-link-stay": CAPS.EMR_TREAT, "abdm-consent-request": CAPS.EMR_TREAT, "abdm-fetch": CAPS.EMR_TREAT,
        // HFR and HPR checks (abdm-registry.js): the ABDM profile's own gate.
        "abdm-registry-check": CAPS.STAFF_ADMIN,
        /* Connected apps (SMART client registration, smart-clients.js), Admin Center > Integrations.
         * staff.admin here AND a clinical actor that may write the record, inside the handlers -
         * the webhooks' own double gate, so hr is refused on every one of these too. */
        "smart-clients": CAPS.STAFF_ADMIN, "smart-client-save": CAPS.STAFF_ADMIN,
        "smart-client-remove": CAPS.STAFF_ADMIN, "smart-enable": CAPS.STAFF_ADMIN,
        // TASK 7 STEP 1: who WardSynQ believes when a feed says who it is. staff.admin, the same
        // capability that manages the staff->role mapping - registering a trusted source system is
        // exactly that kind of hospital-administration act, never a clinical one.
        "source-grant": CAPS.STAFF_ADMIN, "source-revoke": CAPS.STAFF_ADMIN, "source-grants": CAPS.STAFF_ADMIN,
        /* TASK 7.4: the outbound side. ALL of it is staff.admin, including the send itself. Deciding
         * that a chart leaves this building for another organisation is an administrative and
         * information-governance act, not a bedside one - a clinician who can read a record has no
         * authority to transmit it elsewhere, and an outbound door that opened at emr.view would be
         * the easiest way around every disclosure control in this file. */
        "outbound-destination": CAPS.STAFF_ADMIN, "outbound-destination-revoke": CAPS.STAFF_ADMIN,
        "outbound-destinations": CAPS.STAFF_ADMIN, "outbound-send": CAPS.STAFF_ADMIN,
        "outbound-dispatch": CAPS.STAFF_ADMIN, "outbound": CAPS.STAFF_ADMIN, "outbound-replay": CAPS.STAFF_ADMIN,
        hl7: CAPS.EMR_TREAT,
        /* DECIDING is emr.treat: "this is the same person" and "the feed's version replaces ours"
         * are clinical judgements about a chart, and they are recorded under the decider's name. */
        "fhir-exception-resolve": CAPS.EMR_TREAT,
        "smart-launch": CAPS.EMR_VIEW,
        /* Taking a medicines history is a nurse-or-pharmacist act (emr.vitals covers the ward
         * staff who do it). DECIDING what happens to a home medicine is prescribing-adjacent and
         * belongs to the treating clinician, so it is emr.treat. */
        "med-history": CAPS.EMR_VITALS, "med-decide": CAPS.EMR_TREAT, "med-reconciliation": CAPS.EMR_VIEW,
        // What is outstanding on the ward. A count of open items, naming no patient except on the
        // oldest unacknowledged critical result - so it is readable by the ward, at emr.view.
        metrics: CAPS.EMR_VIEW, "patient-flow": CAPS.EMR_VIEW,
        /* TASK 10: the Hospital Digital Twin. Reads exactly what patient-flow/metrics/emergency-
         * status/etc already gate at EMR_VIEW - the twin composes their answers, so it never needs a
         * broader cap than the narrowest section it fuses. Reconstruction reads deep version history
         * across the whole tenant, which is the same forensic-reach reasoning backup.js's own
         * STAFF_ADMIN gate uses, so it is gated a step higher than a live read. The Copilot and agent
         * routes write nothing clinical (a TwinInteraction and a draft list respectively) and stay at
         * EMR_VIEW for the same reason MaiK's own patient-facing routes do: reading is the bar, the
         * write it produces is scoped by a dedicated service actor, not by the asker's own grant. */
        twin: CAPS.EMR_VIEW, "twin-reconstruct": CAPS.STAFF_ADMIN, "twin-predict": CAPS.EMR_VIEW,
        /* TASK 10 observability pass: the health report reads across MaiKInteraction and
         * BreakGlassGrant rosters tenant-wide, the same forensic reach twin-reconstruct's own
         * STAFF_ADMIN gate exists for - never a clinical read, so never EMR_VIEW. */
        "operational-health": CAPS.STAFF_ADMIN,
        "twin-simulate": CAPS.EMR_VIEW, "twin-copilot": CAPS.EMR_VIEW, "twin-review": CAPS.EMR_VIEW,
        "twin-agent-queue": CAPS.EMR_VIEW,
        /* P2.10: trends. The series are the command center's numbers over time, so they sit at the twin's
         * own emr.view; a finance series also needs billing.view, checked in the handler. The event list
         * names records, so it is gated as record-detail is, plus the ward's department scope. */
        trends: CAPS.EMR_VIEW, "trend-events": CAPS.EMR_VIEW,
        // TASK 4.12: hospital reports. Patient-flow/clinical-operations ride the same emr.view as the
        // live queues they wrap. Billing/claims/pharmacy/HIM report at the same capability their own
        // live routes already require - a report is not a way to read what the underlying route
        // itself refuses.
        "report-patient-flow": CAPS.EMR_VIEW, "report-clinical-operations": CAPS.EMR_VIEW,
        "report-billing": CAPS.BILLING_VIEW, "report-claims": CAPS.BILLING_VIEW,
        "report-pharmacy": CAPS.ORDER_DISPENSE, "report-him": CAPS.STAFF_ADMIN,
        // The laboratory. Its own authority: releasing a result is not treating a patient.
        "release-result": CAPS.LAB_RESULT, "pending-tests": CAPS.LAB_RESULT, "verify-result": CAPS.LAB_RESULT, "results-to-verify": CAPS.LAB_RESULT,
        /* Laboratory analysers (lab-analysers.js). The register and the connector key are the deployment owner's
         * configuration: staff.admin, and a clinical actor inside, so hr is refused as it is for every connector.
         * The analyser results waiting on the bench, quality control and the rejection counts are the laboratory's
         * own work: lab.result, the authority that releases results. */
        "lab-analysers": CAPS.STAFF_ADMIN, "lab-analyser-save": CAPS.STAFF_ADMIN, "lab-connector-key": CAPS.STAFF_ADMIN,
        "analyser-inbox": CAPS.LAB_RESULT, "analyser-release": CAPS.LAB_RESULT, "analyser-dismiss": CAPS.LAB_RESULT,
        "lab-qc": CAPS.LAB_RESULT, "lab-qc-material": CAPS.LAB_RESULT, "lab-qc-run": CAPS.LAB_RESULT, "lab-qc-action": CAPS.LAB_RESULT,
        "specimen-rejections": CAPS.LAB_RESULT,
        /* Microbiology and histopathology (P1.9). Writing either, and the bench's in-progress list, is the
         * laboratory's release authority. The chart reading them is reading the chart. */
        "culture-report": CAPS.LAB_RESULT, "cultures-in-progress": CAPS.LAB_RESULT,
        "histopathology-report": CAPS.LAB_RESULT, "histopathology-addendum": CAPS.LAB_RESULT,
        "pathology-reports": CAPS.EMR_VIEW,
        /* Resolving identity is the registration authority, not a clinical one: it is the same act
         * as creating the record in the first place. Reading who a patient is needs only emr.view -
         * a clinician who followed a link to a merged record must be told where the chart went. */
        merge: CAPS.QUEUE_ADD, unmerge: CAPS.QUEUE_ADD, identity: CAPS.EMR_VIEW,
        /* Which safety rules are being overridden. Per RULE, never per clinician - see
         * override-analytics.js. Readable by any clinician, because the people the rules fire at
         * are the ones best placed to say a rule is wrong. */
        overrides: CAPS.EMR_VIEW,
        /* Order sets. Seeing what a set WOULD order is emr.view; preparing and recording an
         * application is emr.treat, because applying a set is ordering. The set itself writes no
         * order - every request still goes through the ordinary ordering route. */
        "order-sets": CAPS.EMR_VIEW, "prepare-set": CAPS.EMR_TREAT, "applied-set": CAPS.EMR_TREAT,
        /* Consent. Taking one is ward-staff work - a nurse witnesses and records what a patient
         * agreed to - so emr.vitals, the same authority as the rest of what she records. Reading is
         * emr.view: a refusal nobody can see is a refusal that gets asked again. */
        consent: CAPS.EMR_VITALS, "withdraw-consent": CAPS.EMR_VITALS, consents: CAPS.EMR_VIEW,
        /* The diary is the front desk's: booking, cancelling and marking arrival are the same
         * administrative act as registering a walk-in. PROMISING a follow-up is clinical - it is a
         * decision that the patient needs to be seen again - so that one is emr.treat. */
        book: CAPS.QUEUE_ADD, appointment: CAPS.QUEUE_ADD, schedule_: CAPS.QUEUE_VIEW,
        "follow-up": CAPS.EMR_TREAT, diary: CAPS.QUEUE_VIEW,
        /* The care plan is nursing work: setting goals and recording whether they were met is what
         * a nurse does all shift, so emr.vitals. Reading it is emr.view. */
        "care-plan": CAPS.EMR_VITALS, progress: CAPS.EMR_VITALS, plan: CAPS.EMR_VIEW,
        // Writing a clinical note from a template is authoring a clinical document: emr.treat.
        templates: CAPS.EMR_VIEW, "note": CAPS.EMR_TREAT,
        /* Signing and co-signing are the same act and the same capability: what separates them is
         * the actor's registration, which the store checks, not a capability a hospital can grant. */
        "note-submit": CAPS.EMR_TREAT, "note-sign": CAPS.EMR_TREAT, "cosign-queue": CAPS.EMR_VIEW,
        "completion-queue": CAPS.EMR_VIEW,
        /* The downtime pack is the whole ward's chart on one sheet, so it needs the authority to read
         * a chart - not the lower bar that opens the bed list. It writes nothing. */
        downtime: CAPS.EMR_VIEW,
        // Measures about the system, naming no clinician. Readable by anyone who can read a chart,
        // for the same reason the override report is: the people the machinery acts on can see it.
        quality: CAPS.EMR_VIEW,
        /* P1.14: the quality and safety measures WITH their case lists. analytics.view, not emr.view:
         * a case list is a hospital-wide list of patients behind a rate, which is analytics, and the
         * record read below still applies the actor's own read scope on top. */
        "quality-safety": CAPS.ANALYTICS_VIEW,
        /* A registry NAMES PATIENTS beside their diagnoses - chart-level PHI, and exactly what a
         * browsing incident looks like. So it needs the authority to read a chart, not the lower bar
         * that opens a ward list. quality.js, which names nobody, sits at the same level because it
         * cannot go lower; this one could not go lower even if it wanted to. */
        registries: CAPS.EMR_VIEW,
        /* Taking a sample is nursing work, the same authority as recording a vital. The outcome
         * falls back to lab.result above, because the laboratory is the half that receives it. */
        collect: CAPS.EMR_VITALS, "specimen-outcome": CAPS.EMR_VITALS, collections: CAPS.EMR_VIEW,
        // Asking for an investigation is a clinical act, like prescribing.
        investigation: CAPS.EMR_TREAT,
        // LT-15: the list a test is picked from. Reading it is reading the chart's order form, nothing more.
        "investigation-catalogue": CAPS.EMR_VIEW,
        /* Reporting an imaging study is the radiologist's own act, granted by lab.result - the same
         * authority the laboratory reports under. A reporter is a reporter, and it writes only its
         * own report. */
        "report-imaging": CAPS.LAB_RESULT,
        /* Protocolling is the radiology department's own act, the same authority that reports the
         * study. It decides whether contrast is given, so it is emphatically not the ward's. */
        "protocol-context": CAPS.LAB_RESULT, "protocol-set": CAPS.LAB_RESULT,
        /* TASK 7.7: the modality worklist - what the scanner is being asked to do today.
         *
         * emr.view, NOT lab.result, and the reason matters. A worklist item is patient demographics
         * (name, id, date of birth, sex) beside a requested procedure, and emr.view is exactly the
         * capability that already reads those. lab.result would have looked stricter and been
         * broken: the laboratory grant deliberately cannot read Patient at all ("and never reads the
         * chart", pinned in the role-mapping test), and a worklist with no identity on it is worse
         * than no worklist. Widening the lab grant to make this work would have overturned a
         * considered boundary for the convenience of one feature, so it was not done. */
        "imaging-worklist": CAPS.EMR_VIEW,
        /* P1.10: which study answers each imaging order, and a launch link into the hospital's own
         * viewer. Reading an order and its study is reading the chart: emr.view, the worklist's bar. */
        "imaging-studies": CAPS.EMR_VIEW,
        /* The in-app viewer (dicom-viewer.js): the study's series and each image, proxied from the hospital's
         * archive. Looking at a study is reading the chart, so it is the same bar as the link above. */
        "imaging-series": CAPS.EMR_VIEW, "imaging-instance": CAPS.EMR_VIEW,
        /* PACS-AI model results (imaging-ai.js): reading the AI draft is reading the chart;
         * filing it as the preliminary report is the reporter's act, like report-imaging. */
        "imaging-ai-results": CAPS.EMR_VIEW, "imaging-ai-report": CAPS.LAB_RESULT,
        /* TASK 8. ASKING reads the chart and writes no clinical content, so it is emr.view - the same
         * capability that reads the record it summarises, and no wider. REVIEWING is emr.treat:
         * accepting a drafted note puts an unsigned note on the chart, which is a clinical act, and
         * the AI actor it writes as is capped to no wider than the reviewer's own scope. */
        "maik-ask": CAPS.EMR_VIEW, "maik-interactions": CAPS.EMR_VIEW, "maik-review": CAPS.EMR_TREAT,
        /* TASK 8.9. Explaining a safety verdict reads the order, the allergy list and the medicines -
         * the same chart emr.view already reads - and writes no clinical content. It is deliberately
         * NOT gated higher than the deterministic screens that show the same verdict: a control that
         * makes the explanation harder to reach than the finding it explains would push clinicians
         * back to the terser screen, which is the opposite of the intent. */
        "maik-explain-safety": CAPS.EMR_VIEW,
        /* TASK 8.10. Configuration status: which providers are reachable and which may receive
         * patient data. It returns no credential and no fingerprint of one, so emr.view is the right
         * bar - the people who need to know whether MaiK is actually on are the ones using it. */
        "maik-status": CAPS.EMR_VIEW,
        // Charting a pump is the bedside's act, exactly like giving a dose.
        infusion: CAPS.MED_ADMINISTER, infusions: CAPS.EMR_VIEW,
        // Charting a wound is nursing work, the same authority as a vital or a fluid entry.
        wound: CAPS.EMR_VITALS, wounds: CAPS.EMR_VIEW,
        // Reading the flowsheet is reading the chart. It writes nothing.
        flowsheet: CAPS.EMR_VIEW,
        /* An early warning score is a reading of the chart's own vitals. It writes nothing and
         * escalates nobody, so it needs the authority to read a chart and no more. */
        news2: CAPS.EMR_VIEW,
        /* P2.3 surveillance (surveillance.js). Reading signals is reading the chart. Acknowledging one with a
         * note is a bedside act by whoever looks after the patient: emr.vitals, like the obs it usually cites. */
        surveillance: CAPS.EMR_VIEW, "surveillance-ack": CAPS.EMR_VITALS,
        /* P2.12 pathways (pathways.js). Reading the published pathways, a patient's progress and the specialty
         * panel is reading the chart. Enrolling a patient and overriding a step are clinical decisions: emr.treat.
         * Authoring and publishing are hospital configuration, under /pathways (staff.admin), not here. */
        pathways: CAPS.EMR_VIEW, "pathway-progress": CAPS.EMR_VIEW, specialty: CAPS.EMR_VIEW,
        "pathway-enrol": CAPS.EMR_TREAT, "pathway-override": CAPS.EMR_TREAT,
        /* The ICU bedside record (icu-care.js). Charting a gas, a ventilator setting, a RASS or a round
         * checklist is the nurse's charting act, emr.vitals, the capability IcuRecord is granted
         * through in actor.js. Reading the ICU cards, with the SOFA and the advisory sepsis screen
         * worked out from them, is reading the chart. */
        "icu-record": CAPS.EMR_VITALS, icu: CAPS.EMR_VIEW,
        /* G2: a decision about a bedside write that waited on a device and came back as a conflict or a
         * refusal. emr.view opens the door; the route then asks for the capability the write itself needs. */
        "offline-resolve": CAPS.EMR_VIEW,
        /* Recording that a value was decisive is part of reading a chart, so it needs the authority
         * to read one - emr.vitals, the same bar as charting an observation about the patient.
         * Asking WHO to tell about a correction is emr.view: it is the safety question, and the
         * people who have to make the calls must be able to ask it. */
        read: CAPS.EMR_VITALS, readers: CAPS.EMR_VIEW,
        /* Billing. Coding a claim and moving it through its lifecycle is billing.charge - the
         * cashier's own capability, deliberately NOT a clinical one: the whole point of
         * wardsynq-billing.js is that the money never gets a write path to the chart, and giving a
         * coder an EMR capability to reach these routes would have handed them exactly that.
         *
         * Reading a patient's claims is billing.view. The upcoding watchlist is STAFF_ADMIN, because
         * the module's own instruction is that it is checked "by somebody who is not paid on
         * collections" - and billing.view is precisely the person who is. */
        claim: CAPS.BILLING_CHARGE, "claim-state": CAPS.BILLING_CHARGE, preauth: CAPS.BILLING_CHARGE,
        // NHCX (nhcx.js): asking a payer about coverage or a request's status is the same authority as sending the request.
        "nhcx-eligibility": CAPS.BILLING_CHARGE, "hcx-status": CAPS.BILLING_CHARGE,
        claims: CAPS.BILLING_VIEW, upcoding: CAPS.STAFF_ADMIN,
        // P1.5: a pre-admission estimate is a financial record written by the same authority that codes a claim.
        "claim-estimate": CAPS.BILLING_CHARGE,
        /* rcm-claims-ops (claims-ops.js): reading the checklist, the evidence pack and the desk's lists is reading bills;
         * a payer query or enhancement on a pre-authorisation and saving an evidence pack change a claim record. */
        "claim-checks": CAPS.BILLING_VIEW, "rcm-worklists": CAPS.BILLING_VIEW, "cashless-stays": CAPS.BILLING_VIEW, "preauth-event": CAPS.BILLING_CHARGE,
        "claim-evidence": method === "POST" ? CAPS.BILLING_CHARGE : CAPS.BILLING_VIEW,
        // TASK 4.9: a third-party record request is a records-custody function, not clinical or
        // billing work - staff.admin, the same authority every other org-administration action in
        // this file already uses, pending a real site adding a dedicated HIM role.
        "roi-request": CAPS.STAFF_ADMIN, "roi-authorize": CAPS.STAFF_ADMIN, "roi-deny": CAPS.STAFF_ADMIN,
        "roi-cancel": CAPS.STAFF_ADMIN, "roi-fulfill": CAPS.STAFF_ADMIN, roi: CAPS.STAFF_ADMIN, "roi-requests": CAPS.STAFF_ADMIN,
        /* Charge capture reads what was DONE and proposes nothing binding, so it sits with the rest
         * of coding at billing.charge. It writes nothing at all - not even a Claim. */
        charges: CAPS.BILLING_CHARGE,
        // TASK 4.6: raising an invoice and posting a financial event against it is billing.charge,
        // the same authority as coding a claim. Reading it (a balance, a reconciliation footing) is
        // billing.view - the actual reason that capability exists, per the note above.
        invoice: method === "POST" ? CAPS.BILLING_CHARGE : CAPS.BILLING_VIEW, "invoice-discount": CAPS.BILLING_CHARGE, "invoice-deposit": CAPS.BILLING_CHARGE,
        "invoice-payment": CAPS.BILLING_CHARGE, "invoice-refund": CAPS.BILLING_CHARGE, "invoice-adjustment": CAPS.BILLING_CHARGE,
        // Owner S2: asking the gateway for a link is taking money (billing.charge); reading them is reading bills.
        "invoice-payment-link": CAPS.BILLING_CHARGE, "payment-requests": CAPS.BILLING_VIEW,
        "invoice-writeoff": CAPS.BILLING_CHARGE, "invoice-void": CAPS.BILLING_CHARGE,
        // gap-claims-gst B: notes, the parties on a bill (gst-parties) and e-invoice reporting all change a bill.
        "invoice-credit-note": CAPS.BILLING_CHARGE, "invoice-debit-note": CAPS.BILLING_CHARGE, "invoice-parties": CAPS.BILLING_CHARGE,
        "invoice-irn": CAPS.BILLING_CHARGE, "invoice-irn-cancel": CAPS.BILLING_CHARGE, "einvoice-status": CAPS.BILLING_VIEW,
        /* gap-claims-gst-2 (packages.js): the package master is price list authority (staff.admin writes, as the Price
         * list does); putting a stay on a package changes its bill (billing.charge); reading either is reading bills. */
        packages: CAPS.BILLING_VIEW, "package-versions": CAPS.BILLING_VIEW, "package-save": CAPS.STAFF_ADMIN,
        "stay-package": CAPS.BILLING_CHARGE, "stay-packages": CAPS.BILLING_VIEW, "package-pack": CAPS.BILLING_VIEW,
        // gst-parties (stay-payer.js): who settles a stay changes its bill, the same authority as putting it on a package.
        "stay-payer": CAPS.BILLING_CHARGE,
        invoices: CAPS.BILLING_VIEW,
        /* Stock control is the dispensing side of pharmacy. Nothing behind these routes can refuse a
         * dispense: a count is a belief and the box in the pharmacist's hand is the fact. */
        "stock-move": CAPS.ORDER_DISPENSE, stock: CAPS.ORDER_DISPENSE, "stock-fefo": CAPS.ORDER_DISPENSE, "stock-reconcile": CAPS.ORDER_DISPENSE,
        /* Asking "is this person already here" is the front desk's work, and it is the same
         * authority that registers them - QUEUE_ADD. It proposes candidates and can link nothing:
         * a merge is a separate, human, retractable claim through its own route. */
        "id-match": CAPS.QUEUE_ADD,
        /* The patient's own copy. Seeing what the patient WOULD be given is reading the chart, so
         * emr.view. HANDING IT OVER IS EMR_TREAT: deciding a patient is ready to be told what is in
         * their record is a clinical act, not a clerical one, and the person who does it has to be
         * the person who can answer the questions it produces. */
        "patient-copy": CAPS.EMR_VIEW, "patient-release": CAPS.EMR_TREAT,
        /* Enrolling a patient for their own access, and ending it. EMR_TREAT: enrolment is where the
         * whole chain of trust is established and it happens with the patient in front of you, which
         * is the same bar as deciding they are ready to be told what is in their record. The
         * patient's own two routes are NOT here - they live under /api/portal, outside the block
         * that assumes an employee. */
        "patient-enrol": CAPS.EMR_TREAT, "patient-revoke": CAPS.EMR_TREAT, "patient-grants": CAPS.EMR_TREAT,
        /* The patient message worklist is readable by any clinician - an unanswered message is a
         * ward-level safety fact, not one doctor's inbox. ANSWERING is EMR_TREAT: replying to a
         * patient's clinical question is a clinical act, and nothing non-human can reach it. */
        "patient-messages": CAPS.EMR_VIEW, "patient-reply": CAPS.EMR_TREAT,
        /* The analytics extract is meant to LEAVE the building, which is a different act from
         * reading a ward's own measures. analytics.view, not emr.view: the person who takes numbers
         * out is not automatically every clinician who can open a chart. It names no patient. */
        "analytics-extract": CAPS.ANALYTICS_VIEW,
        /* Authoring the hospital's own advisories is an administrative act by whoever owns the
         * configuration, not a clinical one - and the check writes nothing and activates nothing. */
        "advisory-check": CAPS.STAFF_ADMIN,
        /* THE BACKUP EXPORT HANDS OVER AN ENTIRE HOSPITAL. It deliberately bypasses the per-actor
         * read scoping every other route obeys, because a backup filtered by somebody's permissions
         * restores into a chart with holes in it. So no clinical capability reaches it at any dose:
         * it is STAFF_ADMIN, the person who owns the deployment, and every page is audited. */
        backup: CAPS.STAFF_ADMIN, "backup-status": CAPS.STAFF_ADMIN,
        /* P2.17. Reading everyone's access pattern, and recording a review or a restore test, is the
         * deployment owner's act. No clinical capability reaches it: a doctor or nurse gets 403.
         * safety_officer is NOT added - it is clinical-incident safety, not account security. */
        "security-report": CAPS.STAFF_ADMIN, "audit-rows": CAPS.STAFF_ADMIN, "security-review": CAPS.STAFF_ADMIN, "restore-test": CAPS.STAFF_ADMIN,
        "actor-names": CAPS.STAFF_ADMIN,
        // Owner 2026-09-16: who did something on a chart is part of reading it (pharmacy, lab and blood bank: below).
        "staff-identities": CAPS.EMR_VIEW,
        /* P2.17 anchor acknowledgement. The capability gate only narrows this to staff.admin, which
         * hr and admin members hold too: the hospital-owner check happens at the route itself, fail
         * closed, so naming the capability here grants nobody the acknowledgement. */
        "audit-anchor-acknowledge": CAPS.STAFF_ADMIN,
        /* P2.15. Which dependencies are down and what that means on a ward. The deployment owner's view:
         * it names storage and provider state, never patient data, and no clinical capability reaches it. */
        "system-health": CAPS.STAFF_ADMIN,
        // ADT out. Reading a stay in another wire format is still reading a chart, so it needs the
        // authority to read one. It writes nothing and there is no inbound listener.
        adt: CAPS.EMR_VIEW, oru: CAPS.EMR_VIEW, cda: CAPS.EMR_VIEW,
        /* Putting somebody on the waiting list is the same administrative act as admitting them to a
         * bed - the front desk's work. It reserves nothing and admits nobody. */
        "request-admission": CAPS.QUEUE_ADD, "close-admission-request": CAPS.QUEUE_ADD, "waiting-list": CAPS.QUEUE_VIEW,
        // Booking a room is the front desk's act, the same authority as booking an appointment.
        "book-resource": CAPS.QUEUE_ADD, "resource-state": CAPS.QUEUE_ADD, "resource-schedule": CAPS.QUEUE_VIEW,
        // TASK 4.5: blocking a diary or a resource for a period is the SAME front-desk scheduling
        // authority as booking/cancelling one - not a clinical decision.
        "block-period": CAPS.QUEUE_ADD, "cancel-blackout": CAPS.QUEUE_ADD, blackouts: CAPS.QUEUE_VIEW,
        // Risk assessment is nursing work, like the rest of the flowsheet.
        "risk-tools": CAPS.EMR_VIEW, assess: CAPS.EMR_VITALS, "risk-action": CAPS.EMR_VITALS, risks: CAPS.EMR_VIEW,
        /* Sending a prescription is part of prescribing, so queueing is emr.treat. Recording what
         * the transport said, and resolving a failure by printing it instead, is desk work. */
        transmit: CAPS.EMR_TREAT, "transmit-send": CAPS.QUEUE_ADD, "transmit-outcome": CAPS.QUEUE_ADD, "transmit-resolve": CAPS.QUEUE_ADD, outbox: CAPS.QUEUE_VIEW,
        // Closing a stay is the administrative act QUEUE_ADD already covers for opening one.
        // The summary is a clinical document: drafting and signing it are EMR_TREAT.
        discharge: CAPS.QUEUE_ADD, "discharge-summary": CAPS.EMR_TREAT, "sign-discharge-summary": CAPS.EMR_TREAT,
        // What stands between this stay and its discharge: seen by whoever may close it.
        "discharge-checklist": CAPS.QUEUE_ADD,
        // Asserting a diagnosis is a clinical act; reading the list is not.
        problem: CAPS.EMR_TREAT, problems: CAPS.EMR_VIEW,
        /* The Report Bug button (bug-reports.js). queue.view is the door every operational role holds; a member
         * holding none of it (the oncqis roles, academic_cell) is let in below by membership alone, because any
         * member may report and see their own reports. Changing a report's status or removing it is the
         * hospital admin's: staff.admin here, and the role itself checked in the handler, so hr is refused. */
        "bug-report": CAPS.QUEUE_VIEW, "bug-reports": CAPS.QUEUE_VIEW,
        "bug-report-status": CAPS.STAFF_ADMIN, "bug-report-remove": CAPS.STAFF_ADMIN,
        /* Statutory registers (register-routes.js), 2026-09-16. Each register is its own authority and a register's
         * custodian is named here: the pharmacist and ward in-charge keep the NDPS book, the radiologist and
         * obstetrician Form F, the obstetrician and medical records the MTP register, medical records the births,
         * deaths and medico-legal register, the public health nodal officer the notifiable disease register. The
         * doctors who CREATE entries (an MLC, a cause-of-death certificate, a notification) are named per route;
         * the alternatives are below the table. The form definitions carry no data, so any member may read them. */
        "register-schema": CAPS.QUEUE_VIEW,
        "register-ndps": CAPS.REGISTER_NDPS,
        "register-formf": CAPS.REGISTER_PCPNDT,
        "register-mtp": CAPS.REGISTER_MTP,
        "register-vital": CAPS.REGISTER_RECORDS,
        "register-mccd": CAPS.EMR_TREAT,
        "register-mlc": method === "POST" ? CAPS.MLC_RECORD : CAPS.REGISTER_RECORDS, "mlc-patient": CAPS.MLC_RECORD,
        // Yes or no and the MLC number on the chart, for everyone who may read the chart. The details stay in the register.
        "mlc-flag": CAPS.EMR_VIEW,
        "register-notification": method === "POST" ? CAPS.EMR_TREAT : CAPS.REGISTER_IHIP, "notifiable-prompts": CAPS.EMR_VIEW,
        /* HR beyond the rota (hr-attendance.js, hr-records.js). Every member clocks and reads their own records
         * (queue.view, the identity taken from their membership, never the body); everything about other staff is
         * staff.admin, which the hr role holds without any clinical actor. */
        "hr-my-records": CAPS.QUEUE_VIEW, "hr-clock": CAPS.QUEUE_VIEW, "hr-alert-ack": CAPS.QUEUE_VIEW,
        "hr-attendance": CAPS.STAFF_ADMIN, "hr-attendance-correct": CAPS.STAFF_ADMIN, "hr-attendance-import": CAPS.STAFF_ADMIN,
        /* Loading a replaced HIS's patients, prices and suppliers (legacy-import.js) is hospital administration. The route
         * also asks for the capability the manual door for that kind needs, so an import never reaches further than typing. */
        "legacy-import": CAPS.STAFF_ADMIN,
        /* Owner 2026-10-04: the old system's balance carried onto a stay open at switch-over (opening-balance.js). Hospital
         * administration AND a bill line, so staff.admin here and billing.charge asked at the route, as the import's kind. */
        "opening-balance": CAPS.STAFF_ADMIN,
        "hr-credentials": CAPS.STAFF_ADMIN, "hr-credential-save": CAPS.STAFF_ADMIN, "hr-credential-alerts": CAPS.STAFF_ADMIN,
        "hr-training": CAPS.STAFF_ADMIN, "hr-course-save": CAPS.STAFF_ADMIN, "hr-session-save": CAPS.STAFF_ADMIN,
        "hr-session-attendance": CAPS.STAFF_ADMIN, "hr-training-record": CAPS.STAFF_ADMIN,
        /* Patient communication (patient-messaging.js) and feedback (patient-feedback.js). Recording a patient's
         * opt-in is the front desk's registration work (queue.add); settings, the delivery log, sending and the
         * feedback dashboard are staff.admin. */
        "comm-preference": CAPS.QUEUE_ADD,
        "comm-log": CAPS.STAFF_ADMIN, "comm-run": CAPS.STAFF_ADMIN, "comm-retry": CAPS.STAFF_ADMIN,
        "feedback-dashboard": CAPS.STAFF_ADMIN, "feedback-recovery": CAPS.STAFF_ADMIN,
      };
      /* Every eMAR transition needs MED_ADMINISTER, including verify and dispense.
       *
       * Those two are a pharmacist's act in a hospital with a unit-dose pharmacy, and ORDER_DISPENSE
       * exists for exactly that person. It is NOT used here, and the reason is worth stating: verify
       * and dispense WRITE the MedicationAdministration record, so granting them to ORDER_DISPENSE
       * would mean granting the pharmacy role write access to that resource - and a role that can
       * write it through the raw record API could post a fabricated "administered" row without ever
       * going near a bedside. The ward-stock model, where the nurse holding the dose walks it
       * through its own states, needs no such grant. Pharmacy verification as a distinct authority
       * is a real feature and is deliberately left to a later pass with its own narrower grant. */
      /* READING the discharge summary is reading the chart; DRAFTING one authors a clinical
       * document. The same path is both, so the capability follows the method: a ward nurse can
       * open the summary and see what is still outstanding without being able to write it. */
      /* A bulk export under /ward/fhir is not a chart read: it is the whole hospital, so it takes the
       * fhir-export gate rather than the fhir sub's emr.view. */
      const bulkFhirPath = sub === "fhir" && (/^\$export/.test(parts[2] || "") || (parts[2] === "Patient" && parts[3] === "$export") || (parts[2] === "Group" && parts[4] === "$export"));
      const need = sub === "mar" ? CAPS.MED_ADMINISTER
        : bulkFhirPath ? capFor["fhir-export"]
        /* The audit trail as FHIR AuditEvent is not a chart read either: the security review's own gate. */
        : (sub === "fhir" && parts[2] === "AuditEvent") ? capFor["security-report"]
        // A Subscription is a webhook seen through FHIR: the webhooks' own gate.
        : (sub === "fhir" && parts[2] === "Subscription") ? capFor.webhooks
        : (sub === "discharge-summary" && method === "GET") ? CAPS.EMR_VIEW
        : (sub === "discharge-milestone" && Object.prototype.hasOwnProperty.call(DISCHARGE_STEP_CAPS, String(body.step || ""))) ? DISCHARGE_STEP_CAPS[String(body.step)]
        /* Inspecting or cancelling a housekeeping task is the inspector's authority, never the cleaner's. */
        : (sub === "housekeeping-step" && (body.step === "inspect" || body.step === "cancel")) ? CAPS.HOUSEKEEPING_INSPECT
        : capFor[sub];
      if (!need) return json({ ok: false, error: "not_found" }, 404, request);
      let wAz = await ORG.authorizeOrg(env, actor, wOrgId, need);
      // Set true only when the noteWriterRoles alternative authority below actually fires. Carried
      // to writeTemplatedNote's ctx so the record engine's own grant can be told the same thing the
      // route just decided - see that check's own comment for why the route's say-so alone is not
      // enough for the write to actually succeed.
      let noteWriterOverride = false;
      /* The open critical results are readable by a VERIFIER as well as by the ward. A pharmacist
       * checking a dose against the patient's potassium needs to see that potassium, and gating this
       * list on emr.view alone was the reason they could not - the gap this build closes. It is an
       * alternative authority, never a widening: order.verify grants the narrow record scope in
       * actor.js and nothing more, so this cannot open any other route. */
      /* WHO MAY DOCUMENT IS THE HOSPITAL'S DECISION, within a boundary it cannot move.
       *
       * Writing a note needs emr.treat, which is the PRESCRIBING capability, so out of the box only
       * prescribers document. On a great many real wards the nursing note is a core part of the
       * record, and the alternative - handing nurses emr.treat - would hand them prescribing too.
       * So the hospital names the roles it trusts to document (Admin Center -> noteWriterRoles) and
       * those roles may write a note and nothing else. The role still has to be a real member of
       * this hospital with emr.view; this is an alternative authority for ONE act, not a way to
       * grant a capability, and it cannot reach any other route.
       *
       * A hospital that sets nothing keeps today's behaviour exactly. */
      if (!wAz.ok && sub === "note" && method === "POST") {
        // The hospital's own config, read HERE rather than reusing wsqCfg: that is built further
        // down, after authorization, so reading it at this point would silently be undefined and
        // the setting would appear to do nothing.
        const noteOrg = await ORG.getOrg(env, wOrgId);
        const noteCfg = (noteOrg && noteOrg.wardsynq) || null;
        const allowed = (noteCfg && Array.isArray(noteCfg.noteWriterRoles) ? noteCfg.noteWriterRoles : []).map((r) => String(r || "").trim()).filter(Boolean);
        if (allowed.length) {
          const seeChart = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.EMR_VIEW);
          /* Passing THIS gate is not enough to actually write the note. authorizeOrg only opens
           * the route; the record engine (wardsynq-actors.js's GovernedStore) independently checks
           * the writer's own grant before it will commit anything, and a role admitted here purely
           * by noteWriterRoles (a nurse, say) has a grant built from emr.vitals alone, which has
           * never included ClinicalNote - so the write below was refused anyway (SCOPE_DENIED),
           * silently making this whole setting a no-op. noteWriterOverride carries the fact that
           * THIS route already verified the config exception down to writeTemplatedNote, which is
           * the only place allowed to act on it - see the comment on its own use in
           * note-templates.js's open(). */
          if (seeChart.ok && allowed.indexOf(String(seeChart.role || "")) >= 0) { wAz = seeChart; noteWriterOverride = true; }
        }
      }
      /* THE BENCH MAY SEE ITS OWN WORK. collections and pending-tests are gated emr.view, which is
       * right for a ward asking "where is my patient's sample?" - and wrong as the ONLY authority,
       * because the other caller is the laboratory itself, asking "what is on my bench?". The lab
       * role deliberately has no emr.view (dispensing and resulting need the order, not the
       * consultation notes), so the department's own worklist was the one thing it could not open.
       * lab.result is the alternative authority, exactly as order.verify is for criticals and
       * lab.result already is for specimen-outcome directly below. It grants the narrow record
       * scope in actor.js and nothing more, so this opens no other route. */
      if (!wAz.ok && (sub === "collections" || sub === "pending-tests")) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.LAB_RESULT);
      if (!wAz.ok && sub === "criticals") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.ORDER_VERIFY);
      /* A specimen's outcome is recorded by whichever side of the journey it happened on: the ward
       * says the attempt failed, the LABORATORY says it arrived. Same alternative-authority shape,
       * and the same reason it is not a widening - lab.result grants only the narrow record scope in
       * actor.js, so this opens no other route and the store still checks the write itself. */
      if (!wAz.ok && sub === "specimen-outcome") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.LAB_RESULT);
      /* LT-25: the laboratory board's Collect. A phlebotomist on the laboratory's staff takes the sample the result
       * now needs first; same narrow alternative authority as specimen-outcome, and the store still checks the write. */
      if (!wAz.ok && sub === "collect") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.LAB_RESULT);
      /* The tube label printed at the laboratory board's Collect names the patient; the lab grant already reads Patient
       * (actor.js) and nothing else this read touches beyond the allergies it also holds. */
      if (!wAz.ok && sub === "label-data") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.LAB_RESULT);
      /* The laboratory's reagents and consumables are counted on the pharmacy's stock ledger at ONE location,
       * "Laboratory". lab.result reaches the levels and movements for that location and no other, and the
       * handler below pins the location, so it cannot read or move pharmacy stock through this door. */
      let labStockOnly = false;
      if (!wAz.ok && (sub === "stock" || sub === "stock-move") && (method === "GET" ? url.searchParams.get("location") : body.location) === LAB_STOCK_LOCATION) {
        wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.LAB_RESULT);
        labStockOnly = wAz.ok;
      }
      // Rejection counts name no patient: whoever reads the hospital's operational analytics may read them too.
      if (!wAz.ok && sub === "specimen-rejections") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.ANALYTICS_VIEW);
      /* The cumulative antibiogram is the microbiology laboratory's report as much as infection control's; lab.result reads
       * the reports it is built from and nothing else this route touches (days of therapy then says it could not be read). */
      if (!wAz.ok && sub === "antibiogram") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.LAB_RESULT);
      /* Owner 2026-09-16: the prescriber and verifier on the pharmacy queue, the collector on the laboratory board and
       * whoever acted on a blood unit are named to the staff who work from those records without emr.view. Names,
       * employee ids and roles of this hospital's staff only; it opens no chart and no other route. */
      for (const alt of [CAPS.ORDER_READ, CAPS.LAB_RESULT, CAPS.TRANSFUSION_ISSUE]) if (!wAz.ok && sub === "staff-identities") wAz = await ORG.authorizeOrg(env, actor, wOrgId, alt);
      /* TASK 4.13: HIM_ROI is the new, narrow alternative to staff.admin for the ROI routes - the
       * `him` role holds HIM_ROI and not staff.admin, and this does not widen staff.admin's own
       * reach anywhere else. Same alternative-authority shape as criticals/specimen-outcome above. */
      if (!wAz.ok && ROI_SUBS.has(sub)) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.HIM_ROI);
      /* TASK 4.13: TRANSFUSION_ISSUE is the new, narrow alternative to emr.treat for the transfusion
       * routes - the `blood_bank` role holds TRANSFUSION_ISSUE and none of the EMR capabilities, and
       * this does not narrow what emr.treat could already do. Same shape as the two checks above. */
      if (!wAz.ok && TRANSFUSION_SUBS.has(sub)) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.TRANSFUSION_ISSUE);
      // Owner 2026-10-04: the nurse's bedside steps (transfusion.administer); request, crossmatch and issue are not among them.
      if (!wAz.ok && TRANSFUSION_BEDSIDE_SUBS.has(sub)) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.TRANSFUSION_ADMINISTER);
      /* Statutory registers: the custodian may also do what the creating doctor does. Medical records corrects a
       * medico-legal case and opens one patient's; the nodal officer records a notification. Nothing else widens. */
      if (!wAz.ok && ((sub === "register-mlc" && method === "POST") || sub === "mlc-patient")) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.REGISTER_RECORDS);
      if (!wAz.ok && sub === "register-notification" && method === "POST") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.REGISTER_IHIP);
      if (!wAz.ok && (sub === "retention" || sub === "retention-classes" || sub === "legal-hold")) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.REGISTER_RECORDS);
      /* Legal review 2026-09-17 read-only doors. The PCPNDT nodal officer reads Form F and records the monthly report's
       * submission (B.4.5, B.4.9): GET, or POST of a return only. An NDPS inspector or auditor reads every NDPS view and
       * writes nothing; the nurse reads one patient's controlled-drug rows (F.4.10). Nothing else widens. */
      if (!wAz.ok && sub === "register-formf" && (method === "GET" || String(body.kind || "") === "statreturn")) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.REGISTER_PCPNDT_READ);
      if (!wAz.ok && sub === "register-ndps" && method === "GET") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.REGISTER_NDPS_READ);
      if (!wAz.ok && sub === "register-ndps" && method === "GET" && url.searchParams.get("view") === "patient") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.MED_ADMINISTER);
      /* Asking for a purchase order's approval is the pharmacy's own next step after raising it. The
       * request cap (emr.vitals) is a ward one pharmacy does not hold, so "Ask for approval" on the
       * Purchasing screen was always refused. Only for supply subjects; deciding still needs emr.treat. */
      if (!wAz.ok && sub === "approval-request" && (body.subjectType === "PurchaseOrder" || body.subjectType === "StockRequisition")) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.ORDER_DISPENSE);
      /* General stores: the store keeper orders and books in through the same purchasing routes the pharmacy uses,
       * and the in-charge and the store open the stores overview without raising indents themselves. */
      if (!wAz.ok && (sub === "purchase-orders" || sub === "goods-receive" || sub === "supply-chain" || sub === "supplier-return" || sub === "supplier-debit-notes" || sub === "rate-contract" || sub === "reorder-suggestions" || (sub === "approval-request" && body.subjectType === "PurchaseOrder"))) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.STORES_MANAGE);
      if (!wAz.ok && sub === "stores") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.STORES_MANAGE);
      if (!wAz.ok && (sub === "stores" || sub === "store-consumption")) wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.INDENT_APPROVE);
      if (!wAz.ok && sub === "assets") wAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.ASSET_MANAGE);
      /* Support services: the narrow alternative authorities. A dietitian orders and reads diets without emr.treat;
       * a CSSD technician reads a case's sets; a housekeeping supervisor (inspect) opens the board, raises a task
       * and reports turnaround. Each grants only its own record scope in actor.js, so none opens another route. */
      const SUPPORT_ALT = { "diet-order": [CAPS.DIET_ORDER], "diet-order-stop": [CAPS.DIET_ORDER], "diet-order-history": [CAPS.DIET_ORDER, CAPS.DIET_KITCHEN],
        "cssd-case-sets": [CAPS.CSSD_PROCESS], "housekeeping-board": [CAPS.HOUSEKEEPING_INSPECT], "housekeeping-task": [CAPS.HOUSEKEEPING_INSPECT],
        "housekeeping-report": [CAPS.HOUSEKEEPING_INSPECT], "housekeeping-step": body.step === "inspect" || body.step === "cancel" ? [] : [CAPS.HOUSEKEEPING_INSPECT] };
      for (const alt of (Object.prototype.hasOwnProperty.call(SUPPORT_ALT, sub) ? SUPPORT_ALT[sub] : [])) if (!wAz.ok && wAz.reason === "forbidden") wAz = await ORG.authorizeOrg(env, actor, wOrgId, alt);
      /* P2.17 anchor acknowledgement. The capability gate cannot see hospital ownership, so a
       * StewardMD platform owner who holds no membership in this hospital would be refused here
       * before the route that is allowed to stand in for the owner ever runs. Let only that one
       * route through to its own ownership check; every other route keeps the gate as it was. */
      if (!wAz.ok && sub === "audit-anchor-acknowledge" && method === "POST" && actor.isOwner) wAz = { ok: true, role: "admin", platformOwner: true };
      /* Bug reports: any member of this hospital may report and read their own (membership, no capability), and the
       * StewardMD platform owner may manage them in a hospital they are not staff of. Nothing else is widened. */
      const BUG_SUBS = new Set(["bug-report", "bug-reports", "bug-report-status", "bug-report-remove"]);
      if (!wAz.ok && (sub === "bug-report" || sub === "bug-reports") && wAz.reason === "forbidden") wAz = await ORG.authorizeOrg(env, actor, wOrgId, null);
      if (!wAz.ok && BUG_SUBS.has(sub) && actor.isOwner && wAz.reason !== "org_not_found") wAz = { ok: true, role: "admin", platformOwner: true };
      if (!wAz.ok) return json(azRefusal(wAz), wAz.reason === "org_not_found" ? 404 : 403, request);

      /* TASK 9.15/9.1: A THROTTLE ON THE CLINICAL DOOR, which had none.
       *
       * rate-limit.js was a good limiter wired to exactly two SMART endpoints. Every route under
       * /api/queue/ward/* was unthrottled - including GET /ward/backup, which reads the WHOLE
       * hospital's record, and GET /ward/downtime, which reads a whole ward. An authenticated
       * account could pull the entire record store in a loop, and nothing counted.
       *
       * THE LIMITS ARE ASYMMETRIC ON PURPOSE, AND THE ASYMMETRY IS THE SAFETY ARGUMENT. A limiter
       * that stops a nurse charting during an arrest is itself a patient-safety hazard, so the
       * clinical tiers sit far above any human rate and exist only to bound automation. The BULK
       * tier is tight, because whole-hospital reads are rare, deliberate, and the actual thing worth
       * rationing. Emergency declarations get their own tier: bounded against scripted abuse, and
       * generous enough that a real emergency is never the request that gets refused.
       *
       * Keyed by ACTOR AND ORG, never by IP - the caller is already authenticated here, and an IP
       * key would throttle a whole hospital behind one NAT. */
      const rlTier = RL_BULK.has(sub) ? "bulk"
        : RL_EMERGENCY.has(sub) ? "emergency"
        : method === "GET" ? "read" : "write";
      const rl = await rateHit(
        { binding: env && env.WSQ_RL, kv: env && env.MAIK_KV },
        { key: `wsq:${wOrgId}:${actor.id}:${rlTier}`, limit: RL_LIMITS[rlTier], windowMs: 60000 });
      if (!rl.allowed) {
        /* A refusal names the tier and the wait, because "429" on a ward screen with no further
         * information is indistinguishable from the system being broken. */
        return json({ ok: false, error: "rate_limited", tier: rlTier,
          retryAfterSeconds: rl.retryAfterSeconds,
          message: `Too many ${rlTier} requests from this account in one minute. This limit exists to bound automated abuse, not clinical work; if a clinical action was refused, that is a defect worth reporting.`,
          store: rl.store },
          429, request, { "Retry-After": String(rl.retryAfterSeconds) });
      }

      const wOrg = await ORG.getOrg(env, wOrgId);
      /* The hospital's own WardSynQ configuration: critical limits, round times, beds, order sets.
       * It is a NESTED object on the org because that projection is a whitelist - every one of
       * these was being read as a top-level field and arriving undefined, so a hospital that had
       * carefully set its own potassium limits was silently running on WardSynQ's defaults. See
       * wardsynqConfig() in _opd_org.js. */
      const wsqCfg = (wOrg && wOrg.wardsynq) || null;
      const mig = await wsqForcedMigration(env, wOrg);
      if (!mig) return json({ ok: false, error: "not_a_wardsynq_hospital", message: "The inpatient ward is only available for a WardSynQ-native hospital." }, 409, request);
      if (mig.error) return json({ ok: false, error: mig.error }, 409, request);
      // clock: the hospital's wall clock for calendar facts (an expected discharge date that has passed).
      // orgRegion: the hospital's country, which decides the law a rule is checked against (donor-criteria.js jurisdictionOf).
      // stateUt: the hospital's State/UT (regionProfile, _region_in.js), which selects State-specific legal requirements (legal-requirements.js).
      const deps = { migration: mig, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId), orgId: wOrgId, wsqCfg, orgRegion: (wOrg && wOrg.region) || null,
        stateUt: (wOrg && wOrg.regionProfile && wOrg.regionProfile.stateUt) || null,
        clock: { offsetMinutes: Number.isFinite(wsqCfg && wsqCfg.utcOffsetMinutes) ? wsqCfg.utcOffsetMinutes : 330, timeZone: (wsqCfg && wsqCfg.timeZone) || "" } };
      /* NDPS Rules r.52-O (register-settings.js rmiStatus): an expired Form 3G recognition with no renewal applied for
       * refuses controlled-drug receipts and dispensing (stock.js, pharmacy-dispense.js). */
      deps.rmi = rmiStatus(registerSettings(wsqCfg), hospitalToday(Date.now(), deps.clock));
      /* CONTROLLED DRUGS (controlled-drugs.js). Whether a drug is controlled is the hospital's drug master; who may witness
       * one is an ACTIVE member of THIS hospital who dispenses, gives medicines or keeps the NDPS register. The lookup
       * lives here because the membership store does; the domain files only ask. */
      const controlled = controlledSet(wsqCfg);
      const isControlled = (drug, code) => isControlledDrug(null, drug, code, controlled);
      /* Legal review F.5: which law a drug's records follow (registers.ndps.drugRegimes). Recognition (r.52-O) and the
       * Form 3J cap (r.52U) are Chapter VB's, so they bind essential narcotic drugs only; the default for the list. */
      const registerCfg = registerSettings(wsqCfg);
      deps.rmiApplies = (drug, code) => regimeOf(registerCfg, controlled, drug, code) === "end-chapter-vb";
      const witnessCheck = async (witnessId) => {
        const who = { kind: "witness", id: String(witnessId), email: String(witnessId).indexOf("@") > 0 ? String(witnessId).toLowerCase() : null };
        for (const cap of [CAPS.ORDER_DISPENSE, CAPS.MED_ADMINISTER, CAPS.REGISTER_NDPS]) {
          const az = await ORG.authorizeOrg(env, who, wOrgId, cap);
          if (az && az.ok) return true;
        }
        return false;
      };
      /* The MLC flag a discharge summary and a death record carry: the numbers of this patient's open medico-legal
       * cases, or null. Throws when the register cannot be read, so the caller refuses instead of dropping the flag. */
      const medicoLegalFor = async (patientId) => {
        const r = await listRegisterEntries({ ...deps, actor: { id: actor.id }, kind: "mlc", patientId });
        if (!r.ok) throw new Error("mlc register unreadable");
        const open = r.entries.filter((e) => e.fields && e.fields.status !== "withdrawn");
        return open.length ? { mlc: true, numbers: open.map((e) => e.serial) } : null;
      };
      if (REGISTER_SUBS.has(sub)) {
        const query = {};
        for (const k of ["kind", "period", "from", "to", "id", "format", "patientId", "pending", "prefill", "week", "state", "view", "year", "authorityOfficer", "authorityLaw", "authorityReference", "requisitionFrom", "requisitionRef", "requisitionDate"]) { const v = url.searchParams.get(k); if (v != null && v !== "") query[k] = v; }
        /* mlcKeeper: a keeper of the medico-legal register opens every case (legal review D.4.8); staffNames: the prescriber
         * named on the Schedule H1 register (r.65(3)(1)(h)). */
        const staffNames = async (ids) => {
          const found = await membersForIds(await ORG.listMembers(env, wOrgId), ids, staffDirectory(env, wOrgId));
          return new Map(ids.map((id) => { const s = staffIdentity(found.get(id)); return [id, (s && s.name) || null]; }));
        };
        const r = await registerRoute(request, env, { ...deps, orgName: (wOrg && wOrg.name) || "", actor: { id: actor.id, email: actor.email || null, role: wAz.role || null }, sub, method, body, query, witnessCheck, isControlled,
          mlcKeeper: can(wAz.role, CAPS.REGISTER_RECORDS), staffNames });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* BACKGROUND WORK ON ORDINARY TRAFFIC: escalate unacknowledged critical results and drain the
       * outbox, at most once per two minutes per hospital, after the response is on its way. No
       * scheduler is required for a hospital that is in use; ops-tick.js is callable by one as well. */
      if (context.waitUntil && env.WSQ_TICK_OFF !== "1") {
        context.waitUntil((async () => {
          try { await wsqTick(env, wOrg, mig); }
          catch (e) { console.error("wsq tick failed", mig.tenantId, String((e && e.message) || e).slice(0, 200)); }
        })());
      }

      /* S6 A3: a stay's records are registered and linked to the patient's ABHA when they become final (abdm-hip.js).
       * After the response, never in front of it: a failed link is audited and retried from the chart, and never
       * blocks an admission, a discharge or a signature. Admission itself has nothing final and records only that. */
      const abdmStayHook = (encounterId, trigger) => {
        if (context.waitUntil && encounterId) context.waitUntil(linkStayCareContexts(env, { tenantId: mig.tenantId, encounterId: String(encounterId), recordDeps: deps.recordDeps, trigger }).catch(() => null));
      };
      if (sub === "admit" && method === "POST") {
        const r = await admitPatient(request, env, { ...deps, admission: body.admission || body, emergencyOverride: body.emergencyOverride === true, idempotencyKey: body.idempotencyKey || null });
        if (r.ok && r.written) abdmStayHook(r.encounterId, "admission");
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ONE CONSULTATION, ONE CALL. The writers are handed in rather than imported by
       * consultation.js, so every piece goes through the exact function its own route has always
       * called - same validation, same governance, same audit, same org config (the formulary and
       * the advisories below are ORG content and must not become caller-supplied just because the
       * call arrived bundled). consultation.js decides order, does the up-front permission check
       * across all pieces, and reports honestly when a save lands in part. */
      if (sub === "safety-inbox" && method === "GET") {
        /* The roster comes from the ward list this router already serves - the inbox does not get a
         * second idea of who is on the ward, and a patient who is not on it is not scanned. */
        const roster = await listWard(request, env, { ...deps });
        if (!roster || !roster.ok) return json(roster || { ok: false, error: "ward_unavailable" }, (roster && roster.status) || 502, request);
        const r = await safetyInbox(request, env, {
          ...deps,
          patients: (roster.patients || roster.list || []).map((p) => ({ patientId: p.patientId, name: p.name, mrn: p.mrn, ward: p.ward, bed: p.bed })),
          rules: (wsqCfg && wsqCfg.chartCompletion) || null,
          criticalPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null,
          riskTools: (wsqCfg && wsqCfg.riskTools) || [],
          role: url.searchParams.get("role") || "",
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "record-detail" && method === "GET") {
        const r = await recordDetail(request, env, { ...deps, resourceType: url.searchParams.get("type") || "", recordId: url.searchParams.get("id") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "deceased" && method === "POST") {
        const r = await recordDeath(request, env, { ...deps, patientId: body.patientId, deceased: body.deceased || body, confirm: body.confirm === true, correct: body.correct === true, idempotencyKey: body.idempotencyKey || null, medicoLegalFor });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "deceased-correct" && method === "POST") {
        const r = await correctDeath(request, env, { ...deps, patientId: body.patientId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "related-person" && method === "POST") {
        const r = await addRelatedPerson(request, env, { ...deps, patientId: body.patientId, person: body.person || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "related-person-remove" && method === "POST") {
        const r = await removeRelatedPerson(request, env, { ...deps, relatedPersonId: body.relatedPersonId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "related-people" && method === "GET") {
        const r = await listRelatedPeople(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "immunization" && method === "POST") {
        const r = await recordImmunization(request, env, { ...deps, patientId: body.patientId, immunization: body.immunization || {}, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "immunization-error" && method === "POST") {
        const r = await markImmunizationError(request, env, { ...deps, immunizationId: body.immunizationId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "immunizations" && method === "GET") {
        const r = await listImmunizations(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ---- the dialysis unit (R3-4, dialysis.js) ---- */
      if (sub === "dialysis-unit" && method === "GET") { const r = await dialysisUnit(request, env, { ...deps, date: url.searchParams.get("date") || "" }); return json(r, r.ok ? 200 : (r.status || 502), request); }
      if (sub === "dialysis-patient" && method === "GET") { const r = await dialysisPatient(request, env, { ...deps, mrn: url.searchParams.get("mrn") || "", patientId: url.searchParams.get("patientId") || "" }); return json(r, r.ok ? 200 : (r.status || 502), request); }
      if (sub === "dialysis-serology" && method === "POST") { const r = await recordSerology(request, env, { ...deps, mrn: body.mrn, patientId: body.patientId, group: body.group, testedOn: body.testedOn, note: body.note, idempotencyKey: body.idempotencyKey || null }); return json(r, r.ok ? 200 : (r.status || 502), request); }
      if (sub === "dialysis-book" && method === "POST") { const r = await bookStation(request, env, { ...deps, mrn: body.mrn, patientId: body.patientId, encounterId: body.encounterId, stationId: body.stationId, startAt: body.startAt, minutes: body.minutes, idempotencyKey: body.idempotencyKey || null }); return json(r, r.ok ? 200 : (r.status || 502), request); }
      if (sub === "dialysis-session" && method === "POST") {
        const f = {};
        for (const k of ["sessionId", "expectedVersion", "mrn", "patientId", "encounterId", "stationId", "accessType", "startAt", "endAt", "preWeightKg", "postWeightKg", "preBp", "postBp", "targetUfMl", "achievedUfMl", "weightReason", "dialyzerId", "complications", "nurse", "doctor", "preUrea", "postUrea"]) if (body[k] !== undefined) f[k] = body[k];
        const r = await saveDialysisSession(request, env, { ...deps, ...f, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "dialyzer-event" && method === "POST") { const r = await dialyzerEvent(request, env, { ...deps, mrn: body.mrn, patientId: body.patientId, dialyzerId: body.dialyzerId, kind: body.kind, reason: body.reason, idempotencyKey: body.idempotencyKey || null }); return json(r, r.ok ? 200 : (r.status || 502), request); }
      /* ---- general stores, biomedical assets, blood bank (2026-09-16) ---- */
      {
        const R = (r) => json(r, r.ok ? 200 : (r.status || 502), request);
        const departments = async () => { try { return await ORG.listDepartments(env, wOrgId); } catch { return null; } };
        const inDept = (cap) => (departmentId) => ORG.authorizeOrg(env, actor, wOrgId, cap, { departmentId });
        const needDepts = departments;
        const deptsFailed = () => json({ ok: false, error: "departments_unreadable", detail: "The hospital's departments could not be read. Nothing was recorded." }, 502, request);
        const key = body.idempotencyKey || null;
        if (sub === "stores" && method === "GET") return R(await storesOverview(request, env, { ...deps, nearExpiryDays: (wsqCfg && wsqCfg.nearExpiryDays) || null }));
        if (sub === "store-item" && method === "POST") return R(await saveStoreItem(request, env, { ...deps, code: body.code, name: body.name, unit: body.unit, category: body.category, reorderLevel: body.reorderLevel, packs: body.packs, active: body.active, idempotencyKey: key }));
        if (sub === "store-location" && method === "POST") { const d = await needDepts(); if (!d) return deptsFailed(); return R(await saveStoreLocation(request, env, { ...deps, departments: d, code: body.code, name: body.name, kind: body.kind, departmentId: body.departmentId, active: body.active, idempotencyKey: key })); }
        if (sub === "store-move" && method === "POST") return R(await storeMovement(request, env, { ...deps, kind: body.kind, code: body.code, quantity: body.quantity, unit: body.unit, location: body.location, batch: body.batch, expiry: body.expiry, reason: body.reason, purchase: body.purchase, idempotencyKey: key }));
        if (sub === "indent" && method === "POST") { const d = await needDepts(); if (!d) return deptsFailed(); return R(await raiseIndent(request, env, { ...deps, departments: d, authorizeDepartment: inDept(CAPS.DEPT_REQUEST), departmentId: body.departmentId, fromLocation: body.fromLocation, toLocation: body.toLocation, lines: body.lines, note: body.note, idempotencyKey: key })); }
        if (sub === "indent-decide" && method === "POST") return R(await decideIndent(request, env, { ...deps, authorizeDepartment: inDept(CAPS.INDENT_APPROVE), indentId: body.indentId, decision: body.decision, lines: body.lines, reason: body.reason, idempotencyKey: key }));
        if (sub === "indent-issue" && method === "POST") return R(await issueIndent(request, env, { ...deps, indentId: body.indentId, lines: body.lines, idempotencyKey: key }));
        if (sub === "indent-acknowledge" && method === "POST") return R(await acknowledgeIndent(request, env, { ...deps, authorizeDepartment: inDept(CAPS.DEPT_REQUEST), indentId: body.indentId, lines: body.lines, note: body.note, idempotencyKey: key }));
        if (sub === "indent-close" && method === "POST") return R(await closeIndent(request, env, { ...deps, indentId: body.indentId, reason: body.reason, idempotencyKey: key }));
        if (sub === "store-consumption" && method === "GET") { const d = await needDepts(); if (!d) return deptsFailed(); return R(await storeConsumption(request, env, { ...deps, departments: d, from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "" })); }
        if (sub === "store-purchase-order" && method === "POST") return R(await purchaseFromIndent(request, env, { ...deps, indentId: body.indentId, vendor: body.vendor, note: body.note, idempotencyKey: key }));
        if (sub === "assets" && method === "GET") return R(await assetsOverview(request, env, { ...deps }));
        if (sub === "asset" && method === "POST") { const d = await needDepts(); if (!d) return deptsFailed(); return R(await saveAsset(request, env, { ...deps, departments: d, tag: body.tag, name: body.name, category: body.category, make: body.make, model: body.model, serial: body.serial, departmentId: body.departmentId, location: body.location, purchaseDate: body.purchaseDate, costPaise: body.costPaise, vendor: body.vendor, warrantyUntil: body.warrantyUntil, contracts: body.contracts, critical: body.critical === true, expectedVersion: body.expectedVersion, idempotencyKey: key })); }
        if (sub === "asset-event" && method === "POST") { const d = await needDepts(); if (!d) return deptsFailed(); return R(await recordAssetEvent(request, env, { ...deps, departments: d, assetId: body.assetId, kind: body.kind, status: body.status, departmentId: body.departmentId, location: body.location, reason: body.reason, idempotencyKey: key })); }
        if (sub === "maintenance-schedule" && method === "POST") return R(await saveSchedule(request, env, { ...deps, assetId: body.assetId, scheduleId: body.scheduleId, kind: body.kind, intervalDays: body.intervalDays, checklist: body.checklist, startFrom: body.startFrom, active: body.active, idempotencyKey: key }));
        if (sub === "equipment-complaint" && method === "POST") return R(await openJobCard(request, env, { ...deps, complaint: true, assetId: body.assetId, description: body.description, idempotencyKey: key }));
        if (sub === "job-card" && method === "POST") return R(await openJobCard(request, env, { ...deps, assetId: body.assetId, kind: body.kind, scheduleId: body.scheduleId, description: body.description, idempotencyKey: key }));
        if (sub === "job-card-update" && method === "POST") return R(await updateJobCard(request, env, { ...deps, jobCardId: body.jobCardId, action: body.action, engineer: body.engineer, code: body.code, quantity: body.quantity, location: body.location, resolution: body.resolution, checklist: body.checklist, calibrationResult: body.calibrationResult, downtimeMinutes: body.downtimeMinutes, statusAfter: body.statusAfter, idempotencyKey: key }));
        if (sub === "blood-bank" && method === "GET") return R(await bloodBankOverview(request, env, { ...deps }));
        if (sub === "blood-donor" && method === "POST") return R(await registerDonor(request, env, { ...deps, name: body.name, sex: body.sex, dateOfBirth: body.dateOfBirth, phone: body.phone, address: body.address, idempotencyKey: key }));
        if (sub === "donor-screening" && method === "POST") return R(await screenDonor(request, env, { ...deps, donorId: body.donorId, answers: body.answers, weightKg: body.weightKg, hbGdl: body.hbGdl, bp: body.bp, pulse: body.pulse, pulseRegular: body.pulseRegular, temperature: body.temperature, hbMethod: body.hbMethod, donationType: body.donationType, plateletCount: body.plateletCount, totalProteinGL: body.totalProteinGL, physicianName: body.physicianName, physicianReason: body.physicianReason, deferralConditions: body.deferralConditions, outcome: body.outcome, deferralReason: body.deferralReason, deferralDays: body.deferralDays, permanent: body.permanent === true, idempotencyKey: key }));
        if (sub === "blood-donation" && method === "POST") return R(await recordDonation(request, env, { ...deps, screeningId: body.screeningId, bagNumber: body.bagNumber, volumeMl: body.volumeMl, bagType: body.bagType, donorKind: body.donorKind, anticoagulant: body.anticoagulant, reinfusionComplete: body.reinfusionComplete, adverseReaction: body.adverseReaction, idempotencyKey: key }));
        if (sub === "blood-test-result" && method === "POST") return R(await recordBloodTests(request, env, { ...deps, donationId: body.donationId, tti: body.tti, methods: body.methods, nat: body.nat, antibodyScreen: body.antibodyScreen, antibodyIdentified: body.antibodyIdentified, abo: body.abo, rhD: body.rhD, idempotencyKey: key }));
        if (sub === "blood-components" && method === "POST") return R(await separateComponents(request, env, { ...deps, donationId: body.donationId, components: body.components }));
        if (sub === "blood-unit-event" && method === "POST") return R(await bloodUnitEvent(request, env, { ...deps, unitId: body.unitId, kind: body.kind, reason: body.reason, idempotencyKey: key }));
        if (sub === "blood-pool" && method === "POST") return R(await poolUnits(request, env, { ...deps, unitIds: body.unitIds, component: body.component, openSystem: body.openSystem, idempotencyKey: key }));
        if (sub === "blood-sample" && method === "POST") return R(await registerSample(request, env, { ...deps, kind: body.kind, donationId: body.donationId, episodeId: body.episodeId, location: body.location, idempotencyKey: key }));
        if (sub === "blood-sample-discard" && method === "POST") return R(await discardSample(request, env, { ...deps, sampleId: body.sampleId, idempotencyKey: key }));
        if (sub === "donor-notification" && method === "POST") return R(await recordDonorNotification(request, env, { ...deps, donationId: body.donationId, step: body.step, method: body.method, referredTo: body.referredTo, note: body.note, idempotencyKey: key }));
      }
      /* ---- hospital support services (diet.js, cssd.js, housekeeping.js, ambulance.js, mortuary.js) ---- */
      const support = (wsqCfg && wsqCfg.supportServices) || {};
      const supportOut = (r) => json(r, r.ok ? 200 : (r.status || 502), request);
      if (sub === "diet-order" && method === "POST") return supportOut(await saveDietOrder(request, env, { ...deps, encounterId: body.encounterId, patientId: body.patientId, order: body.order, reason: body.reason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "diet-order-stop" && method === "POST") return supportOut(await stopDietOrder(request, env, { ...deps, encounterId: body.encounterId, reason: body.reason, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "diet-order-history" && method === "GET") return supportOut(await dietOrderHistory(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "" }));
      const mealClock = { mealTimes: support.mealTimes || null, utcOffsetMinutes: wsqCfg && wsqCfg.utcOffsetMinutes };
      if (sub === "meal-board" && method === "GET") return supportOut(await mealBoard(request, env, { ...deps, ...mealClock, date: url.searchParams.get("date") || "", meal: url.searchParams.get("meal") || "", ward: url.searchParams.get("ward") || "" }));
      if (sub === "meal-mark" && method === "POST") return supportOut(await markMeal(request, env, { ...deps, ...mealClock, date: body.date, meal: body.meal, encounterId: body.encounterId, mark: body.mark, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "cssd-set" && method === "POST") return supportOut(await saveInstrumentSet(request, env, { ...deps, set: body.set || {}, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "cssd-load" && method === "POST") return supportOut(await startLoad(request, env, { ...deps, load: body.load || {}, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "cssd-load-result" && method === "POST") return supportOut(await recordLoadResult(request, env, { ...deps, loadId: body.loadId, chemicalIndicator: body.chemicalIndicator, biologicalIndicator: body.biologicalIndicator, releaseWithoutBi: body.releaseWithoutBi === true, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "cssd-step" && method === "POST") return supportOut(await cssdStep(request, env, { ...deps, step: body.step, setId: body.setId, cycleId: body.cycleId, from: body.from, caseId: body.caseId, loadId: body.loadId, expiresAt: body.expiresAt, location: body.location, to: body.to, missing: body.missing, itemsChecked: body.itemsChecked === true, method: body.method, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "cssd-board" && method === "GET") return supportOut(await cssdBoard(request, env, { ...deps }));
      if (sub === "cssd-case-sets" && method === "GET") return supportOut(await caseSets(request, env, { ...deps, caseId: url.searchParams.get("caseId") || "" }));
      if (sub.indexOf("housekeeping-") === 0) {
        const canInspect = (await ORG.authorizeOrg(env, actor, wOrgId, CAPS.HOUSEKEEPING_INSPECT)).ok === true;
        if (sub === "housekeeping-board" && method === "GET") {
          const r = await housekeepingBoard(request, env, { ...deps, inspectionRequired: support.housekeepingInspection === true });
          return supportOut({ ...r, canInspect });
        }
        if (sub === "housekeeping-task" && method === "POST") return supportOut(await raiseHousekeepingTask(request, env, { ...deps, kind: body.kind, location: body.location, wardId: body.wardId, isolationType: body.isolationType, note: body.note, idempotencyKey: body.idempotencyKey || null }));
        if (sub === "housekeeping-step" && method === "POST") return supportOut(await housekeepingStep(request, env, { ...deps, taskId: body.taskId, step: body.step, assignee: body.assignee, kind: body.kind, isolationType: body.isolationType, result: body.result, note: body.note, reason: body.reason, canInspect, idempotencyKey: body.idempotencyKey || null }));
        if (sub === "housekeeping-report" && method === "GET") return supportOut(await housekeepingReport(request, env, { ...deps, days: url.searchParams.get("days") || "" }));
      }
      if (sub === "ambulance-vehicle" && method === "POST") return supportOut(await saveVehicle(request, env, { ...deps, vehicle: body.vehicle || {}, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "ambulance-trip" && method === "POST") return supportOut(await requestTrip(request, env, { ...deps, trip: body.trip || {}, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "ambulance-trip-step" && method === "POST") {
        /* The crew is read against the rota at dispatch; a rota that cannot be read is recorded as unknown, never as off duty. */
        let onDuty = null;
        if (body.step === "dispatch") {
          try { const d = await ROSTER.onDuty(env, wOrgId, "", wsqCfg && wsqCfg.utcOffsetMinutes != null ? wsqCfg.utcOffsetMinutes : 330); onDuty = d && d.ok && !d.partial ? (d.onDuty || []).map((x) => x.identity) : null; }
          catch { onDuty = null; }
        }
        return supportOut(await tripStep(request, env, { ...deps, tripId: body.tripId, step: body.step, vehicleId: body.vehicleId, crew: body.crew, onDuty, reason: body.reason, distanceKm: body.distanceKm, idempotencyKey: body.idempotencyKey || null }));
      }
      if (sub === "transport-board" && method === "GET") return supportOut(await transportBoard(request, env, { ...deps }));
      const chambers = Array.isArray(support.mortuaryChambers) ? support.mortuaryChambers : [];
      if (sub === "mortuary-receive" && method === "POST") return supportOut(await receiveBody(request, env, { ...deps, chambers, patientId: body.patientId, encounterId: body.encounterId, broughtBy: body.broughtBy, identifiedBy: body.identifiedBy, chamber: body.chamber, belongings: body.belongings, idempotencyKey: body.idempotencyKey || null }));
      if (sub === "mortuary-update" && method === "POST") return supportOut(await updateMortuaryCase(request, env, { ...deps, chambers, caseId: body.caseId, chamber: body.chamber, belongings: body.belongings, postMortem: body.postMortem, idempotencyKey: body.idempotencyKey || null }));
      /* Legal review D.4.3: the medico-legal REGISTER's open cases bind the release too (a custody death waits for the
       * Magistrate's inquest papers). Only category, status and the inquest papers leave the register here. */
      const openMlcCases = async (patientId) => {
        const r = await listRegisterEntries({ ...deps, actor: { id: actor.id }, kind: "mlc", patientId: patientId || undefined });
        if (!r.ok) return null;
        return r.entries.filter((e) => e.fields && e.fields.status !== "withdrawn").map((e) => ({ patientId: e.patientId, serial: e.serial, category: e.fields.category, inquestPapersReceived: e.fields.inquestPapersReceived || null, inquestPapersReference: e.fields.inquestPapersReference || null }));
      };
      if (sub === "mortuary-release" && method === "POST") {
        let caseRec;
        try { caseRec = await deps.recordDeps.repository.latest(mig.tenantId, "MortuaryCase", String(body.caseId || "")); }
        catch { return json({ ok: false, error: "record_read_failed", message: "The mortuary case could not be read, so the body was not released.", written: 0 }, 502, request); }
        const cases = caseRec ? await openMlcCases(caseRec.patientId) : [];
        if (cases === null) return json({ ok: false, error: "mlc_register_unreadable", message: "The medico-legal register could not be checked, so the body was not released.", written: 0 }, 502, request);
        return supportOut(await releaseBody(request, env, { ...deps, caseId: body.caseId, release: body.release || {}, registerMlc: cases, idempotencyKey: body.idempotencyKey || null }));
      }
      if (sub === "mortuary-board" && method === "GET") {
        const cases = await openMlcCases(null);
        const byPatient = cases ? cases.reduce((m, c) => m.set(c.patientId, [...(m.get(c.patientId) || []), c]), new Map()) : null;
        return supportOut(await mortuaryBoard(request, env, { ...deps, chambers, registerMlc: byPatient }));
      }
      if (sub === "purchase-order" && method === "POST") {
        const r = await raisePurchaseOrder(request, env, { ...deps, vendor: body.vendor, lines: body.lines, note: body.note, location: body.location, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "goods-receive" && method === "POST") {
        const r = await receiveGoods(request, env, { ...deps, purchaseOrderId: body.purchaseOrderId, item: body.item, quantity: body.quantity, unit: body.unit, line: body.line, batch: body.batch, expiry: body.expiry, location: body.location, purchase: body.purchase, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "purchase-orders" && method === "GET") {
        const r = await listPurchaseOrders(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "supply-chain" && method === "GET") {
        const r = await supplyChainOverview(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "supplier-return" && method === "POST") {
        /* Whether the stock is a controlled drug is decided from the receipt's own item (isControlled, the drug master),
         * never from anything the screen sends. */
        const r = await returnToSupplier(request, env, { ...deps, receiptId: body.receiptId, quantity: body.quantity, reason: body.reason, supplier: body.supplier, debitNoteNo: body.debitNoteNo, purchase: body.purchase,
          isControlled, witnessId: body.witnessId, witnessCheck, controllerApprovalRef: body.controllerApprovalRef, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "supplier-debit-notes" && method === "GET") {
        const r = await supplierDebitNotes(request, env, { ...deps, from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "rate-contract" && method === "POST") {
        const r = await saveRateContract(request, env, { ...deps, vendor: body.vendor, item: body.item, unit: body.unit, pricePaise: body.pricePaise, validFrom: body.validFrom, validTo: body.validTo, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "reorder-suggestions" && method === "GET") {
        /* A store keeper reads no dispenses, so the drafts are limited to the general stores item master for them. */
        const pharmacy = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.ORDER_DISPENSE);
        const r = await reorderSuggestions(request, env, { ...deps, policy: readReorderPolicy(wsqCfg), storesOnly: !(pharmacy && pharmacy.ok) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "approval-request" && method === "POST") {
        const r = await requestVerification(request, env, { ...deps, subjectType: body.subjectType, subjectId: body.subjectId, reason: body.reason, context: body.context, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "approval-decide" && method === "POST") {
        const r = await recordVerification(request, env, { ...deps, verificationId: body.verificationId, decision: body.decision, reason: body.reason, withdraws: body.withdraws, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "approvals" && method === "GET") {
        const r = await listVerifications(request, env, { ...deps, subjectId: url.searchParams.get("subjectId") || "" });
        /* A purchase order waiting for approval carries its rate contract check (purchasing.js contractWarnings), so the
         * approver sees a price above contract. A check that could not be made says so; it never reads as "no warning". */
        const poIds = r.ok ? r.verifications.filter((v) => v.subjectType === "PurchaseOrder" && v.state === "pending").map((v) => v.subjectId) : [];
        if (poIds.length) {
          const pc = await purchaseOrderPriceChecks(request, env, { ...deps, purchaseOrderIds: poIds });
          for (const v of r.verifications) {
            if (v.subjectType !== "PurchaseOrder" || v.state !== "pending") continue;
            if (!pc.ok) v.priceCheck = "failed";
            else if (pc.checks[v.subjectId]) Object.assign(v, { priceCheck: "done", priceWarnings: pc.checks[v.subjectId].warnings, unpricedAgainstContract: pc.checks[v.subjectId].unpriced });
          }
        }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "consultation" && method === "POST") {
        const cWriters = {
          vitals: (rq, ev, c) => recordWardVitals(rq, ev, { ...c, encounterId: c.encounterId, patientId: body.patientId, vitals: c.item,
            recordedAt: (c.item && c.item.recordedAt) || body.recordedAt,
            tempUnit: unitsFor(wOrg && wOrg.region).temp, weightUnit: unitsFor(wOrg && wOrg.region).weight,
            idempotencyKey: idemFor(body.idempotencyKey, "vitals", c.index) }),
          problems: (rq, ev, c) => recordProblem(rq, ev, { ...c, problem: c.item, idempotencyKey: idemFor(body.idempotencyKey, "problem", c.index) }),
          // CLIN-02: the same engine and hard stops as /ward/medication-order, and a reason for any finding.
          medications: async (rq, ev, c) => createWardMedicationOrder(rq, ev, { ...c, order: c.item, rulePack: await orderEntryRulePack(ev), overrideReason: c.item && c.item.overrideReason, uncheckedReason: c.item && c.item.uncheckedReason, requireSafetyReason: true,
            formulary: (wsqCfg && wsqCfg.formulary) || null,
            advisories: (wsqCfg && wsqCfg.advisories) || null,
            ageYears: body.ageYears, lactationWindowDays: (wsqCfg && wsqCfg.lactationWindowDays) || null,
            requireReasonOffFormulary: !!(wsqCfg && wsqCfg.requireReasonOffFormulary),
            idempotencyKey: idemFor(body.idempotencyKey, "med", c.index) }),
          investigations: (rq, ev, c) => orderInvestigation(rq, ev, { ...c,
            code: c.item && c.item.code, display: c.item && c.item.display, codeSystem: c.item && c.item.codeSystem,
            category: c.item && c.item.category, priority: c.item && c.item.priority, reason: c.item && c.item.reason,
            idempotencyKey: idemFor(body.idempotencyKey, "inv", c.index) }),
          note: (rq, ev, c) => writeTemplatedNote(rq, ev, { ...c, templates: (wsqCfg && wsqCfg.noteTemplates) || [],
            templateId: c.item && c.item.templateId, sections: c.item && c.item.sections, at: c.item && c.item.at,
            idempotencyKey: idemFor(body.idempotencyKey, "note", c.index), noteWriterOverride }),
        };
        const r = await saveConsultation(request, env, { ...deps, body, encounterId: body.encounterId, writers: cWriters });
        // Observations charted in a consultation are observations: the same check as /ward/vitals, after the commit.
        const cVitals = r && r.ok && (r.results || []).find((x) => x && x.piece === "vitals" && x.ok);
        if (cVitals) r.deterioration = await wsqDeteriorationCheck(env, wOrg, mig, deps, cVitals.patientId || body.patientId);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "list" && method === "GET") {
        /* R7-2: the ward list's reads are audited in ONE chain extension, not one per read. Every
         * audited read takes the hospital's chain lock, reads the head and inserts, so a screen that
         * reads the census, the names and the stated dates was paying three serialised round trips
         * per read before it could answer - the same fix, and the same reason, as nurse-worklist
         * below. The rows themselves are unchanged: one per chart read, written together. */
        const audits = bufferReadAudits(deps.recordDeps.repository);
        const wdeps = { ...deps, recordDeps: { ...deps.recordDeps, repository: audits.repository } };
        const r = await listWard(request, env, { ...wdeps, ward: url.searchParams.get("ward") || "", region: (wOrg && wOrg.region) || "IN" });
        await audits.flush().catch(() => {});
        // P2.4: how long a device may show an offline copy of a chart. Hospital config, 1-72 hours, default 12.
        if (r.ok) { const h = Number(wsqCfg && wsqCfg.offlineCacheHours); r.offlineCacheHours = Number.isFinite(h) && h >= 1 && h <= 72 ? h : 12; }
        // The hospital's label sizes (Admin > Hospital), for the labels printed from any ward screen.
        if (r.ok) r.labels = wsqLabelSettings(wOrg);
        const masked = await mtpNameMask(deps, can(wAz.role, CAPS.REGISTER_MTP), sub, r);
        return json(masked, masked.ok ? 200 : (masked.status || 502), request);
      }
      if (sub === "ed-arrival" && method === "POST") {
        const r = await edArrival(request, env, { ...deps, arrival: body.arrival || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "ed-triage" && method === "POST") {
        const r = await recordEdTriage(request, env, { ...deps, encounterId: body.encounterId, acuity: body.acuity, chiefComplaint: body.chiefComplaint, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "ed-procedure" && method === "POST") {
        const r = await recordEdProcedure(request, env, { ...deps, encounterId: body.encounterId, procedure: body.procedure || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "ed-record" && method === "GET") {
        const r = await edRecord(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "", reassessMinutes: (wsqCfg && wsqCfg.edReassessMinutes) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "ed-disposition" && method === "POST") {
        const r = await edDisposition(request, env, { ...deps, encounterId: body.encounterId, disposition: body.disposition, reason: body.reason, at: body.at, admission: body.admission, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "ed-list" && method === "GET") {
        const r = await listEd(request, env, { ...deps, reassessMinutes: (wsqCfg && wsqCfg.edReassessMinutes) || null });
        const masked = await mtpNameMask(deps, can(wAz.role, CAPS.REGISTER_MTP), sub, r);
        return json(masked, masked.ok ? 200 : (masked.status || 502), request);
      }
      if (sub === "resus-start" && method === "POST") {
        const r = await startResusBundle(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, code: body.code, evidence: body.evidence, timeZero: body.timeZero, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "resus-mark" && method === "POST") {
        const r = await markResusElement(request, env, { ...deps, bundleId: body.bundleId, key: body.key, event: body.event, at: body.at, detail: body.detail, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "resus-waive" && method === "POST") {
        const r = await waiveResusElement(request, env, { ...deps, bundleId: body.bundleId, key: body.key, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "resus-void" && method === "POST") {
        const r = await voidResusBundle(request, env, { ...deps, bundleId: body.bundleId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "resus" && method === "GET") {
        const r = await listResusBundles(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "device-associate" && method === "POST") {
        const r = await deviceAssociate(request, env, { ...deps, association: body.association || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "device-dissociate" && method === "POST") {
        const r = await deviceDissociate(request, env, { ...deps, deviceId: body.deviceId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "device-ingest" && method === "POST") {
        const r = await deviceIngest(request, env, { ...deps, reading: body.reading || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "device-status" && method === "GET") {
        const r = await deviceStatus(request, env, { ...deps, deviceId: url.searchParams.get("deviceId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "device-list" && method === "GET") {
        const r = await deviceList(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "form-responses" && method === "GET") {
        const r = await patientFormResponses(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "form-submit" && method === "POST") {
        const definition = await FORMS.publishedVersion(env, wOrgId, body.formKey, body.formVersion);
        const r = await submitFormResponse(request, env, { ...deps, definition, patientId: body.patientId, encounterId: body.encounterId, answers: body.answers, department: body.department, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "intake-responses" && method === "GET") {
        const r = await intakeResponses(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", requestId: url.searchParams.get("requestId") || "", appointmentId: url.searchParams.get("appointmentId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "intake-review" && method === "POST") {
        const r = await reviewIntake(request, env, { ...deps, responseId: body.responseId, version: body.version, decision: body.decision, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "referrals" && method === "GET") {
        const r = await patientReferrals(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "referral-inbox" && method === "GET") {
        const r = await referralInbox(request, env, { ...deps, specialty: url.searchParams.get("specialty") || "", view: url.searchParams.get("view") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "referral-create" && method === "POST") {
        const r = await createReferral(request, env, { ...deps, input: body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "referral-act" && method === "POST") {
        const r = await actOnReferral(request, env, { ...deps, referralId: body.referralId, expectedVersion: body.expectedVersion, input: body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "nurse-assign" && method === "POST") {
        const members = await ORG.listMembers(env, wOrgId);
        const r = await assignNurse(request, env, { ...deps, input: body, idempotencyKey: body.idempotencyKey || null, staffMember: async (id) => members.find((m) => m.identity === id) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "nursing-patient" && method === "GET") {
        const r = await nursingPatient(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", encounterId: url.searchParams.get("encounterId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "nursing-task" && method === "POST") {
        const r = await createNursingTask(request, env, { ...deps, input: body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "nursing-task-act" && method === "POST") {
        const r = await actOnNursingTask(request, env, { ...deps, input: body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "obs-frequency" && method === "POST") {
        const r = await setObservationFrequency(request, env, { ...deps, input: body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "documents" && method === "GET") {
        const r = await listDocuments(request, env, { ...deps, store: documentStoreFromEnv(env), patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "document-versions" && method === "GET") {
        const r = await documentVersions(request, env, { ...deps, documentId: url.searchParams.get("documentId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "document-link" && method === "POST") {
        const r = await documentLink(request, env, { ...deps, store: documentStoreFromEnv(env), documentId: body.documentId, version: body.version });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "document-upload" && method === "POST") {
        const r = await uploadDocument(request, env, { ...deps, store: documentStoreFromEnv(env), patientId: body.patientId, encounterId: body.encounterId,
          docType: body.docType, title: body.title, contentType: body.contentType, dataBase64: body.dataBase64,
          documentId: body.documentId, expectedVersion: body.expectedVersion, retentionYears: wsqCfg && wsqCfg.documentRetentionYears, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "document-withdraw" && method === "POST") {
        const r = await withdrawDocument(request, env, { ...deps, documentId: body.documentId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "document-release" && method === "POST") {
        const r = await releaseDocumentToPatient(request, env, { ...deps, documentId: body.documentId, version: body.version, reason: body.reason, consentRef: body.consentRef, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "document-purge" && method === "POST") {
        /* Inside a period kept only by the hospital's retention policy, the deletion is confirmed by the Data Protection
         * Officer or the medical records officer (owner's guidance 17 Sep 2026): their capability is checked here. */
        const canConfirmPolicy = body.policyConfirm === true && ((await ORG.authorizeOrg(env, actor, wOrgId, CAPS.DPDP_MANAGE)).ok || (await ORG.authorizeOrg(env, actor, wOrgId, CAPS.REGISTER_RECORDS)).ok);
        const r = await purgeDocument(request, env, { ...deps, store: documentStoreFromEnv(env), documentId: body.documentId, reason: body.reason, retention: wsqCfg && wsqCfg.retention,
          policyConfirm: body.policyConfirm === true, policyReason: body.policyReason, canConfirmPolicy });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "tag-assign" && method === "POST") {
        const r = await assignPatientTag(request, env, { ...deps, patientId: body.patientId, tagType: body.tagType, code: body.code, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "tag-verify" && method === "POST") {
        const r = await verifyPatientTag(request, env, { ...deps, patientId: body.patientId, tagType: body.tagType, scannedCode: body.scannedCode });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "tag-replace" && method === "POST") {
        const r = await replacePatientTag(request, env, { ...deps, tagId: body.tagId, newCode: body.newCode, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "tag-deactivate" && method === "POST") {
        const r = await deactivatePatientTag(request, env, { ...deps, tagId: body.tagId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "tag-lost" && method === "POST") {
        const r = await reportPatientTagLost(request, env, { ...deps, tagId: body.tagId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "label-data" && method === "GET") {
        const r = await labelData(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        if (r.ok) r.labels = wsqLabelSettings(wOrg);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "tag-log" && method === "GET") {
        const r = await patientTagLog(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-book" && method === "POST") {
        const r = await bookSurgicalCase(request, env, { ...deps, booking: body.booking || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-consent" && method === "POST") {
        const r = await recordCaseConsent(request, env, { ...deps, caseId: body.caseId, consent: body.consent, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-marksite" && method === "POST") {
        const r = await markCaseSite(request, env, { ...deps, caseId: body.caseId, marking: body.marking, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-signin" && method === "POST") {
        const r = await signInCase(request, env, { ...deps, caseId: body.caseId, submission: body.submission, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pac" && method === "POST") {
        const r = await recordPac(request, env, { ...deps, caseId: body.caseId, pac: body.pac, revisionReason: body.revisionReason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pac-get" && method === "GET") {
        const r = await getPac(request, env, { ...deps, caseId: url.searchParams.get("caseId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-timeout" && method === "POST") {
        const r = await timeOutCase(request, env, { ...deps, caseId: body.caseId, submission: body.submission, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-incise" && method === "POST") {
        const r = await inciseCase(request, env, { ...deps, caseId: body.caseId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-signout" && method === "POST") {
        const r = await signOutCase(request, env, { ...deps, caseId: body.caseId, submission: body.submission, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-abandon" && method === "POST") {
        const r = await abandonCase(request, env, { ...deps, caseId: body.caseId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-reschedule" && method === "POST") {
        const r = await rescheduleCase(request, env, { ...deps, caseId: body.caseId, kind: body.kind, toStart: body.toStart, reasonCode: body.reasonCode, reason: body.reason, theatre: (wsqCfg && wsqCfg.theatre) || null, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-times" && method === "POST") {
        const r = await recordTheatreTime(request, env, { ...deps, caseId: body.caseId, event: body.event, at: body.at, correctionReason: body.correctionReason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-return" && method === "POST") {
        const r = await flagUnplannedReturn(request, env, { ...deps, caseId: body.caseId, value: body.value, indexCaseId: body.indexCaseId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-note" && method === "POST") {
        const r = await recordOperativeNote(request, env, { ...deps, caseId: body.caseId, note: body.note, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-disposition" && method === "POST") {
        const r = await dispositionCase(request, env, { ...deps, caseId: body.caseId, disposition: body.disposition, pacuBed: body.pacuBed, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-leave-recovery" && method === "POST") {
        const r = await leaveRecovery(request, env, { ...deps, encounterId: body.encounterId, outcome: body.outcome, expectedVersion: body.expectedVersion, admission: body.admission, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-get" && method === "GET") {
        const r = await getSurgicalCase(request, env, { ...deps, caseId: url.searchParams.get("caseId") || "" });
        // The hospital's reschedule reason codes, so the case screen offers exactly the codes the server accepts.
        if (r.ok) r.theatreRules = theatreSettings((wsqCfg && wsqCfg.theatre) || null);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-list" && method === "GET") {
        const r = await listSurgicalCases(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgery-board" && method === "GET") {
        const r = await listOpenCases(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "anesthesia-start" && method === "POST") {
        const r = await startAnesthesia(request, env, { ...deps, caseId: body.caseId, asaClass: body.asaClass, technique: body.technique, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "anesthesia-event" && method === "POST") {
        const r = await recordAnesthesiaEvent(request, env, { ...deps, caseId: body.caseId, event: body.event, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "anesthesia-end" && method === "POST") {
        const r = await endAnesthesia(request, env, { ...deps, caseId: body.caseId, technique: body.technique, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "anesthesia-get" && method === "GET") {
        const r = await getAnesthesia(request, env, { ...deps, caseId: url.searchParams.get("caseId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "implant" && method === "POST") {
        const r = await recordImplant(request, env, { ...deps, caseId: body.caseId, implant: body.implant, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "implant-list" && method === "GET") {
        const r = await listImplants(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", caseId: url.searchParams.get("caseId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pregnancy" && method === "POST") {
        const r = await recordPregnancy(request, env, { ...deps, patientId: body.patientId, pregnancy: body.pregnancy || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pregnancy-get" && method === "GET") {
        const r = await getPregnancy(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "maternity-status" && method === "GET") {
        const r = await maternityStatus(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "meows" && method === "GET") {
        const r = await maternityMeows(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "labour" && method === "POST") {
        const r = await recordLabourObservation(request, env, { ...deps, encounterId: body.encounterId, patientId: body.patientId, code: body.code, value: body.value, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "blood-loss" && method === "POST") {
        const r = await recordMaternalBloodLoss(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, loss: body.loss || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "blood-loss-list" && method === "GET") {
        const r = await listBloodLoss(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "delivery" && method === "POST") {
        const r = await recordDelivery(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, delivery: body.delivery || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "delivery-get" && method === "GET") {
        const r = await getDelivery(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "newborn" && method === "POST") {
        const r = await registerNewborn(request, env, { ...deps, motherPatientId: body.motherPatientId, encounterId: body.encounterId, sex: body.sex, name: body.name, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "apgar" && method === "POST") {
        const r = await recordApgar(request, env, { ...deps, patientId: body.patientId, minute: body.minute, components: body.components, correctionReason: body.correctionReason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "apgar-get" && method === "GET") {
        const r = await getApgar(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "family-links" && method === "GET") {
        const r = await listFamilyLinks(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "weight-rate" && method === "POST") {
        const r = await checkWeightBasedRate(request, env, { ...deps, dosePerKgPerMin: body.dosePerKgPerMin, weightKg: body.weightKg, concentrationMgPerMl: body.concentrationMgPerMl, patient: body.patient });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "dose-ceiling" && method === "POST") {
        const r = await checkPaediatricDoseCeiling(request, env, { ...deps, mgPerKg: body.mgPerKg, weightKg: body.weightKg, adultMaxMg: body.adultMaxMg, band: body.band });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "age-band" && method === "POST") {
        const r = await checkAgeBand(request, env, { ...deps, patient: body.patient, now: body.now });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "neonatal" && method === "POST") {
        const r = await recordNeonatalObservation(request, env, { ...deps, encounterId: body.encounterId, patientId: body.patientId, code: body.code, value: body.value, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "line" && method === "POST") {
        const r = await recordLine(request, env, { ...deps, encounterId: body.encounterId, patientId: body.patientId, line: body.line || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "line-remove" && method === "POST") {
        const r = await removeLine(request, env, { ...deps, lineId: body.lineId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "growth" && method === "GET") {
        const r = await growthChart(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "line-list" && method === "GET") {
        const r = await listLines(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-link" && method === "POST") {
        const r = await linkOncologyPlan(request, env, { ...deps, encounterId: body.encounterId, plan: body.plan || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-link-get" && method === "GET") {
        const r = await getOncologyLink(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-diagnosis" && method === "POST") {
        const r = await recordOncologyDiagnosis(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, condition: body.condition, staging: body.staging, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-ae" && method === "POST") {
        const r = await recordAdverseEvent(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, oncoPlanId: body.oncoPlanId, event: body.event, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-ae-list" && method === "GET") {
        const r = await listAdverseEvents(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-chemo" && method === "POST") {
        const r = await recordChemoAdministration(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, oncoPlanId: body.oncoPlanId, cycleId: body.cycleId, admin: body.admin || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-chemo-list" && method === "GET") {
        const r = await listChemoAdministrations(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "onco-timeline" && method === "GET") {
        const r = await oncologyTimeline(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cardio-link" && method === "POST") {
        const r = await linkCardiologyRecord(request, env, { ...deps, encounterId: body.encounterId, link: body.link || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cardio-link-get" && method === "GET") {
        const r = await getCardiologyLink(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cardio-ecg" && method === "POST") {
        const r = await recordEcgReference(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, ecg: body.ecg || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cardio-ecg-list" && method === "GET") {
        const r = await listEcgReferences(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cardio-timeline" && method === "GET") {
        const r = await cardiologyTimeline(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-request" && method === "POST") {
        const r = await requestTransfusion(request, env, { ...deps, mrn: body.mrn, patientId: body.patientId, encounterId: body.encounterId, component: body.component, units: body.units, indication: body.indication, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* A unit this blood bank registered is crossmatched only while it is on the shelf, and with the group, RhD,
       * component and expiry its own records carry (blood-bank.js bloodUnitGate). A unit it never registered passes
       * as before. The gate reads and never writes; a gate that cannot read refuses. */
      if (sub === "transfusion-crossmatch" && method === "POST") {
        const gate = await bloodUnitGate(request, env, { ...deps, unitId: body.unitId, episodeId: body.episodeId, aboGroup: body.aboGroup, rhD: body.rhD, component: body.component }, "crossmatch");
        if (!gate.ok) return json({ ...gate, written: 0 }, gate.status || 502, request);
        const u = gate.tracked ? gate.unit : { unitId: body.unitId, aboGroup: body.aboGroup, rhD: body.rhD, component: body.component, expiresAt: body.expiresAt };
        const r = await recordCrossmatch(request, env, { ...deps, episodeId: body.episodeId, unitId: u.unitId, aboGroup: u.aboGroup, rhD: u.rhD, component: u.component, expiresAt: u.expiresAt, idempotencyKey: body.idempotencyKey || null });
        return json({ ...r, inventory: gate.tracked ? "tracked" : "untracked" }, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-issue" && method === "POST") {
        const gate = await bloodUnitGate(request, env, { ...deps, episodeId: body.episodeId }, "issue");
        if (!gate.ok) return json({ ...gate, written: 0 }, gate.status || 502, request);
        const r = await issueUnit(request, env, { ...deps, episodeId: body.episodeId, idempotencyKey: body.idempotencyKey || null });
        return json({ ...r, inventory: gate.tracked ? "tracked" : "untracked" }, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-bedside-check" && method === "POST") {
        /* CLIN-16: the second checker is an active member of this hospital who treats, gives medicines, administers a transfusion or works the blood bank. */
        const secondCheckerCheck = async (id) => {
          if (actor.email && String(id).toLowerCase() === String(actor.email).toLowerCase()) return "self";
          const who = { kind: "witness", id: String(id), email: String(id).indexOf("@") > 0 ? String(id).toLowerCase() : null };
          for (const cap of [CAPS.EMR_TREAT, CAPS.MED_ADMINISTER, CAPS.TRANSFUSION_ADMINISTER, CAPS.TRANSFUSION_ISSUE]) if ((await ORG.authorizeOrg(env, who, wOrgId, cap) || {}).ok) return true;
          return false;
        };
        const r = await recordBedsideCheck(request, env, { ...deps, episodeId: body.episodeId, secondCheckerId: body.secondCheckerId, secondCheckerCheck, scannedPatientBarcode: body.scannedPatientBarcode, scannedUnitId: body.scannedUnitId, unitInHand: body.unitInHand, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-start" && method === "POST") {
        const r = await startTransfusion(request, env, { ...deps, episodeId: body.episodeId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-observe" && method === "POST") {
        const r = await recordTransfusionObservation(request, env, { ...deps, episodeId: body.episodeId, vitals: body.vitals, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-reaction" && method === "POST") {
        const r = await recordTransfusionReaction(request, env, { ...deps, episodeId: body.episodeId, detail: body.detail, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-complete" && method === "POST") {
        const r = await completeTransfusion(request, env, { ...deps, episodeId: body.episodeId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-queue" && method === "GET") {
        const r = await transfusionQueue(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfusion-trace" && method === "GET") {
        const r = await traceBloodUnit(request, env, { ...deps, unitId: url.searchParams.get("unitId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "vitals" && method === "POST") {
        const r = await recordWardVitals(request, env, { ...deps, encounterId: body.encounterId, patientId: body.patientId, vitals: body.vitals, recordedAt: body.recordedAt,
          // What a clinician HERE writes a vital in, when the caller did not say. See _region.js.
          tempUnit: unitsFor(wOrg && wOrg.region).temp, weightUnit: unitsFor(wOrg && wOrg.region).weight,
          idempotencyKey: body.idempotencyKey || null });
        /* A resend of observations already on the record is checked too: the first request may have been cut off between the
         * write and the check, and nobody would ever be told. The check raises nothing twice (one loop per finding). */
        if (r && (r.written || (r.observations || []).some((o) => o && o.skipped === "already_recorded"))) r.deterioration = await wsqDeteriorationCheck(env, wOrg, mig, deps, body.patientId);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "medication-order" && method === "POST") {
        const r = await createWardMedicationOrder(request, env, {
          /* LT-14: the safety check runs on the server against the record (never a verdict from the body);
           * checkOnly shows it before anything is written. */
          ...deps, order: body.order || body, rulePack: await orderEntryRulePack(env), checkOnly: body.checkOnly === true, overrideReason: body.overrideReason, uncheckedReason: body.uncheckedReason,
          /* The formulary is ORG content, exactly as the order sets and the critical limits are: a
           * caller who could pass one could lift any restriction the hospital had set. */
          formulary: (wsqCfg && wsqCfg.formulary) || null,
          // The hospital's own advisories, ORG content like everything else here. They can never
          // block: see the header of _wardsynq/advisories.js.
          advisories: (wsqCfg && wsqCfg.advisories) || null, ageYears: body.ageYears,
          // ORG content too: the postpartum window the pregnancy and lactation check counts as breastfeeding.
          lactationWindowDays: (wsqCfg && wsqCfg.lactationWindowDays) || null,
          requireReasonOffFormulary: !!(wsqCfg && wsqCfg.requireReasonOffFormulary),
          specialty: body.specialty, approvalRef: body.approvalRef, formularyReason: body.formularyReason,
          idempotencyKey: body.idempotencyKey || null,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "medication-stop" && method === "POST") { // CLIN-04: discontinue an active order, with a reason.
        const r = await stopWardMedicationOrder(request, env, { ...deps, orderId: body.orderId, reason: body.reason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "allergy" && method === "POST") { // CLIN-05: the ward's own allergy entry, read by every allergy check.
        const r = await recordWardAllergy(request, env, { ...deps, patientId: body.patientId, substance: body.substance, reaction: body.reaction, severity: body.severity, noKnownAllergies: body.noKnownAllergies === true, rulePack: getRulePack(), idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "round" && method === "GET") {
        const r = await medicationRound(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", dueAt: url.searchParams.get("dueAt") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* FHIR, read only. Three shapes, all GET:
       *   /ward/fhir/metadata                    the CapabilityStatement
       *   /ward/fhir/Patient/<id>                one resource
       *   /ward/fhir?patient=<id>[&_type=A,B]    everything for one patient, as a Bundle
       * Errors come back as OperationOutcome, because that is what a FHIR client parses. */
      /* FHIR BULK EXPORT from the Admin Center (fhir-bulk.js). The same kick-off, cancel and job list
       * the FHIR door serves as $export, in the JSON the admin screen reads. staff.admin at the route
       * AND a clinical actor that may read each type, inside the handler. */
      if (sub === "fhir-export" && method === "POST") {
        const groupId = String(body.groupId || "");
        const level = body.level === "patient" ? "patient" : groupId ? "group" : "system";
        const r = await kickoffExport(request, env, { ...deps, store: documentStoreFromEnv(env), level, groupId, params: { _type: Array.isArray(body.types) ? body.types : [], ...(body.since ? { _since: String(body.since) } : {}) }, requestUrl: `${url.origin}/api/queue/ward/fhir/${level === "patient" ? "Patient/" : level === "group" ? `Group/${encodeURIComponent(groupId)}/` : ""}$export` });
        if (!r.ok) return json({ ok: false, error: r.status === 429 ? "export_running" : r.status === 401 ? "auth" : r.status === 403 ? "permission" : "export_refused", message: r.outcome.issue.map((i) => i.diagnostics).join("; ") }, r.status, request);
        return json({ ok: true, jobId: r.jobId, status: "in-progress" }, 202, request);
      }
      if (sub === "fhir-exports" && method === "GET") {
        const r = await listExports(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "fhir-export-cancel" && method === "POST") {
        const r = await cancelExport(request, env, { ...deps, store: documentStoreFromEnv(env), jobId: String(body.id || "") });
        return json(r.ok ? { ok: true, cancelled: String(body.id || "") } : { ok: false, error: "cancel_refused", message: r.outcome.issue.map((i) => i.diagnostics).join("; ") }, r.ok ? 200 : r.status, request);
      }
      /* WEBHOOKS (webhooks.js), Admin Center > Integrations. The secret is in the answer to a
       * registration or a rotation and in no other answer. */
      if (sub === "webhooks" && method === "GET") {
        const r = await listWebhooks(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "webhook" && method === "POST") {
        const r = await registerWebhook(request, env, { ...deps, url: body.url, eventTypes: body.eventTypes, description: body.description, payload: body.payload });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "webhook-update" && method === "POST") {
        const r = await updateWebhook(request, env, { ...deps, id: body.id, url: body.url, eventTypes: body.eventTypes, payload: body.payload, active: typeof body.active === "boolean" ? body.active : undefined, reason: body.reason });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "webhook-rotate" && method === "POST") {
        const r = await rotateWebhookSecret(request, env, { ...deps, id: body.id });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "webhook-test" && method === "POST") {
        const r = await testWebhook(request, env, { ...deps, id: body.id });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "webhook-deliveries" && method === "GET") {
        const r = await listWebhookDeliveries(request, env, { ...deps, id: url.searchParams.get("id") || "", limit: url.searchParams.get("limit") || "", before: url.searchParams.get("before") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* CONNECTORS (connectors.js), Admin Center > Integrations. Credentials go in and never come back out. */
      /* HR BEYOND THE ROTA and PATIENT ENGAGEMENT (gap wave 2026-09-16). The route's capability was decided above. */
      if (sub === "legacy-import" && method === "POST") {
        const kindCap = { patients: CAPS.QUEUE_ADD, prices: CAPS.STAFF_ADMIN, vendors: CAPS.STORES_MANAGE, openingBalances: CAPS.BILLING_CHARGE }[String(body.kind || "")];
        if (!kindCap) return json({ ok: false, error: "unknown_kind", message: "Choose what the file holds: patients, prices, suppliers or opening balances." }, 422, request);
        const kAz = await ORG.authorizeOrg(env, actor, wOrgId, kindCap);
        if (!kAz.ok) return json(azRefusal(kAz), 403, request);
        const r = await importLegacy(request, env, { ...deps, kind: body.kind, csv: body.csv, mapping: body.mapping, run: body.run, commit: body.commit === true, confirmCount: body.confirmCount, planId: body.planId,
          region: (wOrg && wOrg.region) || undefined, externalMrn: !!(wsqCfg && wsqCfg.externalMrn),
          patients: { byMrn: (mrn) => PAT.getPatient(env, wOrgId, mrn), mobileTaken: (mobile) => PAT.mobileDuplicateOf(env, wOrgId, mobile), register: (b) => PAT.registerPatient(env, wOrg, b, actor.id || "") },
          // The Price list is the one table the invoice paths read (wsqTariff); without its store there is nowhere to import to.
          prices: BILL.billingEnabled(env) ? { list: () => BILL.listTariff(env, wOrgId), save: (item) => BILL.upsertTariff(env, wOrgId, item, actor.id || "") } : null,
          audit: async (action, meta) => Q.qAudit(env, { hospitalId: wOrgId, ticketId: "", actor: actor.id, action, meta }) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "opening-balance" && method === "POST") {
        const bAz = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.BILLING_CHARGE);
        if (!bAz.ok) return json(azRefusal(bAz), 403, request);
        const r = await recordOpeningBalance(request, env, { ...deps, patientId: body.patientId || (body.mrn ? patientIdForMrn(body.mrn) : ""), encounterId: body.encounterId, amount: body.amount, legacyBillRef: body.legacyBillRef, asOf: body.asOf,
          audit: async (action, meta) => Q.qAudit(env, { hospitalId: wOrgId, ticketId: "", actor: actor.id, action, meta }) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub.startsWith("hr-")) {
        const hrCtx = { ...deps, actorId: actor.id };
        const members = async () => (await ORG.listMembers(env, wOrgId)).map((m) => ({ identity: m.identity, role: m.role, active: m.active !== false, displayName: m.displayName || "", employeeId: m.employeeId || "", scope: m.scope || {} }));
        const rota = { assignmentsBetween: (from, to) => ROSTER.assignmentsBetween(env, wOrgId, from, to) };
        // The caller's own membership in this hospital, from the credential. The hospital's owner has none.
        const me = async () => {
          const m = (await ORG.getMembership(env, wOrgId, actor.id)) || (actor.email ? await ORG.getMembership(env, wOrgId, actor.email) : null);
          return m && m.identity && m.active !== false ? m.identity : "";
        };
        let r = null;
        if (sub === "hr-clock" && method === "POST") r = await clockAttendance(request, env, { ...hrCtx, identity: await me(), action: body.action, rota });
        else if (sub === "hr-my-records" && method === "GET") {
          const identity = await me();
          if (!identity) r = { ok: true, notStaff: true };
          else {
            const staff = (await members()).filter((m) => m.identity === identity);
            const month = url.searchParams.get("month") || new Date(Date.now() + ((wsqCfg && wsqCfg.utcOffsetMinutes != null ? Number(wsqCfg.utcOffsetMinutes) : 330) * 60000)).toISOString().slice(0, 7);
            const [attendance, credentials, training] = await Promise.all([
              attendanceMonth(request, env, { ...hrCtx, month, identity, rota }).catch(() => ({ ok: false, error: "attendance_read_failed" })),
              listCredentials(request, env, { ...hrCtx, identity }).catch(() => ({ ok: false, error: "hr_read_failed" })),
              trainingOverview(request, env, { ...hrCtx, identity, members: staff, departments: await ORG.listDepartments(env, wOrgId).catch(() => []) }).catch(() => ({ ok: false, error: "hr_read_failed" }))]);
            r = { ok: true, identity, month, attendance, credentials, training };
          }
        }
        else if (sub === "hr-alert-ack" && method === "POST") r = await acknowledgeAlert(request, env, { ...hrCtx, id: body.id, identity: await me(), manager: (await ORG.authorizeOrg(env, actor, wOrgId, CAPS.STAFF_ADMIN)).ok === true });
        else if (sub === "hr-attendance" && method === "GET") {
          const staff = await members();
          r = await attendanceMonth(request, env, { ...hrCtx, month: url.searchParams.get("month") || "", identity: url.searchParams.get("identity") || "", format: url.searchParams.get("format") || "", rota, members: staff });
          if (r.ok) r.staff = staff;
        }
        else if (sub === "hr-attendance-correct" && method === "POST") r = await correctAttendance(request, env, { ...hrCtx, members: await members(), id: body.id, identity: body.identity, clockIn: body.clockIn, clockOut: body.clockOut, void: body.void === true, reason: body.reason });
        else if (sub === "hr-attendance-import" && method === "POST") r = await importDeviceAttendance(request, env, { ...hrCtx, members: await members(), csv: body.csv, mapping: body.mapping, commit: body.commit === true, confirmCount: body.confirmCount });
        else if (sub === "hr-credentials" && method === "GET") { r = await listCredentials(request, env, hrCtx); if (r.ok) r.staff = await members(); }
        else if (sub === "hr-credential-save" && method === "POST") r = await saveCredential(request, env, { ...hrCtx, members: await members(), id: body.id, identity: body.identity, kind: body.kind, category: body.category, name: body.name, number: body.number, issuer: body.issuer, validFrom: body.validFrom, validTo: body.validTo, remove: body.remove === true, reason: body.reason });
        else if (sub === "hr-credential-alerts" && method === "POST") r = await runCredentialAlerts({ repository: deps.recordDeps.repository, tenantId: mig.tenantId, actorId: actor.id, wsqCfg });
        else if (sub === "hr-training" && method === "GET") {
          const staff = await members();
          r = await trainingOverview(request, env, { ...hrCtx, members: staff, departments: await ORG.listDepartments(env, wOrgId) });
          if (r.ok) r.staff = staff;
        }
        else if (sub === "hr-course-save" && method === "POST") r = await saveCourse(request, env, { ...hrCtx, standard: body.standard === true, id: body.id, name: body.name, mandatory: body.mandatory === true, validityMonths: body.validityMonths, roles: body.roles, active: body.active !== false });
        else if (sub === "hr-session-save" && method === "POST") r = await saveSession(request, env, { ...hrCtx, members: await members(), id: body.id, courseId: body.courseId, date: body.date, trainer: body.trainer, venue: body.venue, invitees: body.invitees, cancel: body.cancel === true, reason: body.reason });
        else if (sub === "hr-session-attendance" && method === "POST") r = await recordSessionAttendance(request, env, { ...hrCtx, id: body.id, attendance: body.attendance });
        else if (sub === "hr-training-record" && method === "POST") r = await recordTraining(request, env, { ...hrCtx, members: await members(), identity: body.identity, courseId: body.courseId, completedOn: body.completedOn, note: body.note });
        if (r) return json(r, r.ok ? 200 : (r.status || 502), request);
        return json({ ok: false, error: "not_found" }, 404, request);
      }
      if (sub.startsWith("comm-") || sub.startsWith("feedback-")) {
        const commCtx = { ...deps, actorId: actor.id };
        let r = null;
        if (sub === "comm-preference" && (method === "GET" || method === "POST")) {
          r = await staffPreference(request, env, { ...commCtx, method, patientId: method === "GET" ? url.searchParams.get("patientId") || "" : body.patientId, channel: body.channel, optedIn: body.optedIn === true, mobile: body.mobile, note: body.note, dpdp: wsqCfg && wsqCfg.dpdp, parentVerification: body.parentVerification || null });
        } else if (sub === "comm-log" && method === "GET") {
          const ports = await commsPorts(env, wOrg, deps.recordDeps.repository, mig.tenantId).catch(() => null);
          r = ports ? await messageLog(request, env, { ...commCtx, status: url.searchParams.get("status") || "", smsMissing: ports.sms.missing, whatsappConnected: !!ports.whatsapp })
            : { ok: false, status: 502, error: "connector_read_failed", message: "The messaging setup could not be read." };
        } else if (sub === "comm-run" && method === "POST") {
          const cfg = wsqCfg || {};
          r = await runPatientMessaging({ repository: deps.recordDeps.repository, tenantId: mig.tenantId, orgId: wOrgId, orgName: wOrg.name, commsCfg: cfg.patientComms, feedbackCfg: cfg.feedback, actorId: actor.id,
            off: cfg.utcOffsetMinutes != null ? Number(cfg.utcOffsetMinutes) || 0 : 330, ports: await commsPorts(env, wOrg, deps.recordDeps.repository, mig.tenantId) });
        } else if (sub === "comm-retry" && method === "POST") r = await retryMessage(request, env, { ...commCtx, id: body.id });
        else if (sub === "feedback-dashboard" && method === "GET") r = await feedbackDashboard(request, env, { ...commCtx, from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "" });
        else if (sub === "feedback-recovery" && method === "POST") r = await updateRecovery(request, env, { ...commCtx, id: body.id, status: body.status, note: body.note });
        if (r) return json(r, r.ok ? 200 : (r.status || 502), request);
        return json({ ok: false, error: "not_found" }, 404, request);
      }
      if (BUG_SUBS.has(sub)) {
        const bugCtx = { ...deps, reporter: { id: actor.id, name: actor.email || actor.name || null, role: wAz.role || null },
          manager: wAz.role === "admin" || !!wAz.platformOwner };
        let r = null;
        if (sub === "bug-report" && method === "POST") {
          r = await submitBugReport(request, env, { ...bugCtx, clientReportId: body.clientReportId, description: body.description, severity: body.severity, location: body.location,
            context: body.context, target: body.target, errors: body.errors, userAgent: body.userAgent, screen: body.screen, clientReportedAt: body.clientReportedAt });
        } else if (sub === "bug-reports" && method === "GET") {
          r = await listBugReports(request, env, { ...bugCtx, status: url.searchParams.get("status") || "" });
        } else if (sub === "bug-report-status" && method === "POST") {
          r = await setBugReportStatus(request, env, { ...bugCtx, id: body.id, status: body.status, note: body.note, expectedVersion: body.expectedVersion });
        } else if (sub === "bug-report-remove" && method === "POST") {
          r = await removeBugReport(request, env, { ...bugCtx, id: body.id, expectedVersion: body.expectedVersion });
        }
        if (r) return json(r, r.ok ? 200 : (r.status || 502), request);
        return json({ ok: false, error: "not_found" }, 404, request);
      }
      if (sub === "connectors" && method === "GET") {
        const r = await listConnectors(request, env, { ...deps, kind: url.searchParams.get("kind") || "", gst: readGstSettings(wsqCfg) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "connector-save" && method === "POST") {
        const r = await saveConnector(request, env, { ...deps, kind: body.kind, provider: body.provider, name: body.name, settings: body.settings, secrets: body.secrets,
          active: typeof body.active === "boolean" ? body.active : undefined, id: body.id, org: wOrg });
        /* S6: ABDM's callbacks find the hospital by its HIP ID (hip-handlers.js resolveHipTenant). A saved ABDM profile is
         * projected there; a profile that is not linked, or is switched off, is removed from it, so its callbacks fail closed. */
        if (r.ok && !r.unchanged && body.kind === "abdm") {
          r.hipRouting = await projectHipRouting(env, mig.tenantId, await deps.recordDeps.repository.latest(mig.tenantId, CONNECTOR_TYPE, "abdm").catch(() => null));
        }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ABDM PROFILE (abdm-hospital.js), Admin Center > Integrations > ABDM. The connector list's own gate
       * decides who may see it; the members read only adds each doctor's registration and HPR readiness. */
      if (sub === "abdm-profile" && method === "GET") {
        const r = await listConnectors(request, env, { ...deps, kind: "abdm" });
        if (!r.ok) return json(r, r.status || 502, request);
        let members;
        try { members = await ORG.listMembers(env, wOrgId); }
        catch { return json({ ok: false, error: "members_read_failed", message: "The staff list could not be read, so the checklist is not shown." }, 502, request); }
        // What ABDM's registries answered (abdm-registry.js) rides the raw record, not the connector summary.
        let registry = null;
        try { const raw = await deps.recordDeps.repository.latest(mig.tenantId, CONNECTOR_TYPE, "abdm"); registry = (raw && raw.registry) || null; }
        catch { return json({ ok: false, error: "record_read_failed", message: "The ABDM profile could not be read." }, 502, request); }
        return json({ ok: true, keyConfigured: r.keyConfigured, catalogue: r.catalogue, ...abdmView(r.connectors[0] || null, wOrg, members, registry) }, 200, request);
      }
      /* ABHA AT THE DESK (abdm-desk.js). The sheet asks whether this hospital is connected before it offers
       * ABHA, then walks verify or create one step per call. Aadhaar, OTP and mobile stay in the POST body. */
      if (sub === "abdm-desk" && method === "GET") {
        const r = await abhaDeskStatus(request, env, { ...deps, role: wAz.role });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abdm-records" && method === "GET") {
        const r = await abdmRecordsView(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abdm-link-stay" && method === "POST") {
        const r = await abdmLinkStay(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abdm-consent-request" && method === "POST") {
        const r = await abdmConsentRequest(request, env, { ...deps, patientId: body.patientId, purpose: body.purpose, hiTypes: body.hiTypes, from: body.from, to: body.to, expiresOn: body.expiresOn });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abdm-fetch" && method === "POST") {
        const r = await abdmFetch(request, env, { ...deps, patientId: body.patientId, requestId: body.requestId });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abdm-registry-check" && method === "POST") {
        let members;
        try { members = await ORG.listMembers(env, wOrgId); }
        catch { return json({ ok: false, error: "members_read_failed", message: "The staff list could not be read, so nothing was checked." }, 502, request); }
        const r = await abdmRegistryCheck(request, env, { ...deps, org: wOrg, members, target: body.target, identity: body.identity });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abdm-share" && method === "GET") {
        const r = await abdmShareView(request, env, { ...deps, org: wOrg });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abdm-share-register" && method === "POST") {
        const r = await abdmShareRegister(request, env, { ...deps, org: wOrg, actorId: actor.id, ticketId: body.ticketId, mrn: body.mrn });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "abha" && method === "POST") {
        const r = await abhaDesk(request, env, { ...deps, role: wAz.role, actorId: actor.id, actorName: actor.name || actor.email || "", step: body.step, body });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "connector-test" && method === "POST") {
        const r = await testConnector(request, env, { ...deps, id: body.id, fetchImpl: typeof env.WSQ_EINV_FETCH === "function" ? env.WSQ_EINV_FETCH : undefined });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* CONNECTED APPS (smart-clients.js), Admin Center > Integrations. The hospital's SMART client
       * registry: the enable switch, the client list with key counts but never key material, and
       * the save/remove writes through ORG.updateOrg, audited with the clientId and the action. */
      if (sub === "smart-clients" && method === "GET") {
        const r = await listSmartClients(request, env, { ...deps, org: wOrg });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "smart-client-save" && method === "POST") {
        const r = await saveSmartClient(request, env, { ...deps, org: wOrg, orgId: wOrgId, client: body.client, actorId: actor.id });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "smart-client-remove" && method === "POST") {
        const r = await removeSmartClient(request, env, { ...deps, org: wOrg, orgId: wOrgId, clientId: body.clientId, actorId: actor.id });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "smart-enable" && method === "POST") {
        const r = await setSmartEnabled(request, env, { ...deps, org: wOrg, orgId: wOrgId, enabled: body.enabled, actorId: actor.id });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "fhir-exceptions" && method === "GET") {
        const r = await listExceptions(request, env, { ...deps, config: (wsqCfg && wsqCfg.fhir) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "smart-launch" && method === "POST") {
        /* An EHR launch: this clinician starts a registered application for the patient (and
         * encounter) they are looking at. The application then arrives at the external door's
         * authorize endpoint with the launch token, and the consent screen already knows the patient. */
        const r = await createLaunch(request, env, { ...deps, config: (wsqCfg && wsqCfg.fhir) || null, base: `${url.origin}/api/fhir/${wOrgId}`, clientId: body.clientId, patientId: body.patientId, encounterId: body.encounterId });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "fhir-exception-resolve" && method === "POST") {
        const r = await resolveException(request, env, { ...deps, config: (wsqCfg && wsqCfg.fhir) || null, hl7Config: (wsqCfg && wsqCfg.hl7) || null, terminology: (wsqCfg && wsqCfg.terminology) || null, profiles: (wsqCfg && wsqCfg.fhir && wsqCfg.fhir.profiles) || null, base: `${url.origin}/api/queue/ward/fhir`, exceptionId: body.exceptionId, resolution: body.resolution, localPatientId: body.localPatientId, reason: body.reason });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "source-grants" && method === "GET") {
        const r = await listSourceGrants(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "source-grant" && method === "POST") {
        const r = await grantSourceSystem(request, env, { ...deps, actorId: body.actorId, sourceSystem: body.sourceSystem, note: body.note, expiresAt: body.expiresAt, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "source-revoke" && method === "POST") {
        const r = await revokeSourceSystem(request, env, { ...deps, actorId: body.actorId, sourceSystem: body.sourceSystem, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* TASK 7.4: WardSynQ -> another system. A destination is REGISTERED (that registration is the
       * allowlist), a resource is QUEUED against it by name, and a dispatcher drains what is due.
       * No route here takes a URL from the caller: the only address anything is ever posted to is
       * one already on the record. See fhir-outbound.js. */
      if (sub === "outbound-destination" && method === "POST") {
        const r = await registerDestination(request, env, { ...deps, name: body.name, url: body.url, resourceTypes: body.resourceTypes, auth: body.auth, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "outbound-destination-revoke" && method === "POST") {
        const r = await revokeDestination(request, env, { ...deps, name: body.name, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "outbound-destinations" && method === "GET") {
        const r = await listDestinations(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "outbound-send" && method === "POST") {
        const r = await queueDelivery(request, env, { ...deps, destination: body.destination, resourceType: body.resourceType, id: body.id, profiles: (wsqCfg && wsqCfg.fhir && wsqCfg.fhir.profiles) || null, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "outbound-dispatch" && method === "POST") {
        /* WSQ_OUTBOUND_FETCH is a binding, not a parameter: it lets a deployment (and the test
         * suite's deterministic FHIR server) supply the transport without any caller being able to
         * choose one. Absent, the platform's own fetch is used. Either way makeSafeFetch wraps it
         * and the destination URL still comes only from the registered record. */
        const r = await dispatchOutbound(request, env, { ...deps, limit: body.limit, now: body.now || "",
          fetchImpl: env && typeof env.WSQ_OUTBOUND_FETCH === "function" ? env.WSQ_OUTBOUND_FETCH : null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "outbound-replay" && method === "POST") {
        const r = await replayDelivery(request, env, { ...deps, deliveryId: body.deliveryId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "outbound" && method === "GET") {
        const r = await listDeliveries(request, env, { ...deps, state: url.searchParams.get("state") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "hl7" && method === "POST") {
        /* The HL7 v2 gateway. Off is a 404 before the message is looked at; a message that could be
         * parsed is answered with an ACK in ER7, whatever became of it (see hl7-inbound.js). */
        const r = await ingestHl7(request, env, { ...deps, config: (wsqCfg && wsqCfg.hl7) || null, hl7Config: (wsqCfg && wsqCfg.hl7) || null, terminology: (wsqCfg && wsqCfg.terminology) || null, body: rawText || "", sourceSystem: request.headers.get("X-Source-System") || "", facility: (wOrg && wOrg.name) || "", base: `${url.origin}/api/queue/ward/fhir` });
        if (r.ack) return new Response(r.ack, { status: r.status || 200, headers: Object.assign({ "Content-Type": "x-application/hl7-v2+er7; charset=utf-8", "Cache-Control": "no-store", "X-WardSynQ-Ack": /^MSA\|(\w+)/m.exec(r.ack) ? /^MSA\|(\w+)/m.exec(r.ack)[1] : "" }, corsHeaders(request)) });
        return fhirJson(r.outcome || operationOutcome("error", "exception", "no acknowledgement could be built"), r.status || 500, request);
      }
      if (sub === "fhir") {
        /* FHIR R4, read side. Every response is application/fhir+json and every error is an
         * OperationOutcome, including an unknown path - a FHIR client parses those and nothing else.
         *   GET /ward/fhir/metadata                          CapabilityStatement
         *   GET /ward/fhir/{Type}?...                        search-type (see fhir-search.js)
         *   GET /ward/fhir/{Type}/{id}                       read       (ETag = W/"versionId")
         *   GET /ward/fhir/{Type}/{id}/_history              history-instance
         *   GET /ward/fhir/{Type}/{id}/_history/{vid}        vread
         *   GET /ward/fhir/Patient/{id}/$everything          everything for one patient
         *   GET /ward/fhir?patient={id}[&_type=A,B]          the same, older spelling */
        const fType = parts[2] || "", fId = parts[3] || "", fOp = parts[4] || "", fVid = parts[5] || "";
        const fctx = { ...deps, base: `${url.origin}/api/queue/ward/fhir`, terminology: (wsqCfg && wsqCfg.terminology) || null, profiles: (wsqCfg && wsqCfg.fhir && wsqCfg.fhir.profiles) || null, inbound: inboundEnabled((wsqCfg && wsqCfg.fhir) || null), region: (wOrg && wOrg.region) || "", wardsynq: wsqCfg || null, org: wOrg || null, hospitalName: (wOrg && wOrg.name) || "" };
        /* D9. The version this request speaks (fhir-version.js): Accept's fhirVersion for what comes back,
         * Content-Type's for a body. Negotiated after the capability gate above, so a version header never
         * changes who may ask. R4 is the default and the only version bulk export and writes speak. */
        const fv = negotiateVersion(request);
        if (fv.obj) return fhirJson(fv.obj, fv.status, request);
        const vHead = { "Content-Type": contentTypeFor(fv.version) };
        const r4Only = (what) => fhirJson(operationOutcome("error", "not-supported", `${what} is served as FHIR R4 only; send it without fhirVersion (or with fhirVersion=4.0)`), fv.contentVersion !== "4.0" ? 415 : 406, request);
        /* $export, $export-status, $export-file: gated staff.admin above (bulkFhirPath), before any read grammar. */
        if (isBulkPath(parts.slice(2)) && (fv.version !== "4.0" || fv.contentVersion !== "4.0")) return r4Only("Bulk Data export");
        const bulk = await dispatchBulk(request, env, parts.slice(2), url, { ...fctx, store: documentStoreFromEnv(env) }, { cors: corsHeaders(request), suffix: `?orgId=${encodeURIComponent(wOrgId)}`, body });
        if (bulk) return bulk;
        /* $validate is an operation, not a write: it files nothing, so it is open to anyone who may
         * read, whether or not the hospital has opened the inbound door. */
        if (method === "POST") {
          // D9: a body is validated against the tables of the version it says it is.
          const op = await dispatchOperation(request, env, parts.slice(2), body, { ...fctx, fhirVersion: fv.contentVersion });
          if (op) { const a = answerInVersion(op.obj, op.status, fv.version, parts.slice(2)); return fhirJson(a.obj, a.status, request, vHead); }
          /* G10. POST Subscription is not a clinical write and not the inbound door: it registers a
           * FHIR-payload webhook through registerWebhook (fhir-subscription.js), under the webhooks'
           * own gate already applied above (staff.admin), so it answers whether or not inbound is on. */
          if (parts[2] === "Subscription" && !parts[3]) {
            if (fv.version !== "4.0" || fv.contentVersion !== "4.0") return r4Only("Subscription create");
            const r = await createSubscription(request, env, { ...fctx, body });
            return fhirJson(r.obj, r.status, request, r.headers);
          }
        }
        /* WRITES. Off unless the hospital enabled wardsynq.fhir.inbound, and only for an actor who
         * may already write the chart (emr.treat) - the FHIR sub is emr.view for reads, so the write
         * methods check the stronger capability themselves. Everything goes through fhir-inbound.js:
         * the SAME normaliser and adapter the record already trusts, identity reconciled BEFORE any
         * row lands, local authorship never overwritten, and anything uncertain held as an
         * ExchangeException rather than filed. */
        if (method === "POST" || method === "PUT") {
          /* Off is a 404, before anything about the request is examined - the existence of a write
           * door is not leaked to a caller the hospital has not opened it for. */
          if (!inboundEnabled((wsqCfg && wsqCfg.fhir) || null)) return fhirJson(operationOutcome("error", "not-supported", "not found"), 404, request);
          const wAzW = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.EMR_TREAT);
          if (!wAzW.ok) return fhirJson(operationOutcome("error", "forbidden", "writing to the record needs emr.treat"), 403, request);
          /* D9: the inbound normaliser reads R4. An R4B or R5 body is refused (415), never read as R4. */
          if (fv.version !== "4.0" || fv.contentVersion !== "4.0") return r4Only("Writing to the record");
          const common = { ...fctx, body, config: (wsqCfg && wsqCfg.fhir) || null, sourceSystem: request.headers.get("X-Source-System") || "", ifMatch: request.headers.get("If-Match") || "", ifNoneExist: request.headers.get("If-None-Exist") || "", prefer: /return=minimal/i.test(request.headers.get("Prefer") || "") ? "minimal" : "representation" };
          const subjectRef = body && ((body.subject && body.subject.reference) || (body.patient && body.patient.reference) || "");
          const patientRef = (/(?:^|\/)Patient\/([^/?#]+)$/.exec(String(subjectRef || "")) || [])[1] || "";
          let r;
          if (method === "POST" && !fType) r = await ingestFhir(request, env, { ...common, mode: "bundle" });
          else if (method === "POST" && fType && !fId) {
            if (body && body.resourceType !== fType) return fhirJson(operationOutcome("error", "invalid", `body is ${body && body.resourceType}, URL says ${fType}`), 400, request);
            r = await ingestFhir(request, env, { ...common, mode: "create", targetType: fType, patientRef });
          } else if (method === "PUT" && fType && fId && !fOp) {
            if (body && body.resourceType !== fType) return fhirJson(operationOutcome("error", "invalid", `body is ${body && body.resourceType}, URL says ${fType}`), 400, request);
            r = await ingestFhir(request, env, { ...common, mode: "update", targetType: fType, targetId: fId, patientRef });
          } else {
            return fhirJson(operationOutcome("error", "not-supported", "supported writes: POST /fhir (Bundle), POST /fhir/{Type}, PUT /fhir/{Type}/{id}"), 405, request, { Allow: "GET, POST, PUT" });
          }
          const extra = {};
          const first = r.bundle && r.bundle.entry && r.bundle.entry.find((e) => e.response && e.response.location);
          if (r.ok && (r.status === 201 || r.status === 200) && first && (method === "PUT" || fType)) { extra.Location = first.response.location; if (first.response.etag) extra.ETag = first.response.etag; }
          return fhirJson(r.ok ? r.bundle : r.outcome, r.status, request, extra);
        }
        if (method !== "GET") {
          return fhirJson(operationOutcome("error", "not-supported", "method not supported on this path"), 405, request, { Allow: "GET, POST, PUT" });
        }
        /* The read grammar lives ONCE, in fhir-route.js, shared with the external SMART door, so both
         * doors answer the same path the same way. `orgId` is this API's transport parameter, not a
         * FHIR one; the dispatcher strips it before parsing and keeps it in the Bundle links. */
        const { obj, status } = await dispatchRead(request, env, parts.slice(2), url, { ...fctx, fhirVersion: fv.version }, request.headers.get("Prefer") || "");
        // D9: rendered in the requested version, or a 406 naming what is not.
        const a = answerInVersion(obj, status, fv.version, parts.slice(2));
        return fhirJson(a.obj, a.status, request, vHead);
      }
      if (sub === "transmit" && method === "POST") {
        const r = await queueTransmission(request, env, { ...deps, orderId: body.orderId, channel: body.channel, destination: body.destination, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transmit-send" && method === "POST") {
        /* The destination comes from org config and NEVER from the body: if a caller could name it,
         * anyone who can queue a prescription could post a patient's medicines to a host of their
         * choosing, and the audit would show a successful transmission. */
        const r = await sendQueued(request, env, { ...deps, transmissionId: body.transmissionId, endpoints: (wsqCfg && wsqCfg.transmitEndpoints) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transmit-outcome" && method === "POST") {
        const r = await recordOutcome(request, env, { ...deps, transmissionId: body.transmissionId, state: body.state, reference: body.reference, failureReason: body.failureReason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transmit-resolve" && method === "POST") {
        const r = await resolveTransmission(request, env, { ...deps, transmissionId: body.transmissionId, resolution: body.resolution, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "outbox" && method === "GET") {
        const r = await listTransmissions(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", outstandingOnly: url.searchParams.get("outstanding") === "1" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "risk-tools" && method === "GET") {
        const r = await listRiskTools(request, env, { ...deps, tools: (wsqCfg && wsqCfg.riskTools) || [] });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "assess" && method === "POST") {
        const r = await recordRiskAssessment(request, env, { ...deps, tools: (wsqCfg && wsqCfg.riskTools) || [], toolId: body.toolId, encounterId: body.encounterId, answers: body.answers, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "risk-action" && method === "POST") {
        const r = await completeRiskAction(request, env, { ...deps, assessmentId: body.assessmentId, action: body.action, note: body.note, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "risks" && method === "GET") {
        const r = await listRiskAssessments(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "templates" && method === "GET") {
        const r = await listTemplates(request, env, { ...deps, templates: (wsqCfg && wsqCfg.noteTemplates) || [] });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "note" && method === "POST") {
        // Templates are ORG content for the same reason order sets are.
        /* An OPD caller knows its TICKET, not its encounter, and the encounter id depends on whether
         * the ticket carries a GHIS episode. Deriving it here from the canonical
         * `encounterIdForTicket` keeps ONE formula: a client that computed it would be a second copy
         * that silently files notes under a non-existent encounter the day a ticket gains an
         * episode id. An explicit encounterId still wins, so the ward path is unchanged. */
        let noteEncounterId = body.encounterId;
        if (!noteEncounterId && body.ticketId) {
          const t = await Q.getTicket(env, String(body.ticketId));
          noteEncounterId = t ? encounterIdForTicket(t) : null;
        }
        const r = await writeTemplatedNote(request, env, { ...deps, templates: (wsqCfg && wsqCfg.noteTemplates) || [], templateId: body.templateId, encounterId: noteEncounterId, sections: body.sections, at: body.at, idempotencyKey: body.idempotencyKey || null, noteWriterOverride });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "note-submit" && method === "POST") {
        const r = await submitNote(request, env, { ...deps, noteId: body.noteId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "note-sign" && method === "POST") {
        const r = await signNote(request, env, { ...deps, noteId: body.noteId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "book-resource" && method === "POST") {
        const r = await bookResource(request, env, { ...deps, resources: (wsqCfg && wsqCfg.resources) || null, theatre: (wsqCfg && wsqCfg.theatre) || null, resourceId: body.resourceId, startAt: body.startAt, minutes: body.minutes, patientId: body.patientId, encounterId: body.encounterId, purpose: body.purpose, sessionOwnerId: body.sessionOwnerId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ---- Theatre sessions and utilisation (theatre.js); outpatient and diagnostic waits (access-times.js) ---- */
      if (sub === "theatre-session" && method === "POST") {
        const r = await createTheatreSession(request, env, { ...deps, resources: (wsqCfg && wsqCfg.resources) || null, theatreId: body.theatreId, startAt: body.startAt, minutes: body.minutes, ownerKind: body.ownerKind, ownerId: body.ownerId, ownerName: body.ownerName, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "theatre-session-release" && method === "POST") {
        const r = await releaseTheatreSession(request, env, { ...deps, sessionId: body.sessionId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "theatre-utilisation" && method === "GET") {
        const r = await theatreUtilisation(request, env, { ...deps, resources: (wsqCfg && wsqCfg.resources) || null, theatre: (wsqCfg && wsqCfg.theatre) || null, from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "", utcOffsetMinutes: wsqCfg && wsqCfg.utcOffsetMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "diagnostic-arrival" && method === "POST") {
        const r = await recordDiagnosticArrival(request, env, { ...deps, patientId: body.patientId || (body.mrn ? patientIdForMrn(body.mrn) : ""), service: body.service, setting: body.setting, arrivedAt: body.arrivedAt, appointmentAt: body.appointmentAt, serviceRequestId: body.serviceRequestId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "diagnostic-start" && method === "POST") {
        const r = await recordDiagnosticStart(request, env, { ...deps, visitId: body.visitId, startedAt: body.startedAt, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "access-times" && method === "GET") {
        const r = await accessTimes(request, env, { ...deps, from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "", utcOffsetMinutes: wsqCfg && wsqCfg.utcOffsetMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "resource-state" && method === "POST") {
        const r = await setBookingState(request, env, { ...deps, bookingId: body.bookingId, state: body.state, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "resource-schedule" && method === "GET") {
        const r = await resourceSchedule(request, env, { ...deps, resources: (wsqCfg && wsqCfg.resources) || null, resourceId: url.searchParams.get("resourceId") || "", from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "request-admission" && method === "POST") {
        const r = await requestAdmission(request, env, { ...deps, mrn: body.mrn, specialty: body.specialty, ward: body.ward, reason: body.reason, urgency: body.urgency, plannedFor: body.plannedFor, requestedAt: body.requestedAt, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "close-admission-request" && method === "POST") {
        const r = await closeAdmissionRequest(request, env, { ...deps, requestId: body.requestId, state: body.state, encounterId: body.encounterId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "waiting-list" && method === "GET") {
        const r = await admissionWaitingList(request, env, { ...deps, specialty: url.searchParams.get("specialty") || "", includeClosed: url.searchParams.get("includeClosed") === "1" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cda" && method === "GET") {
        const r = await cdaForEncounter(request, env, {
          ...deps, encounterId: url.searchParams.get("encounterId") || "",
          org: { name: (wOrg && wOrg.name) || "", oid: (wOrg && wOrg.code) || "" },
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "oru" && method === "GET") {
        const r = await oruForReport(request, env, { ...deps, reportId: url.searchParams.get("reportId") || "", sendingFacility: (wOrg && wOrg.code) || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "adt" && method === "GET") {
        const r = await adtForEncounter(request, env, {
          ...deps, encounterId: url.searchParams.get("encounterId") || "",
          event: url.searchParams.get("event") || "", sendingFacility: (wOrg && wOrg.code) || "",
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "read" && method === "POST") {
        const r = await recordRead(request, env, { ...deps, patientId: body.patientId, valueId: body.valueId, version: body.version, value: body.value, kind: body.kind, context: body.context, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "readers" && method === "GET") {
        const r = await readersToNotify(request, env, {
          ...deps, patientId: url.searchParams.get("patientId") || "", valueId: url.searchParams.get("valueId") || "",
          supersededVersion: url.searchParams.get("supersededVersion"), correctedAt: url.searchParams.get("correctedAt") || "",
          label: url.searchParams.get("label") || "", unit: url.searchParams.get("unit") || "",
          wasValue: url.searchParams.get("wasValue"), nowValue: url.searchParams.get("nowValue"),
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "claim" && method === "POST") {
        const r = await codeClaimForEncounter(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, codes: body.codes, now: body.now, invoiceId: body.invoiceId, payerId: body.payerId, policyNumber: body.policyNumber, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* Owner S4: the payer registry is this hospital's payer connectors, then wardsynq.payers. A registry
       * that could not be read refuses the claim action: falling back to "not configured" would record a
       * payer as absent when it was only unread. */
      const payersNow = async () => mergePayers(payersFromConnectors(await activeConnectors(deps.recordDeps.repository, mig.tenantId, "payer")), (wsqCfg && wsqCfg.payers) || null);
      const payersUnread = { ok: false, error: "payer_registry_unread", message: "This hospital's payer list could not be read, so nothing was done. Try again." };
      if (sub === "claim-state" && method === "POST") {
        let payers; try { payers = await payersNow(); } catch { return json(payersUnread, 502, request); }
        const r = await claimAction(request, env, { ...deps, claimId: body.claimId, action: body.action, reason: body.reason, codes: body.codes || null, now: body.now, submittedAmount: body.submittedAmount, approvedAmount: body.approvedAmount, deniedAmount: body.deniedAmount,
          payerId: body.payerId, policyNumber: body.policyNumber, payerReference: body.payerReference, paidAmount: body.paidAmount, disallowances: body.disallowances, shortPaymentReason: body.shortPaymentReason, amount: body.amount,
          overrideReason: body.overrideReason, text: body.text, receivedAt: body.receivedAt, documents: body.documents, denialCode: body.denialCode, rootCause: body.rootCause, rcm: rcmSettings(wsqCfg),
          payers, fetchImpl: env && typeof env.WSQ_TPA_FETCH === "function" ? env.WSQ_TPA_FETCH : null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* rcm-claims-ops (functions/_wardsynq/claims-ops.js): the claim checklist and coding candidates, payer queries and
       * enhancements on a pre-authorisation, the evidence pack, and the claims desk's lists. Payers are read as for claims. */
      if ((sub === "claim-checks" || sub === "rcm-worklists" || sub === "claim-evidence" || sub === "preauth-event") && (method === "GET" || method === "POST")) {
        let payers; try { payers = await payersNow(); } catch { return json(payersUnread, 502, request); }
        const q = (k) => url.searchParams.get(k) || "";
        const r = sub === "claim-checks" && method === "GET" ? await claimChecks(request, env, { ...deps, patientId: q("patientId"), encounterId: q("encounterId"), payers, rcm: rcmSettings(wsqCfg) })
          : sub === "rcm-worklists" && method === "GET" ? await rcmWorklists(request, env, { ...deps, payers, rcm: rcmSettings(wsqCfg), from: q("from"), to: q("to") })
          : sub === "claim-evidence" && method === "GET" ? await claimEvidence(request, env, { ...deps, claimId: q("claimId"), payers })
          : sub === "claim-evidence" ? await saveClaimEvidence(request, env, { ...deps, claimId: body.claimId, text: body.text, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null })
          : sub === "preauth-event" && method === "POST" ? await preAuthEvent(request, env, { ...deps, preAuthId: body.preAuthId, action: body.action, text: body.text, receivedAt: body.receivedAt, answer: body.answer, queryId: body.queryId,
            requestedAmount: body.requestedAmount, reason: body.reason, enhancementId: body.enhancementId, state: body.state, approvedAmount: body.approvedAmount, note: body.note, decidedAt: body.decidedAt, payers, idempotencyKey: body.idempotencyKey || null })
          : { ok: false, status: 404, error: "not_found" };
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* R3-5 cashless desk (claims-ops.js cashlessStays): open stays on an insurer, TPA or scheme payer whose pre-authorisation
       * needs action. The running bill of a stay with no bill yet is charge capture against the price list, read once. */
      if (sub === "cashless-stays" && method === "GET") {
        let payers; try { payers = await payersNow(); } catch { return json(payersUnread, 502, request); }
        let tf = null;
        const chargesFor = async (patientId, encounterId) => {
          if (!tf) tf = await wsqTariff(env, wOrgId, wsqCfg);
          return tf.error ? null : chargesForPatient(request, env, { ...deps, patientId, encounterId, tariff: tf.table });
        };
        const r = await cashlessStays(request, env, { ...deps, payers, chargesFor });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "preauth" && method === "POST") {
        let payers; try { payers = await payersNow(); } catch { return json(payersUnread, 502, request); }
        const r = await recordPreAuth(request, env, { ...deps, patientId: body.patientId, treatment: body.treatment, state: body.state, scheme: body.scheme, reason: body.reason, decidedAt: body.decidedAt, invoiceId: body.invoiceId, authorizedAmount: body.authorizedAmount, idempotencyKey: body.idempotencyKey || null,
          payerId: body.payerId, requestedAmount: body.requestedAmount, policyNumber: body.policyNumber, codes: body.codes, validUntil: body.validUntil, payers, fetchImpl: env && typeof env.WSQ_TPA_FETCH === "function" ? env.WSQ_TPA_FETCH : null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if ((sub === "nhcx-eligibility" || sub === "hcx-status") && method === "POST") {
        let payers; try { payers = await payersNow(); } catch { return json(payersUnread, 502, request); }
        const fetchImpl = env && typeof env.WSQ_TPA_FETCH === "function" ? env.WSQ_TPA_FETCH : null;
        const r = sub === "nhcx-eligibility"
          ? await checkEligibility(request, env, { ...deps, patientId: body.patientId, payerId: body.payerId, policyNumber: body.policyNumber, purpose: body.purpose, payers, fetchImpl })
          : await requestStatus(request, env, { ...deps, recordKind: body.recordKind, recordId: body.recordId, payers, fetchImpl });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "claim-estimate" && method === "POST") {
        const tf = await wsqTariff(env, wOrgId, wsqCfg);
        if (tf.error) return json({ ok: false, error: "price_list_unreadable", detail: tf.error }, 502, request);
        const r = await raiseEstimate(request, env, { ...deps, patientId: body.patientId, lines: body.lines, payerId: body.payerId, tariff: tf.table, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "claims" && method === "GET") {
        let payers; try { payers = await payersNow(); } catch { return json(payersUnread, 502, request); }
        const r = await claimsForPatient(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", payers, gst: readGstSettings(wsqCfg) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "upcoding" && method === "GET") {
        const r = await upcodingList(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "roi-request" && method === "POST") {
        const r = await requestRelease(request, env, { ...deps, patientId: body.patientId, requester: body.requester, purpose: body.purpose, authorizationBasis: body.authorizationBasis, scope: body.scope, recipient: body.recipient, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "roi-authorize" && method === "POST") {
        const r = await authorizeRelease(request, env, { ...deps, roiId: body.roiId, authorizationBasis: body.authorizationBasis, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "roi-deny" && method === "POST") {
        const r = await denyRelease(request, env, { ...deps, roiId: body.roiId, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "roi-cancel" && method === "POST") {
        const r = await cancelRelease(request, env, { ...deps, roiId: body.roiId, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "roi-fulfill" && method === "POST") {
        const r = await fulfillRelease(request, env, { ...deps, roiId: body.roiId, deliveredStatus: body.deliveredStatus, resourceCounts: body.resourceCounts, note: body.note, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "roi" && method === "GET") {
        const r = await readRoi(request, env, { ...deps, roiId: url.searchParams.get("roiId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "roi-requests" && method === "GET") {
        const r = await roiRequestsForPatient(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "id-match" && method === "POST") {
        const r = await possibleDuplicates(request, env, {
          ...deps, name: body.name, dob: body.dob, sex: body.sex, mrn: body.mrn,
          identifiers: body.identifiers, patientId: body.patientId, limit: body.limit,
          thresholds: (wsqCfg && wsqCfg.mpiThresholds) || null,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "stock-move" && method === "POST") {
        const r = await recordMovement(request, env, { ...deps, kind: body.kind, code: body.code, display: body.display, quantity: body.quantity, location: labStockOnly ? LAB_STOCK_LOCATION : body.location, batch: body.batch, expiry: body.expiry, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null,
          receivedFrom: body.receivedFrom, documentNo: body.documentNo, purchase: body.purchase, controlled: isControlled(body.display, body.code), witnessId: body.witnessId, witnessCheck, destruction: body.destruction,
          supplierAddress: body.supplierAddress, supplierLicenceNo: body.supplierLicenceNo, manufacturer: body.manufacturer, toInstitution: body.toInstitution, transferKind: body.transferKind, controllerApprovalRef: body.controllerApprovalRef, revisedEstimateRef: body.revisedEstimateRef,
          estimateCheck: deps.rmiApplies(body.display, body.code) ? (move) => estimateRefusal(request, env, { ...deps, cfg: wsqCfg }, move) : null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "stock" && method === "GET") {
        const r = await stockLevels(request, env, { ...deps, location: labStockOnly ? LAB_STOCK_LOCATION : (url.searchParams.get("location") || ""), noDispenses: labStockOnly || url.searchParams.get("location") === LAB_STOCK_LOCATION, reorderLevels: (wsqCfg && wsqCfg.reorderLevels) || null, nearExpiryDays: (wsqCfg && wsqCfg.nearExpiryDays) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "stock-fefo" && method === "GET") {
        const r = await stockFefo(request, env, { ...deps, code: url.searchParams.get("code") || "", unit: url.searchParams.get("unit") || "", quantity: url.searchParams.get("quantity") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "stock-reconcile" && method === "POST") {
        const r = await reconcileCount(request, env, { ...deps, code: body.code, location: body.location, unit: body.unit, counted: body.counted, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null,
          controlled: isControlled(body.code, body.code), witnessId: body.witnessId, witnessCheck });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "charges" && method === "GET") {
        const tf = await wsqTariff(env, wOrgId, wsqCfg);
        if (tf.error) return json({ ok: false, error: "price_list_unreadable", detail: tf.error }, 502, request);
        const r = await chargesForPatient(request, env, {
          ...deps, patientId: url.searchParams.get("patientId") || "",
          encounterId: url.searchParams.get("encounterId") || "",
          tariff: tf.table,
        });
        /* "Not billed yet" means NOT ON A BILL (retest 2026-09-16): after the invoice was raised and paid, Specimen
         * collection 60 was still listed here, because this list never looked at the invoices. Items already on a
         * live invoice are taken off; if the invoices cannot be read the list stays whole and says so. */
        if (r.ok && Array.isArray(r.priced)) {
          const invs = await invoicesForPatient(request, env, { ...deps, patientId: r.patientId });
          if (invs.ok) {
            const onBill = new Set();
            for (const i of invs.invoices) if (i.status !== "void") for (const l of i.lines || []) if (l.sourceType && l.sourceId) onBill.add(`${l.sourceType}:${l.sourceId}`);
            const before = r.priced.length;
            r.priced = unbilledItems(r.priced, invs.invoices);   // BILL-07: a bed day billed for fewer hours keeps the rest
            r.unpriced = (r.unpriced || []).filter((it) => !(it.sourceType && it.sourceId && onBill.has(`${it.sourceType}:${it.sourceId}`)));
            r.alreadyInvoiced = before - r.priced.length;
            r.total = Math.round(r.priced.reduce((n, it) => n + (Number(it.line) || 0), 0) * 100) / 100;
          } else {
            r.unreadable = [...(r.unreadable || []), "Invoice"];
            r.unreadableWarning = "Could not read this patient's invoices, so items listed here may already be on a bill.";
          }
        }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice" && method === "POST") {
        /* BNSS 2023 s.397: first aid and medical treatment of a victim of BNS ss.64-68, 70, 71, 124(1) or POCSO ss.4, 6,
         * 8, 10 is "free of cost" (legal review D.4.2), and BNS s.200 punishes the person in charge. While such a
         * medico-legal case is open for the patient, no invoice is raised. A register that cannot be read refuses too. */
        if (String(body.patientId || "").trim()) {
          const mlcCases = await listRegisterEntries({ ...deps, actor: { id: actor.id }, kind: "mlc", patientId: String(body.patientId).trim() });
          if (!mlcCases.ok) return json({ ok: false, error: "mlc_register_unreadable", message: "Whether treatment must be free of cost (BNSS s.397) could not be checked, so no invoice was raised.", written: 0 }, 502, request);
          const free = mlcCases.entries.find((e) => e.fields && e.fields.status === "open" && FREE_TREATMENT.includes(e.fields.category));
          if (free) return json({ ok: false, error: "free_treatment_bnss_397", serial: free.serial, message: "BNSS s.397: this patient's medico-legal case requires first aid and medical treatment free of cost, so no invoice is raised.", written: 0 }, 409, request);
        }
        const tf = await wsqTariff(env, wOrgId, wsqCfg);
        if (tf.error) return json({ ok: false, error: "price_list_unreadable", detail: tf.error, written: 0 }, 502, request);
        const r = await raiseInvoice(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, tariff: tf.table, region: (wOrg && wOrg.region) || "IN", gstin: (wOrg && wOrg.regionProfile && wOrg.regionProfile.gstin) || "", gst: readGstSettings(wsqCfg), payersNow, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice" && method === "GET") {
        const r = await readInvoice(request, env, { ...deps, invoiceId: url.searchParams.get("invoiceId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoices" && method === "GET") {
        const r = await invoicesForPatient(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-discount" && method === "POST") {
        const r = await postDiscount(request, env, { ...deps, invoiceId: body.invoiceId, amount: body.amount, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-deposit" && method === "POST") {
        const r = await postDeposit(request, env, { ...deps, invoiceId: body.invoiceId, amount: body.amount, reference: body.reference, at: body.at,
          /* HOW the money was taken, and what this hospital is set up to take. The methods are ORG
           * content like the formulary: a caller who could supply them could accept a method the
           * hospital never configured, against a bank nobody can reconcile. */
          method: body.method, paymentDetails: body.paymentDetails || body.details || null,
          paymentMethods: (wsqCfg && wsqCfg.payment) || null,
          idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-payment-link" && method === "POST") {
        const r = await createPaymentLink(request, env, { ...deps, invoiceId: body.invoiceId, fetchImpl: typeof env.WSQ_PAY_FETCH === "function" ? env.WSQ_PAY_FETCH : undefined });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "payment-requests" && method === "GET") {
        const r = await listPaymentRequests(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-payment" && method === "POST") {
        const r = await postPayment(request, env, { ...deps, invoiceId: body.invoiceId, amount: body.amount, reference: body.reference, at: body.at,
          /* HOW the money was taken, and what this hospital is set up to take. The methods are ORG
           * content like the formulary: a caller who could supply them could accept a method the
           * hospital never configured, against a bank nobody can reconcile. */
          method: body.method, paymentDetails: body.paymentDetails || body.details || null,
          paymentMethods: (wsqCfg && wsqCfg.payment) || null,
          idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-refund" && method === "POST") {
        const r = await postRefund(request, env, { ...deps, invoiceId: body.invoiceId, amount: body.amount, reason: body.reason, reference: body.reference, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-adjustment" && method === "POST") {
        const r = await postAdjustment(request, env, { ...deps, invoiceId: body.invoiceId, amount: body.amount, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-writeoff" && method === "POST") {
        const r = await postWriteOff(request, env, { ...deps, invoiceId: body.invoiceId, amount: body.amount, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "invoice-void" && method === "POST") {
        const r = await voidInvoiceRoute(request, env, { ...deps, invoiceId: body.invoiceId, reason: body.reason, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* gap-claims-gst-2: package billing (functions/_wardsynq/packages.js). The split and the pack read the stay's
       * charges through the same capture and price list the bill uses. */
      if (sub === "packages" && method === "GET") {
        const r = await listPackages(request, env, deps);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "package-versions" && method === "GET") {
        const r = await packageVersions(request, env, { ...deps, id: url.searchParams.get("id") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "package-save" && method === "POST") {
        const r = await savePackage(request, env, { ...deps, id: body.id, expectedVersion: body.expectedVersion, active: body.active, reason: body.reason,
          scheme: body.scheme, schemeName: body.schemeName, code: body.code, name: body.name, rate: body.rate, expectedLosDays: body.expectedLosDays,
          preAuthRequired: body.preAuthRequired, inclusions: body.inclusions, exclusions: body.exclusions, preAuthDocuments: body.preAuthDocuments, claimDocuments: body.claimDocuments,
          roomRatePerDay: body.roomRatePerDay, roomRateSource: body.roomRateSource, priceIncludesGst: body.priceIncludesGst });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "stay-package" && method === "POST") {
        const r = await setStayPackage(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, packageId: body.packageId, preAuthId: body.preAuthId,
          beneficiaryId: body.beneficiaryId, reason: body.reason, remove: body.remove === true, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if ((sub === "stay-packages" || sub === "package-pack") && method === "GET") {
        const tf = await wsqTariff(env, wOrgId, wsqCfg);
        const patientId = url.searchParams.get("patientId") || "";
        // An unreadable price list leaves the split unknown (false), never shown as nothing billed on top.
        const chargesFor = tf.error ? () => Promise.resolve(null) : (encounterId) => chargesForPatient(request, env, { ...deps, patientId, encounterId, tariff: tf.table });
        const r = sub === "stay-packages"
          ? await stayPackages(request, env, { ...deps, patientId, chargesFor, tariff: tf.table })
          : await packagePack(request, env, { ...deps, patientId, encounterId: url.searchParams.get("encounterId") || "", chargesFor, tariff: tf.table });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* gap-claims-gst B: credit and debit notes, B2B buyer details, and the IRN (functions/_wardsynq/invoice.js, einvoice.js). */
      if ((sub === "invoice-credit-note" || sub === "invoice-debit-note") && method === "POST") {
        const r = await postNoteRoute(request, env, { ...deps, kind: sub === "invoice-credit-note" ? "credit_note" : "debit_note", invoiceId: body.invoiceId, reason: body.reason, lines: body.lines, at: body.at, idempotencyKey: body.idempotencyKey || null,
          gstTreatment: body.gstTreatment, gstConfirmation: body.gstConfirmation });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* gst-parties: who settles a stay, and who settles a bill. The payer's contract decides the GST recipient. */
      if ((sub === "invoice-parties" || sub === "stay-payer") && method === "POST") {
        let payers; try { payers = await payersNow(); } catch { return json({ ...payersUnread, written: 0 }, 502, request); }
        const r = sub === "invoice-parties"
          ? await setPartiesRoute(request, env, { ...deps, invoiceId: body.invoiceId, payerRef: body.payerRef, payers, at: body.at, idempotencyKey: body.idempotencyKey || null, gst: readGstSettings(wsqCfg) })
          : await setStayPayer(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, payerRef: body.payerRef, policyNumber: body.policyNumber, reason: body.reason,
            expectedVersion: body.expectedVersion, payers, gst: readGstSettings(wsqCfg), idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "einvoice-status" && method === "GET") {
        const r = await einvoiceStatus(request, env, { ...deps, gst: readGstSettings(wsqCfg) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if ((sub === "invoice-irn" || sub === "invoice-irn-cancel") && method === "POST") {
        const ectx = { ...deps, gst: readGstSettings(wsqCfg), invoiceId: body.invoiceId, noteNumber: body.noteNumber, idempotencyKey: body.idempotencyKey || null, fetchImpl: typeof env.WSQ_EINV_FETCH === "function" ? env.WSQ_EINV_FETCH : undefined };
        const r = sub === "invoice-irn" ? await generateIrnRoute(request, env, ectx) : await cancelIrnRoute(request, env, { ...ectx, reasonCode: body.reasonCode, remark: body.remark });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "backup" && method === "GET") {
        const r = await exportPage(request, env, { ...deps, since: url.searchParams.get("since"), limit: url.searchParams.get("limit") });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "backup" && method === "POST") {
        const r = await recordBackupRun(request, env, { ...deps, throughSeq: body.throughSeq, rows: body.rows, location: body.location, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "backup-status" && method === "GET") {
        const r = await backupStatus(request, env, { ...deps, rpoMinutes: (wsqCfg && wsqCfg.rpoMinutes) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "security-report" && method === "GET") {
        const orgEvents = await ORG.orgAuditEvents(env, wOrgId).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) }));
        /* P2.17: who was assigned where, for the out-of-assignment check. Each source that fails is
         * handed in as an error so the section says so rather than reading silence as clean. */
        const rDays = Math.max(1, Math.min(90, Number(url.searchParams.get("days")) || 7));
        /* Rota rows are keyed by the HOSPITAL's local date, not UTC: between midnight and 05:30 IST the UTC date is
         * still yesterday, so a UTC window missed tonight's shifts and flagged the rostered staff. One day of margin
         * each side; the intervals are matched by time, so an extra day's rows cannot clear a read. */
        const rTo = new Date(Date.now() + 86400000).toISOString().slice(0, 10), rFrom = new Date(Date.now() - (rDays + 1) * 86400000).toISOString().slice(0, 10);
        const [members, roster] = await Promise.all([
          ORG.listMembers(env, wOrgId).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) })),
          ROSTER.assignmentsBetween(env, wOrgId, rFrom, rTo).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) })),
        ]);
        const assignmentSources = { members, roster, utcOffsetMinutes: wsqCfg && wsqCfg.utcOffsetMinutes != null ? wsqCfg.utcOffsetMinutes : 330 };
        const r = await securityReport(request, env, { ...deps, orgEvents, assignmentSources, viewerId: actor.id, days: url.searchParams.get("days"), rpoMinutes: (wsqCfg && wsqCfg.rpoMinutes) || null,
          auditRetentionYears: wsqCfg ? wsqCfg.auditRetentionYears : null, region: (wOrg && wOrg.region) || "IN", readLogRetentionDays: wsqCfg ? wsqCfg.readLogRetentionDays : null,
          anchorStores: anchorStoresFor(env), orgAuditChain: orgAuditChain(env, wOrgId),
          /* G11: one person across sign-in methods. Access ids are "cfa:" + the same hash identify() makes. */
          readerDirectory: { accountEmail: (id) => ORG.accountEmail(env, id), accessIdOf: async (email) => "cfa:" + (await sha256hex(String(email).toLowerCase())) },
          viewerIsOwner: isOwnerOfOrg(wOrg, actor.id) || !!actor.isOwner });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* LT-37: WHO an audit row's actor id is, for the audit screen. The record stores the id an audit follows
       * ("fb:<uid>", "cfa:<hash>", a staff sign-in ID, "system:..."); a person reading the list needs the staff
       * member. Resolved only against THIS hospital's members (an account through its sign-in email): an id
       * that is nobody here comes back unnamed, never looked up anywhere else. A mobile-number sign-in ID is not
       * a name and is never returned as one. staff.admin only, like the rest of the audit review. */
      if (sub === "actor-names" && method === "GET") {
        const ids = idsParam(url.searchParams.get("ids"), 100);
        const found = await membersForIds(await ORG.listMembers(env, wOrgId), ids.filter((id) => id.indexOf("system:") !== 0), staffDirectory(env, wOrgId));
        const notALabel = (s) => /^\+?[\d\s().-]{7,}$/.test(String(s || "")) || /^(fb|cfa|ghis):/.test(String(s || ""));
        const names = {};
        for (const id of ids) {
          if (id.indexOf("system:") === 0) { names[id] = { system: true }; continue; }
          const m = found.get(id);
          // The name the hospital recorded first; the audit screen (staff.admin) may still read a sign-in email.
          const label = m ? (staffIdentity(m).name || [m.email, m.identity].find((v) => v && !notALabel(v)) || null) : null;
          // LT-35: with the employee id, as the chart names staff (staff-identity.js); never an account id or a mobile.
          names[id] = m ? { name: label, employeeId: staffIdentity(m).employeeId, role: m.role || null } : { name: null, employeeId: null, role: null };
        }
        return json({ ok: true, names }, 200, request);
      }
      /* Owner 2026-09-16: WHO GAVE THE DRUG, WHO ASKED FOR IT, on every chart screen. The same lookup as actor-names
       * (functions/_wardsynq/staff-identity.js), for anyone who may read the chart or the orders, samples and units a
       * pharmacist, laboratory or blood bank works from, and only the three fields a clinical reader needs: name,
       * employee id, role. Never an email, a mobile number or another hospital's staff. One request per screen and
       * one audit row for it, written before the answer. */
      if (sub === "staff-identities" && method === "GET") {
        const ids = idsParam(url.searchParams.get("ids"), 200);
        let found;
        try { found = await membersForIds(await ORG.listMembers(env, wOrgId), ids.filter((id) => id.indexOf("system:") !== 0), staffDirectory(env, wOrgId)); }
        catch { return json({ ok: false, error: "staff_read_failed", message: "Staff identities could not be read. Do not read this as nobody." }, 502, request); }
        const identities = {};
        let resolved = 0;
        for (const id of ids) {
          identities[id] = id.indexOf("system:") === 0 ? { system: true } : staffIdentity(found.get(id));
          if (identities[id] && !identities[id].system) resolved++;
        }
        try {
          await deps.recordDeps.repository.auditOnly(mig.tenantId, { ts: new Date().toISOString(), actor: actor.id, connectorId: "wardsynq", action: "staff.identity.read",
            resourceCounts: null, scope: { purpose: "chart-actor-names", asked: ids.length, resolved }, patientRefHash: null, outcome: "ok" });
        } catch {
          return json({ ok: false, error: "audit_write_failed", message: "Staff identities were read but could not be recorded in the audit trail, so they are not shown. Try again." }, 502, request);
        }
        return json({ ok: true, identities }, 200, request);
      }
      if (sub === "audit-rows" && method === "GET") {
        const r = await auditRowsForReview(request, env, { ...deps, ids: url.searchParams.get("ids") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "system-health" && method === "GET") {
        const r = await systemHealthReport({
          repository: deps.recordDeps.repository, tenantId: mig.tenantId, env, maik: (wsqCfg && wsqCfg.maik) || null, rpoMinutes: (wsqCfg && wsqCfg.rpoMinutes) || null,
          // LT-34: MaiK is probed over the same transport maik-ask uses.
          fetchImpl: env && typeof env.WSQ_MAIK_FETCH === "function" ? env.WSQ_MAIK_FETCH : undefined,
          anchorStores: anchorStoresFor(env), orgAuditChain: orgAuditChain(env, wOrgId),
          orgProbe: () => ORG.getOrg(env, wOrgId),
          documentProbe: async () => { const d = await documentStorageProbe(env); return { ...d, checkedAt: d.state !== "not_configured" && docProbeCache ? new Date(docProbeCache.at).toISOString() : null }; },
          lastTick: async () => { if (!env.MAIK_KV) return undefined; const v = await env.MAIK_KV.get(tickLogKey(mig.tenantId)); return v ? JSON.parse(v) : null; },
          lastBackupRun: async () => { if (!env.MAIK_KV) return undefined; const v = await env.MAIK_KV.get(backupLogKey(mig.tenantId)); return v ? JSON.parse(v) : null; },
          backupDestination: async () => (await activeConnectors(deps.recordDeps.repository, mig.tenantId, "backup"))[0] || null,
        });
        return json(r, 200, request);
      }
      if (sub === "security-review" && method === "POST") {
        const orgEvents = body.subjectKind === "privileged-action"
          ? await ORG.orgAuditEvents(env, wOrgId).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) }))
          : null;
        const r = await recordSecurityReview(request, env, { ...deps, orgEvents, viewerId: actor.id, subjectKind: body.subjectKind, subjectId: body.subjectId, decision: body.decision, note: body.note, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "restore-test" && method === "POST") {
        const r = await recordRestoreTest(request, env, { ...deps, restoredWhat: body.restoredWhat, outcome: body.outcome, at: body.at, performedBy: body.performedBy, note: body.note, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "audit-anchor-acknowledge" && method === "POST") {
        /* P2.17. Acknowledging a legitimate restore restarts the anchor log, so it is the hospital
         * owner's act, not any administrator's. Ownership is decided the way memberChangeRefusal
         * decides it: the authorizeOrg answer's owner short-circuit, which is exactly what
         * isOwnerOfOrg names (both checked: the short-circuit is the live decision, the predicate
         * is the readable one). A StewardMD platform owner (actor.isOwner, as elsewhere in this
         * router) may stand in for the owner. Everyone else, including hr and admin members who
         * passed the staff.admin gate above, is refused here, fail closed. */
        const ownsHospital = isOwnerOfOrg(wOrg, actor.id) || !!(wAz && wAz.owner);
        if (!ownsHospital && !actor.isOwner) {
          return json({ ok: false, error: "not_hospital_owner",
            message: "Only the owner of this hospital can acknowledge a legitimate restore of the audit trail. Tell the information governance lead." }, 403, request);
        }
        const reason = String((body && body.reason) || "").trim();
        const incidentRef = String((body && body.incidentRef) || "").trim();
        if (reason.length < 20 || !incidentRef) {
          return json({ ok: false, error: "reason_required",
            message: "Give a reason of at least 20 characters saying why the database was restored, and the incident reference it was recorded under." }, 422, request);
        }
        /* G12: the hospital event log's chain is acknowledged the same way, under its own chain id. */
        const eventLog = body && body.chain === "event-log";
        const ackChain = eventLog ? orgAuditChain(env, wOrgId) : null;
        const r = await acknowledgeAnchorBreak(eventLog ? ackChain : deps.recordDeps.repository, eventLog ? ackChain.chainId : mig.tenantId, anchorStoresFor(env),
          { by: actor.email || actor.id, reason, incidentRef, nowIso: new Date().toISOString() });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "advisory-check" && method === "POST") {
        const r = await checkAdvisories(request, env, { ...deps, advisories: body.advisories, now: body.now });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "protocol-context" && method === "GET") {
        const r = await protocolContext(request, env, { ...deps, serviceRequestId: url.searchParams.get("serviceRequestId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "protocol-set" && method === "POST") {
        const r = await recordProtocol(request, env, { ...deps, serviceRequestId: body.serviceRequestId, protocol: body.protocol, contrast: body.contrast === true, contrastReason: body.contrastReason, notes: body.notes, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "analytics-extract" && method === "GET") {
        const r = await analyticsExtract(request, env, { ...deps, from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "", minCell: url.searchParams.get("minCell") });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-messages" && method === "GET") {
        const r = await messageWorklist(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-reply" && method === "POST") {
        const r = await replyToMessage(request, env, { ...deps, messageId: body.messageId, reply: body.reply });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-enrol" && method === "POST") {
        const r = await enrolPatient(request, env, { ...deps, patientId: body.patientId, issuedTo: body.issuedTo, identifiedBy: body.identifiedBy, proxy: body.proxy || null, config: (wsqCfg && wsqCfg.patientAccess) || null,
          dpdp: wsqCfg && wsqCfg.dpdp, parentVerification: body.parentVerification || null, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-grants" && method === "GET") {
        const r = await listGrants(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", config: (wsqCfg && wsqCfg.patientAccess) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-revoke" && method === "POST") {
        const r = await revokeAccess(request, env, { ...deps, grantId: body.grantId, reason: body.reason, config: (wsqCfg && wsqCfg.patientAccess) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-copy" && method === "GET") {
        const r = await patientCopy(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", neverRelease: (wsqCfg && wsqCfg.neverRelease) || null });
        if (r.ok) r.print = wsqPrintSettings(wOrg);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-release" && method === "POST") {
        const r = await releaseToPatient(request, env, { ...deps, patientId: body.patientId, givenTo: body.givenTo, dischargeScope: body.dischargeScope, at: body.at, neverRelease: (wsqCfg && wsqCfg.neverRelease) || null, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "news2" && method === "GET") {
        const r = await news2ForPatient(request, env, {
          ...deps, patientId: url.searchParams.get("patientId") || "",
          // Scale 2 is a PRESCRIPTION. It is taken from the caller stating it and never inferred.
          scale: url.searchParams.get("scale") || "",
          escalation: (wsqCfg && wsqCfg.criticalEscalation) || null,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "icu-record" && method === "POST") {
        const r = await recordIcu(request, env, { ...deps, kind: body.kind, patientId: body.patientId, encounterId: body.encounterId, at: body.at, values: body.values, idempotencyKey: body.idempotencyKey || null });
        // A blood gas carries a lactate, which the sepsis screen reads.
        if (r && r.ok && body.kind === "abg") r.deterioration = await wsqDeteriorationCheck(env, wOrg, mig, deps, body.patientId);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "icu" && method === "GET") {
        const r = await icuChart(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "flowsheet" && method === "GET") {
        const r = await flowsheet(request, env, {
          ...deps, patientId: url.searchParams.get("patientId") || "",
          from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "", hours: url.searchParams.get("hours") || "",
          rows: (wsqCfg && wsqCfg.flowsheetRows) || null,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "timeline" && method === "GET") {
        const r = await patientTimeline(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        const masked = await mtpNameMask(deps, can(wAz.role, CAPS.REGISTER_MTP), sub, r);
        return json(masked, masked.ok ? 200 : (masked.status || 502), request);
      }
      if (sub === "wound" && method === "POST") {
        const r = await chartWound(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, site: body.site, kind: body.kind, stage: body.stage, origin: body.origin, lengthCm: body.lengthCm, widthCm: body.widthCm, depthCm: body.depthCm, tissue: body.tissue, exudate: body.exudate, infectionSigns: body.infectionSigns, dressing: body.dressing, note: body.note, assessedAt: body.assessedAt, photo: body.photo, image: body.image, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "wounds" && method === "GET") {
        const r = await listWounds(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* P2.3 SURVEILLANCE. Computed on read from the same modules the chart uses; writes nothing and pages
       * nobody. A patient whose signals could not be computed is listed with that failure, never as "no signals". */
      if (sub === "surveillance" && method === "GET") {
        const roster = await listWard(request, env, { ...deps, ward: url.searchParams.get("ward") || "" });
        if (!roster || !roster.ok) return json(roster || { ok: false, error: "ward_unavailable" }, (roster && roster.status) || 502, request);
        const CAP = 60, patients = (roster.patients || []).slice(0, CAP);
        const rows = await Promise.all(patients.map(async (p) => {
          const r = await patientSurveillance(request, env, { ...deps, patientId: p.patientId, encounterId: p.encounterId, schedule: wsqSchedule(wsqCfg), rulePack: getRulePack() }).catch((e) => ({ ok: false, error: "failed", detail: String((e && e.message) || e).slice(0, 200) }));
          return r && r.ok
            ? { patientId: p.patientId, encounterId: p.encounterId, patient: p, signals: r.signals, notEvaluated: r.notEvaluated, ...(r.acknowledgementsUnread ? { acknowledgementsUnread: true } : {}) }
            : { patientId: p.patientId, encounterId: p.encounterId, patient: p, signals: null, notEvaluated: [], failed: (r && (r.detail || r.error)) || "could not be computed" };
        }));
        rows.sort((a, b) => (b.failed ? 1 : 0) - (a.failed ? 1 : 0) || ((b.signals || []).length - (a.signals || []).length));
        return json({ ok: true, rows, rules: SURVEILLANCE_RULES, notBuilt: SURVEILLANCE_NOT_BUILT, computedAt: new Date().toISOString(),
          partial: (roster.patients || []).length > CAP, ...((roster.patients || []).length > CAP ? { partialWarning: `Only the first ${CAP} patients on this ward are shown.` } : {}),
          monitoring: "Signals are computed from the record and shown. Nothing has been paged and no order has been changed." }, 200, request);
      }
      if (sub === "pathways" && method === "GET") {
        const all = await PATHWAYS.listAll(env, wOrgId);
        return json({ ok: true, pathways: all.published }, 200, request);
      }
      if (sub === "pathway-progress" && method === "GET") {
        const all = await PATHWAYS.listAll(env, wOrgId);
        const r = await pathwayProgress(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", retiredKeys: all.retired });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pathway-enrol" && method === "POST") {
        // The definition is read from the store by key and version, never taken from the request body.
        const [pathway, all] = await Promise.all([PATHWAYS.publishedVersion(env, wOrgId, body.pathwayKey, body.pathwayVersion), PATHWAYS.listAll(env, wOrgId)]);
        const r = await enrolOnPathway(request, env, { ...deps, pathway, retired: all.retired.has(`${body.pathwayKey}@${Number(body.pathwayVersion)}`), patientId: body.patientId, encounterId: body.encounterId, idempotencyKey: body.idempotencyKey || null });
        if (r.ok && r.written) await Q.qAudit(env, { hospitalId: wOrgId, ticketId: "", actor: actor.id, action: "pathways:enrolled", meta: `${body.pathwayKey} v${Number(body.pathwayVersion)} ${r.enrolmentId}` });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pathway-override" && method === "POST") {
        const r = await overridePathwayStep(request, env, { ...deps, patientId: body.patientId, enrolmentId: body.enrolmentId, stepKey: body.stepKey, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        if (r.ok && r.written) await Q.qAudit(env, { hospitalId: wOrgId, ticketId: "", actor: actor.id, action: "pathways:step_overridden", meta: String(r.overrideId) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "specialty" && method === "GET") {
        /* P2.11: the hospital's specialty registry resolved against what it actually has configured. */
        const registry = (wsqCfg && wsqCfg.specialties) || [];
        if (!Array.isArray(registry) || !registry.length) return json({ ok: true, configured: false, specialty: null }, 200, request);
        const [sets, tpl, tools, all] = await Promise.all([
          listOrderSets(request, env, { ...deps, sets: (wsqCfg && wsqCfg.orderSets) || [] }),
          listTemplates(request, env, { ...deps, templates: (wsqCfg && wsqCfg.noteTemplates) || [] }),
          listRiskTools(request, env, { ...deps, tools: (wsqCfg && wsqCfg.riskTools) || [] }),
          PATHWAYS.listAll(env, wOrgId),
        ]);
        const latest = {};
        for (const p of all.published) if (p.status !== "retired" && !latest[p.key]) latest[p.key] = p;
        const specialty = resolveSpecialty(registry, { class: url.searchParams.get("class") || "", specialty: url.searchParams.get("specialty") || "" },
          { orderSets: (sets && sets.sets) || [], templates: (tpl && tpl.templates) || [], calculators: (tools && tools.tools) || [], pathways: Object.values(latest) });
        return json({ ok: true, configured: true, specialty }, 200, request);
      }
      if (sub === "surveillance-ack" && method === "POST") {
        const r = await acknowledgeSignal(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, signalId: body.signalId, note: body.note, schedule: wsqSchedule(wsqCfg), idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "maik-ask" && method === "POST") {
        /* P2.2 copilot tasks carry the deterministic findings as structured facts, computed as THIS clinician
         * before the model is asked. A failure to compute them is passed on as such, never as "no findings". */
        let facts = null;
        if (MAIK_COPILOT[String(body.task || "")]) {
          const sv = await patientSurveillance(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, schedule: wsqSchedule(wsqCfg), rulePack: getRulePack() }).catch(() => null);
          facts = sv && sv.ok
            ? { computedAt: sv.computedAt, signals: sv.signals.map((x) => ({ id: x.id, ruleId: x.ruleId, label: x.label, summary: x.summary, source: x.source, firstSeenAt: x.firstSeenAt, evidence: x.evidence.map((e) => ({ resourceType: e.resourceType, id: e.id, value: e.value, unit: e.unit, at: e.at })) })),
                abnormalLabs: sv.abnormalLabs, notEvaluated: sv.notEvaluated }
            : { unavailable: (sv && (sv.detail || sv.error)) || "surveillance could not be computed" };
        }
        /* WSQ_MAIK_FETCH is a BINDING, not a parameter: it lets a deployment (and this repository's own
         * test suite) supply the transport the local-model adapter talks over, while leaving every
         * decision about WHICH model may answer - and whether it may see patient data at all - to the
         * gateway and the hospital's configuration. No caller can choose a provider. */
        const r = await askAboutPatient(request, env, { ...deps, config: (wsqCfg && wsqCfg.maik) || null,
          patientId: body.patientId, encounterId: body.encounterId, task: body.task, question: body.question,
          sections: body.sections, idempotencyKey: body.idempotencyKey || null, facts, messageId: body.messageId, claimId: body.claimId,
          fetchImpl: env && typeof env.WSQ_MAIK_FETCH === "function" ? env.WSQ_MAIK_FETCH : null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "maik-explain-safety" && method === "POST") {
        const r = await explainOrderSafety(request, env, { ...deps, config: (wsqCfg && wsqCfg.maik) || null,
          orderId: body.orderId, patientId: body.patientId, encounterId: body.encounterId,
          /* The SAME compiled rule pack the prescribing and pharmacy paths use. MaiK never receives a
           * pack of its own: a second pack is a second set of clinical rules by another name. */
          rulePack: getRulePack(),
          correlationId: body.correlationId, idempotencyKey: body.idempotencyKey || null,
          fetchImpl: env && typeof env.WSQ_MAIK_FETCH === "function" ? env.WSQ_MAIK_FETCH : null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "maik-status" && method === "GET") {
        const st = maikStatus(env, (wsqCfg && wsqCfg.maik) || null);
        return json({ ok: true, ...st }, 200, request);
      }
      if (sub === "maik-review" && method === "POST") {
        const r = await reviewInteraction(request, env, { ...deps, config: (wsqCfg && wsqCfg.maik) || null,
          interactionId: body.interactionId, decision: body.decision, editedOutput: body.editedOutput,
          reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "maik-interactions" && method === "GET") {
        const r = await listInteractions(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "imaging-worklist" && method === "GET") {
        // LT-27: the hospital's own clock (as the MAR uses), so DICOM start times are its local wall clock with the offset beside them.
        const clock = { offsetMinutes: Number.isFinite(wsqCfg && wsqCfg.utcOffsetMinutes) ? wsqCfg.utcOffsetMinutes : 330, timeZone: (wsqCfg && wsqCfg.timeZone) || "" };
        /* PCPNDT (legal review B.4.1): an obstetric ultrasound on the worklist without a complete Form F is flagged beside it. */
        const r = await imagingWorklist(request, env, { ...deps, config: (wsqCfg && wsqCfg.dicom) || null, patientId: url.searchParams.get("patientId") || "", clock, pcpndtFlag: (sr, modality) => formFFlag(deps, sr, modality) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "imaging-studies" && method === "GET") {
        // The hospital's DICOMweb connector decides the viewer when one is saved; the older org field otherwise.
        let dicomConn = null;
        try { dicomConn = (await activeConnectors(deps.recordDeps.repository, mig.tenantId, "dicom"))[0] || null; }
        catch { return json({ ok: false, error: "record_read_failed", message: "The imaging connector could not be read." }, 502, request); }
        const r = await imagingStudies(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", serviceRequestId: url.searchParams.get("serviceRequestId") || "",
          viewerConfig: (dicomConn && viewerConfigOf(dicomConn.settings)) || (wsqCfg && wsqCfg.imagingViewer) || null, templatesConfig: (wsqCfg && wsqCfg.radiologyTemplates) || null,
          inAppViewer: !!dicomConn });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "imaging-series" && method === "GET") {
        const r = await imagingSeries(request, env, { ...deps, studyId: url.searchParams.get("studyId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "imaging-instance" && method === "GET") {
        const r = await imagingInstance(request, env, { ...deps, studyId: url.searchParams.get("studyId") || "", seriesUid: url.searchParams.get("seriesUid") || "", sopUid: url.searchParams.get("sopUid") || "" });
        if (!r.ok) return json(r, r.status || 502, request);
        return new Response(r.bytes, { status: 200, headers: Object.assign({ "Content-Type": r.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }, corsHeaders(request)) });
      }
      if (sub === "imaging-ai-results" && method === "GET") {
        const r = await imagingAiResults(request, env, { ...deps, studyId: url.searchParams.get("studyId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "imaging-ai-report" && method === "POST") {
        const r = await imagingAiReport(request, env, { ...deps, studyId: body.studyId, serviceRequestId: body.serviceRequestId,
          formFCheck: (sr, modality, texts) => formFGate(deps, sr, modality, texts) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "report-imaging" && method === "POST") {
        const r = await reportImaging(request, env, { ...deps, serviceRequestId: body.serviceRequestId, findings: body.findings, impression: body.impression, status: body.status, modality: body.modality, critical: !!body.critical, reportedAt: body.reportedAt, idempotencyKey: body.idempotencyKey || null,
          templateId: body.templateId, templateVersion: body.templateVersion, sections: body.sections, templates: (wsqCfg && wsqCfg.radiologyTemplates) || null,
          formFCheck: (sr, modality, texts) => formFGate(deps, sr, modality, texts) });
        /* A CRITICAL IMAGING FINDING OPENS ITS LOOP ON RELEASE - the same fix as release-result, and the
         * same bug: a report marked critical set report.critical, which openCriticalLoops reads, but nothing
         * called openCriticalLoops, so a reported pneumothorax alerted nobody. Only opened when the report is
         * critical; a check that fails is reported, never swallowed. */
        if (r && r.ok && r.reportId && body.critical === true) {
          try {
            const crit = await openCriticalLoops(request, env, { ...deps, reportId: r.reportId, limits: (wsqCfg && wsqCfg.criticalLimits) || null, notifyDeps: notifyDepsFor(env, wOrg, mig.tenantId, deps.recordDeps.repository), idempotencyKey: body.idempotencyKey ? body.idempotencyKey + ":critical" : null });
            r.criticalCheck = crit && crit.ok ? { checked: true, opened: crit.opened || 0, loops: crit.loops || [] } : { checked: false, error: (crit && crit.error) || "critical_check_failed" };
          } catch (e) { r.criticalCheck = { checked: false, error: "critical_check_failed" }; }
        }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "infusion" && method === "POST") {
        const r = await chartInfusion(request, env, { ...deps, orderId: body.orderId, event: body.event, ratePerHour: body.ratePerHour, reason: body.reason, concentration: body.concentration, at: body.at, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "infusions" && method === "GET") {
        const r = await listInfusions(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "investigation" && method === "POST") {
        const cat = await wsqInvestigationCatalogue(env, wOrgId, wsqCfg);
        const r = await orderInvestigation(request, env, { ...deps, encounterId: body.encounterId, code: body.code, display: body.display, codeSystem: body.codeSystem, category: body.category, priority: body.priority, reason: body.reason, other: body.other === true, coding: body.coding, catalogue: cat.entries, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* The backfill, in two steps that cannot be collapsed into one: the scan writes nothing and says
       * what it would close, and the close takes the order ids that scan handed back. Both are batched
       * with the store's own cursor, so neither depends on how much history the hospital holds. */
      if (sub === "order-backfill-scan" && method === "POST") {
        const r = await scanOrderClosures(request, env, { ...deps, cursor: body.cursor, limit: body.limit });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "order-backfill-close" && method === "POST") {
        const r = await closeOrderBacklog(request, env, { ...deps, orderIds: body.orderIds });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* R6-3: the same two steps for orders another system sent and has since finished. The scan
       * writes nothing and names the sender's word per order; the close takes the ids it handed back. */
      if (sub === "source-order-scan" && method === "POST") {
        const r = await scanSourceClosures(request, env, { ...deps, cursor: body.cursor, limit: body.limit });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "source-order-close" && method === "POST") {
        const r = await closeSourceTerminal(request, env, { ...deps, orderIds: body.orderIds });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "investigation-catalogue" && method === "GET") {
        const cat = await wsqInvestigationCatalogue(env, wOrgId, wsqCfg);
        return json({ ok: true, entries: cat.entries, ...(cat.error ? { priceListUnreadable: true, warning: cat.error } : {}) }, 200, request);
      }
      if (sub === "collect" && method === "POST") {
        const r = await collectSpecimen(request, env, { ...deps, serviceRequestId: body.serviceRequestId, specimenType: body.specimenType, container: body.container, at: body.at, scannedPatientBarcode: body.scannedPatientBarcode, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "specimen-outcome" && method === "POST") {
        const r = await specimenOutcome(request, env, { ...deps, specimenId: body.specimenId, state: body.state, failureReason: body.failureReason, scannedAccession: body.scannedAccession, rejectionCode: body.rejectionCode, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "collections" && method === "GET") {
        // scope=hospital is the laboratory's own board: every outstanding specimen, not one chart's.
        const r = await collectionList(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", scope: url.searchParams.get("scope") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "registries" && method === "GET") {
        const r = await registryReport(request, env, {
          ...deps, registries: (wsqCfg && wsqCfg.registries) || null,
          registryId: url.searchParams.get("registry") || "", overdueOnly: url.searchParams.get("overdue") === "1",
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "quality" && method === "GET") {
        const esc = (wsqCfg && wsqCfg.criticalEscalation) || null;
        const r = await qualityReport(request, env, {
          ...deps, days: url.searchParams.get("days") || "",
          // The threshold is the HOSPITAL's, not a default invented here: a measure scored against a
          // window nobody agreed to is a number nobody will act on.
          ackWindowMinutes: esc && esc.acknowledgeWithinMinutes,
          graceMinutes: (wsqCfg && wsqCfg.marGraceMinutes),
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "quality-safety" && method === "GET") {
        const r = await qualitySafetyReport(request, env, {
          ...deps, days: url.searchParams.get("days") || "",
          beds: (wsqCfg && wsqCfg.beds) || null, antibiotics: (wsqCfg && wsqCfg.antibiotics) || null,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "downtime" && method === "GET") {
        const r = await downtimePack(request, env, {
          ...deps, ward: url.searchParams.get("ward") || "", hours: url.searchParams.get("hours") || "",
          marTimes: (wsqCfg && wsqCfg.marTimes) || null,
          /* THE SAME CLOCK THE LIVE ROUND USES. This read `|| 0`, so a hospital that had not
           * configured an offset got UTC here and mar-schedule.js's own default (330) everywhere
           * else - the downtime pack printed every dose time 5h30m from the screen it replaces.
           * The downtime pack is the PAPER SHEET a ward uses when the system is down, which makes
           * it the single worst place in the product for a wrong dose clock. */
          offsetMinutes: Number.isFinite(wsqCfg && wsqCfg.utcOffsetMinutes) ? wsqCfg.utcOffsetMinutes : undefined,
          // And the zone, where the hospital has one: the sheet a ward uses when the system is down
          // must print the same dose times the live round does, on both sides of a clock change.
          timeZone: (wsqCfg && wsqCfg.timeZone) || undefined,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cosign-queue" && method === "GET") {
        const r = await listAwaitingCoSign(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "completion-queue" && method === "GET") {
        const r = await chartCompletionQueue(request, env, {
          ...deps, patientId: url.searchParams.get("patientId") || "",
          rules: (wsqCfg && wsqCfg.chartCompletion) || null,
          criticalPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null,
          riskTools: (wsqCfg && wsqCfg.riskTools) || [],
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "care-plan" && method === "POST") {
        const r = await setCarePlan(request, env, { ...deps, encounterId: body.encounterId, title: body.title, goals: body.goals, reviewBy: body.reviewBy, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "progress" && method === "POST") {
        const r = await recordProgress(request, env, { ...deps, encounterId: body.encounterId, key: body.key, title: body.title, state: body.state, note: body.note, review: !!body.review, reviewBy: body.reviewBy, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "plan" && method === "GET") {
        const r = await readCarePlan(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "book" && method === "POST") {
        const r = await bookAppointment(request, env, { ...deps, patientId: body.patientId, clinicianId: body.clinicianId, startAt: body.startAt, minutes: body.minutes, reason: body.reason, requestId: body.requestId, overbook: !!body.overbook, overbookReason: body.overbookReason,
          teleconsult: !!body.teleconsult, teleConsent: body.teleConsent, telehealthOn: TELE.telehealthSettings(wOrg, env).on, idempotencyKey: body.idempotencyKey || null });
        /* A video visit's consent also goes on the patient's record (scope teleconsult), best-effort: the appointment
         * already carries it, so a record that refuses is said (teleConsentRecord) and never undoes the booking. */
        if (r.ok && r.written === 1 && r.teleconsult) r.teleConsentRecord = await recordTeleConsent(request, env, deps, r.patientId, r.teleConsentBy);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "appointment" && method === "POST") {
        const r = await setAppointmentState(request, env, { ...deps, appointmentId: body.appointmentId, state: body.state, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        /* OPD plan item 8: A BOOKED PATIENT WHO ARRIVES JOINS THE QUEUE. Marking an appointment arrived used
         * to update the record only, so the patient then had to be registered again at the desk as a walk-in.
         * Now the arrival adds them to the OPD pool (which routes straight to a single staffed room) and the
         * answer carries the token. Only a REAL change adds one - a retried arrival ("unchanged") does not -
         * and a failed token never undoes the arrival; it is said instead. */
        if (r.ok && r.state === "arrived" && r.written === 1 && wOrg) {
          try {
            const pt = r.patient || {};
            /* A video appointment arrives as a video visit, with the consent taken at booking, while the hospital still has
             * video on. Switched off since: the patient joins as an ordinary visit and the answer says so. */
            const teleOn = TELE.telehealthSettings(wOrg, env).on;
            const tele = r.teleconsult && teleOn ? { givenBy: r.teleConsentBy, by: actor.id || "" } : undefined;
            const t = await Q.addToPool(env, wOrg, { name: pt.name || "", mrn: pt.mrn || "", mobile: pt.mobile || "", patientId: r.patientId || "" }, actor.id || "", tele);
            r.queueTicket = { id: t && t.id, token: t && (t.token || t.tokenNo), teleconsult: !!(t && t.teleconsult) };
            if (r.teleconsult && !teleOn) r.teleNote = "video_off";
          } catch (e) { r.queueError = "could_not_add_to_queue"; }
        }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "follow-up" && method === "POST") {
        const r = await requestFollowUp(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, clinicianId: body.clinicianId, reason: body.reason, dueBy: body.dueBy, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "diary" && method === "GET") {
        const r = await listSchedule(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", clinicianId: url.searchParams.get("clinicianId") || "", from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "" });
        r.telehealth = TELE.telehealthSettings(wOrg, env).on;   // the booking form offers a video visit only when on
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "block-period" && method === "POST") {
        const r = await blockPeriod(request, env, { ...deps, clinicianId: body.clinicianId, resourceId: body.resourceId, from: body.from, to: body.to, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cancel-blackout" && method === "POST") {
        const r = await cancelBlackout(request, env, { ...deps, blackoutId: body.blackoutId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "blackouts" && method === "GET") {
        const r = await listBlackouts(request, env, { ...deps, clinicianId: url.searchParams.get("clinicianId") || "", resourceId: url.searchParams.get("resourceId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "consent" && method === "POST") {
        const r = await recordConsent(request, env, { ...deps, patientId: body.patientId, encounterId: body.encounterId, scope: body.scope, decision: body.decision, detail: body.detail, givenBy: body.givenBy, giverName: body.giverName, capacity: body.capacity, validFrom: body.validFrom, validUntil: body.validUntil,
          dpdp: wsqCfg && wsqCfg.dpdp, parentVerification: body.parentVerification, guardianAppointment: body.guardianAppointment, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "withdraw-consent" && method === "POST") {
        const r = await withdrawConsent(request, env, { ...deps, patientId: body.patientId, scope: body.scope, detail: body.detail, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "consents" && method === "GET") {
        const r = await consentStatus(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", scope: url.searchParams.get("scope") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "order-sets" && method === "GET") {
        const r = await listOrderSets(request, env, { ...deps, sets: (wsqCfg && wsqCfg.orderSets) || [] });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "prepare-set" && method === "POST") {
        /* The sets are ORG content, never a request parameter: a caller who could pass a set could
         * hand themselves any order they liked with a set's name on it. */
        const r = await prepareOrderSet(request, env, { ...deps, sets: (wsqCfg && wsqCfg.orderSets) || [], setId: body.setId, patientId: body.patientId, encounterId: body.encounterId, select: body.select });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "applied-set" && method === "POST") {
        const r = await recordApplication(request, env, { ...deps, setId: body.setId, setName: body.setName, setVersion: body.setVersion, patientId: body.patientId, encounterId: body.encounterId, applied: body.applied, failed: body.failed, deselected: body.deselected, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "overrides" && method === "GET") {
        const r = await overrideReport(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "merge" && method === "POST") {
        const r = await mergePatients(request, env, { ...deps, survivorId: body.survivorId, mergedId: body.mergedId, reason: body.reason, dryRun: body.dryRun === true, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "unmerge" && method === "POST") {
        const r = await unmergePatients(request, env, { ...deps, survivorId: body.survivorId, mergedId: body.mergedId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "identity" && method === "GET") {
        const r = await identityOf(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "release-result" && method === "POST") {
        const r = await releaseResult(request, env, {
          ...deps, serviceRequestId: body.serviceRequestId, patientId: body.patientId, encounterId: body.encounterId,
          panel: body.panel, tests: body.tests, status: body.status, reportedAt: body.reportedAt, conclusion: body.conclusion,
          // What counts as an implausible change, and what may be released unread, are the HOSPITAL's
          // clinical content - the same shape as the critical limits this file already passes.
          deltaLimits: (wsqCfg && wsqCfg.deltaLimits) || null, autoVerify: (wsqCfg && wsqCfg.autoVerify) || null, labVerification: (wsqCfg && wsqCfg.labVerification) || null,
          idempotencyKey: body.idempotencyKey || null,
        });
        // Checked against the critical limits straight after the write (wsqReleaseCriticalCheck).
        if (r && r.ok && r.reportId) r.criticalCheck = await wsqReleaseCriticalCheck(request, env, deps, wOrg, mig, wsqCfg, r.reportId, body.idempotencyKey || null);
        if (r && r.ok && r.reportId) { const d = await wsqLactateCheck(env, wOrg, mig, deps, r.reportId); if (d) r.deterioration = d; }
        if (r && r.ok) { try { r.opdRecalled = await opdResultBack(env, wOrg, body.patientId); } catch (e) {} }   // plan item 10
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* An analyser's result, released by the technologist who presses the button (lab-analysers.js). The release
       * is lab-result.js releaseResult, so the same autoverification and second-person rules apply, and the same
       * critical check follows it - also when the release landed but the bench row could not be marked. */
      if (sub === "analyser-release" && method === "POST") {
        const r = await releaseAnalyserResult(request, env, {
          ...deps, inboxId: body.inboxId, expectedVersion: body.expectedVersion, qcOverrideReason: body.qcOverrideReason,
          deltaLimits: (wsqCfg && wsqCfg.deltaLimits) || null, autoVerify: (wsqCfg && wsqCfg.autoVerify) || null, labVerification: (wsqCfg && wsqCfg.labVerification) || null,
        });
        if (r && r.released && r.reportId) r.criticalCheck = await wsqReleaseCriticalCheck(request, env, deps, wOrg, mig, wsqCfg, r.reportId, "analyser-release:" + String(body.inboxId || ""));
        if (r && r.released && r.reportId) { const d = await wsqLactateCheck(env, wOrg, mig, deps, r.reportId); if (d) r.deterioration = d; }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "analyser-inbox" && method === "GET") {
        const r = await analyserInbox(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "analyser-dismiss" && method === "POST") {
        const r = await dismissAnalyserResult(request, env, { ...deps, inboxId: body.inboxId, reason: body.reason, expectedVersion: body.expectedVersion });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "lab-analysers" && method === "GET") {
        const r = await listAnalysers(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "lab-analyser-save" && method === "POST") {
        const r = await saveAnalyser(request, env, { ...deps, analyser: body.analyser, expectedVersion: body.expectedVersion });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "lab-connector-key" && method === "POST") {
        const r = await connectorKey(request, env, { ...deps, orgId: wOrgId, revoke: body.revoke === true });
        return json(r, r.ok ? 200 : (r.status || 502), request, { "Cache-Control": "no-store" });
      }
      if (sub === "lab-qc" && method === "GET") {
        const r = await qcOverview(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "lab-qc-material" && method === "POST") {
        const r = await saveQcMaterial(request, env, { ...deps, material: body.material });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "lab-qc-run" && method === "POST") {
        const r = await recordQcRun(request, env, { ...deps, materialId: body.materialId, analyserId: body.analyserId, test: body.test, value: body.value });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "lab-qc-action" && method === "POST") {
        const r = await recordCorrectiveAction(request, env, { ...deps, analyserId: body.analyserId, test: body.test, action: body.action });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "specimen-rejections" && method === "GET") {
        const r = await rejectionStats(request, env, { ...deps, month: url.searchParams.get("month") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "culture-report" && method === "POST") {
        const r = await recordCulture(request, env, { ...deps, serviceRequestId: body.serviceRequestId, stage: body.stage, specimen: body.specimen,
          collectedAt: body.collectedAt, receivedAt: body.receivedAt, gramStain: body.gramStain, noGrowthHours: body.noGrowthHours,
          organisms: body.organisms, comment: body.comment, correction: body.correction === true, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        /* A POSITIVE BLOOD CULTURE OPENS ITS LOOP, through the same openCriticalLoops every other critical
         * result uses. The loop id is per (report, test), so growth detected opens it and identification
         * later finds it instead of opening a second one. A failure to open it is reported, never swallowed. */
        if (r && r.ok && r.positiveBloodCulture) {
          try {
            const crit = await openCriticalLoops(request, env, { ...deps, reportId: r.reportId, observations: [r.criticalRow], notifyDeps: notifyDepsFor(env, wOrg, mig.tenantId, deps.recordDeps.repository), idempotencyKey: body.idempotencyKey ? body.idempotencyKey + ":critical" : null });
            r.criticalCheck = crit && crit.ok ? { checked: true, opened: crit.opened || 0, loops: crit.loops || [] } : { checked: false, error: (crit && crit.error) || "critical_check_failed" };
          } catch (e) { r.criticalCheck = { checked: false, error: "critical_check_failed" }; }
        }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "cultures-in-progress" && method === "GET") {
        const r = await culturesInProgress(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "histopathology-report" && method === "POST") {
        const r = await recordHistopathology(request, env, { ...deps, serviceRequestId: body.serviceRequestId, status: body.status, specimen: body.specimen,
          clinicalDetails: body.clinicalDetails, macroscopic: body.macroscopic, microscopic: body.microscopic, diagnosis: body.diagnosis,
          codedDiagnosis: body.codedDiagnosis, labVerification: (wsqCfg && wsqCfg.labVerification) || null, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "histopathology-addendum" && method === "POST") {
        const r = await addHistopathologyAddendum(request, env, { ...deps, reportId: body.reportId, text: body.text, expectedVersion: body.expectedVersion });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pathology-reports" && method === "GET") {
        const r = await pathologyForPatient(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "verify-result" && method === "POST") {
        const r = await verifyResult(request, env, { ...deps, reportId: body.reportId, decision: body.decision, reason: body.reason, expectedVersion: body.expectedVersion, qcOverrideReason: body.qcOverrideReason });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "results-to-verify" && method === "GET") {
        const r = await resultsToVerify(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "pending-tests" && method === "GET") {
        const r = await pendingRequests(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", scope: url.searchParams.get("scope") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "metrics" && method === "GET") {
        const r = await wardMetrics(request, env, { ...deps, ward: url.searchParams.get("ward") || "", escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "patient-flow" && method === "GET") {
        // LT-39: the discharge rows name their patients; those reads audit together, as the critical results board's do.
        const audits = bufferReadAudits(deps.recordDeps.repository);
        const r = await patientFlow(request, env, { ...deps, recordDeps: { ...deps.recordDeps, repository: audits.repository }, withPatients: true, escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null });
        try { await audits.flush(); }
        catch { return json({ ok: false, error: "audit_write_failed", message: "Patient flow was read but could not be recorded in the audit trail, so it is not shown. Try again." }, 502, request); }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "report-patient-flow" && method === "GET") {
        const r = await patientFlowReport(request, env, { ...deps, escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "report-clinical-operations" && method === "GET") {
        const r = await clinicalOperationsReport(request, env, { ...deps, ward: url.searchParams.get("ward") || "", escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* TASK 10.1-10.4: the Hospital Digital Twin. Every number is a call into a file that already
       * owns it - see digital-twin.js's own header for why this route is deliberately thin. */
      if (sub === "twin" && method === "GET") {
        /* P1.13: finance is BILLING_VIEW, checked HERE on the server - the twin route itself is only
         * EMR_VIEW, and asking with ?finance=1 must not be a way round the billing capability. The
         * OPD queue and roster sections need QUEUE_VIEW, the same cap their own routes use. */
        const wantFinance = url.searchParams.get("finance") === "1";
        const [finAz, queueAz] = await Promise.all([
          wantFinance ? ORG.authorizeOrg(env, actor, wOrgId, CAPS.BILLING_VIEW) : Promise.resolve({ ok: false }),
          ORG.authorizeOrg(env, actor, wOrgId, CAPS.QUEUE_VIEW),
        ]);
        const r = await buildTwinSnapshot(request, env, { ...deps, ward: url.searchParams.get("ward") || "",
          escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null,
          includeFinance: wantFinance && finAz.ok, financeWithheld: wantFinance && !finAz.ok ? "billing_view_required" : null,
          canViewQueue: !!queueAz.ok, listMembers: ORG.listMembers,
          resources: (wsqCfg && wsqCfg.resources) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* P2.10: trends and their drill-down (functions/_wardsynq/trends.js). */
      if ((sub === "trends" || sub === "trend-events") && method === "GET") {
        const q = (k) => url.searchParams.get(k) || "";
        const metrics = trendCatalogue();
        const def = TREND_DEFINITIONS[q("metric")];
        if (def && def.finance) {
          const fin = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.BILLING_VIEW);
          if (!fin.ok) return json({ ...azRefusal(fin), detail: "billing_view_required", metrics }, 403, request);
        }
        /* The ward registry gives beds per ward and each ward's department. It is the org store, not the
         * record, so its failure is carried as a reason rather than failing a series that does not need it. */
        let wards = [], registryError = null;
        const bedHistory = [], wardDepartments = {};
        try {
          const [ws, bs, ds] = await Promise.all([ORG.listWards(env, wOrgId), ORG.listBeds(env, wOrgId), ORG.listDepartments(env, wOrgId)]);
          wards = ws;
          const wardName = new Map(ws.map((w) => [w.id, w.name])), deptName = new Map(ds.map((d) => [d.id, d.name]));
          // G7: every bed with its own history (added, turned off or on), so a past day counts the beds it had.
          for (const b of bs) if (wardName.has(b.wardId)) bedHistory.push({ ward: wardName.get(b.wardId), since: b.since, active: b.active, changes: b.activeHistory, legacy: !!b.legacy });
          for (const w of ws) if (w.departmentId) wardDepartments[w.name] = deptName.get(w.departmentId) || w.departmentId;
        } catch (e) { registryError = "read failed"; }
        // No registered beds: the wardsynq.beds list quality.js measures against. It keeps no history, so a bucket needing it is not known.
        if (!bedHistory.length && wsqCfg && wsqCfg.beds && typeof wsqCfg.beds === "object") {
          for (const [w, list] of Object.entries(wsqCfg.beds)) if (Array.isArray(list)) for (let k = 0; k < list.length; k++) bedHistory.push({ ward: w, since: null });
        }
        const tctx = { ...deps, metric: q("metric"), from: q("from"), to: q("to"), bucket: q("bucket"), groupBy: q("groupBy"),
          utcOffsetMinutes: wsqCfg && wsqCfg.utcOffsetMinutes != null ? wsqCfg.utcOffsetMinutes : undefined, timeZone: (wsqCfg && wsqCfg.timeZone) || undefined,
          antibiotics: (wsqCfg && wsqCfg.antibiotics) || null, bedHistory, wardDepartments, registryError };
        if (sub === "trend-events") {
          /* A member limited to some departments may list the records of a ward in one of them only. A ward
           * the registry places in no department is outside every such limit, so an unscoped member passes
           * and a scoped one does not; an unreadable registry refuses everyone. Fail closed. */
          if (registryError) return json({ ok: false, error: "registry_unavailable", detail: "the ward registry could not be read, so ward access cannot be checked", metrics }, 503, request);
          const w = wards.find((x) => x.name.trim().toLowerCase() === q("ward").trim().toLowerCase());
          const scope = await ORG.authorizeOrg(env, actor, wOrgId, CAPS.EMR_VIEW, { departmentId: (w && w.departmentId) || "__no_department__" });
          if (!scope.ok) return json({ ...azRefusal(scope), metrics }, 403, request);
          const r = await trendEvents(request, env, { ...tctx, key: q("key"), ward: q("ward") });
          return json({ ...r, metrics }, r.ok ? 200 : (r.status || 502), request);
        }
        const r = await trendSeries(request, env, tctx);
        return json({ ...r, metrics }, r.ok ? 200 : (r.status || 502), request);
      }
      /* TASK 10.20: bounded point-in-time reconstruction. Gated at STAFF_ADMIN, one notch above the
       * live twin's EMR_VIEW, for the same forensic-reach reason backup.js's own export is: a caller
       * who can walk the full version history of every emergency/blackout/critical-result ever
       * declared is reading something closer to an audit trail than a clinical chart. */
      if (sub === "twin-reconstruct" && method === "GET") {
        const r = await reconstructTwinAsOf(request, env, deps, url.searchParams.get("at") || "");
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* TASK 10 observability pass: the application-side SLO/health contract, composed from
       * records this tenant already writes - see digital-twin.js's own header for what this is
       * and, just as deliberately, is NOT. */
      if (sub === "operational-health" && method === "GET") {
        const r = await operationalHealthReport(request, env, { ...deps, rpoMinutes: (wsqCfg && wsqCfg.rpoMinutes) || null, ward: url.searchParams.get("ward") || "", escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null, resources: (wsqCfg && wsqCfg.resources) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* TASK 10.12: governed operational predictions. Never merged into the twin's own sections -
       * see twin-predict.js's header for why the shapes are kept apart on purpose. */
      if (sub === "twin-predict" && method === "GET") {
        const r = await predictMetric(request, env, { ...deps, metric: url.searchParams.get("metric") || "",
          lookbackDays: Number(url.searchParams.get("lookbackDays")) || undefined, horizonDays: Number(url.searchParams.get("horizonDays")) || undefined });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* TASK 10.19: what-if simulation. Reads a real twin, projects arithmetically, writes nothing -
       * see twin-simulate.js's header for the structural (not just disciplinary) reason it cannot. */
      if (sub === "twin-simulate" && method === "POST") {
        const twinR = await buildTwinSnapshot(request, env, { ...deps, ward: body.ward || "", escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null, resources: (wsqCfg && wsqCfg.resources) || null });
        if (!twinR.ok || !twinR.twin) return json({ ok: false, error: "twin_unavailable" }, 502, request);
        const r = simulateScenario(twinR.twin, body.scenario, body.params || {});
        return json(r, r.ok !== false ? 200 : 422, request);
      }
      /* TASK 10.17: MaiK Command Copilot, over the hospital's operational state. */
      if (sub === "twin-copilot" && method === "POST") {
        const r = await askAboutHospital(request, env, { ...deps, config: (wsqCfg && wsqCfg.maik) || null,
          question: body.question, task: body.task, ward: body.ward, escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null,
          includeFinance: body.includeFinance === true, correlationId: body.correlationId, idempotencyKey: body.idempotencyKey || null,
          fetchImpl: env && typeof env.WSQ_MAIK_FETCH === "function" ? env.WSQ_MAIK_FETCH : null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "twin-review" && method === "POST") {
        const r = await reviewTwinInteraction(request, env, { ...deps, interactionId: body.interactionId, decision: body.decision, reason: body.reason, editedOutput: body.editedOutput, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* TASK 10.18: the one governed agent - draft-only, see twin-agent.js's header. */
      if (sub === "twin-agent-queue" && method === "GET") {
        const r = await prepareOverdueWorkQueue(request, env, { ...deps, ward: url.searchParams.get("ward") || "", escalationPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "report-billing" || sub === "report-claims" || sub === "report-pharmacy") {
        /* LT-38: a date range on every period report, applied HERE, defaulting to the last 7 days. A date that does
         * not parse is refused: read as "no filter" it would silently widen the report to everything. */
        const range = reportRange(url.searchParams.get("from"), url.searchParams.get("to"), wsqCfg);
        if (range.error) return json({ ok: false, error: "bad_date", detail: range.error }, 422, request);
        if (method === "GET" && sub === "report-billing") {
          const r = await billingReport(request, env, { ...deps, ...range });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (method === "GET" && sub === "report-claims") {
          const r = await claimsReport(request, env, { ...deps, ...range });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (method === "GET" && sub === "report-pharmacy") {
          const r = await pharmacyReport(request, env, { ...deps, ...range, reorderLevels: (wsqCfg && wsqCfg.reorderLevels) || null });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
      }
      if (sub === "report-him" && method === "GET") {
        const r = await himReport(request, env, { ...deps, patientRules: (wsqCfg && wsqCfg.chartCompletion) || null, criticalPolicy: (wsqCfg && wsqCfg.criticalEscalation) || null, riskTools: (wsqCfg && wsqCfg.riskTools) || [] });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "med-history" && method === "POST") {
        const r = await startReconciliation(request, env, { ...deps, encounterId: body.encounterId, stage: body.stage, medicines: body.medicines, historySource: body.source, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "med-decide" && method === "POST") {
        const r = await decideMedicine(request, env, { ...deps, encounterId: body.encounterId, stage: body.stage, key: body.key, drug: body.drug, decision: body.decision, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "med-reconciliation" && method === "GET") {
        const r = await readReconciliation(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "", stage: url.searchParams.get("stage") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "break-glass" && method === "POST") {
        const r = await declareBreakGlass(request, env, {
          ...deps, patientId: body.patientId, reason: body.reason, minutes: body.minutes, idempotencyKey: body.idempotencyKey || null,
          // Same honest gap critical-results.js already states: no real channel is wired in this
          // build (a channel is a FUNCTION, not JSON an org's Firestore config could carry; wiring
          // one means reusing StewardMD's existing APNs/FCM push infrastructure, future work, not
          // fabricated here). The declaration therefore honestly records NO_CHANNEL rather than a
          // silent "sent" - the mechanism is real and wired; the transport is the named gap.
          notifyDeps: {},
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "emergency-chart" && method === "GET") {
        const r = await openEmergencyChart(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "break-glass-log" && method === "GET") {
        const r = await listBreakGlass(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", activeOnly: url.searchParams.get("active") === "1" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "emergency-declare" && method === "POST") {
        const r = await declareEmergency(request, env, { ...deps, kind: body.kind, scope: body.scope, reason: body.reason, relaxations: body.relaxations, minutes: body.minutes, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "emergency-deactivate" && method === "POST") {
        const r = await deactivateEmergency(request, env, { ...deps, activationId: body.activationId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "emergency-status" && method === "GET") {
        const r = await emergencyStatus(request, env, deps);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "emergency-log" && method === "GET") {
        const r = await emergencyLog(request, env, { ...deps, activeOnly: url.searchParams.get("active") === "1" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "emergency-reconciliation" && method === "GET") {
        const r = await emergencyReconciliation(request, env, { ...deps, activationId: url.searchParams.get("activationId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if ((sub === "incident-report" || sub === "incident-signal") && method === "POST") {
        const fn = sub === "incident-signal" ? signalIncident : reportIncident;
        const r = await fn(request, env, { ...deps, what: body.what, when: body.when, severity: body.severity, anonymous: body.anonymous === true, reportedBy: body.reportedBy, patientId: body.patientId, likelihood: body.likelihood, contributingFactors: body.contributingFactors, category: body.category, merpCategory: body.merpCategory, source: sub === "incident-signal" ? body.source : null, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "incident-confirm" && method === "POST") {
        // The decider is the authenticated actor, never the body: same reasoning as triagedBy below.
        const r = await confirmIncident(request, env, { ...deps, incidentId: body.incidentId, outcome: body.outcome, reason: body.reason, duplicateOf: body.duplicateOf, category: body.category, merpCategory: body.merpCategory, by: actor.id || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "incident-triage" && method === "POST") {
        // triagedBy is the authenticated actor, never the body: an investigation's conclusions
        // are never anonymous (wardsynq-incidents.js header), and a body field lets a safety
        // officer file the conclusion under any name they type. A conflicting body.triagedBy is
        // ignored, same as updatedBy/actor.id elsewhere in this router.
        const r = await triageIncident(request, env, { ...deps, incidentId: body.incidentId, likelihood: body.likelihood, triagedBy: actor.id || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "incident-rca" && method === "POST") {
        // conductedBy: the authenticated actor, not the body — same reasoning as triagedBy above.
        const r = await recordIncidentRCA(request, env, { ...deps, incidentId: body.incidentId, rootCause: body.rootCause, contributingFactors: body.contributingFactors, method: body.method, conductedBy: actor.id || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "incident-capa" && method === "POST") {
        const r = await addIncidentCAPA(request, env, { ...deps, incidentId: body.incidentId, action: body.action, owner: body.owner, dueBy: body.dueBy, strength: body.strength });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "incident-capa-complete" && method === "POST") {
        const r = await completeIncidentCAPA(request, env, { ...deps, incidentId: body.incidentId, capaId: body.capaId, by: body.by, evidence: body.evidence });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "incident-close" && method === "POST") {
        const r = await closeIncident(request, env, { ...deps, incidentId: body.incidentId, by: body.by });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "incident-log" && method === "GET") {
        const r = await incidentLog(request, env, { ...deps, state: url.searchParams.get("state") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ---- DPDP Act 2023 (dpdp.js) ---- */
      const dpdpCfg = (wsqCfg && wsqCfg.dpdp) || null;
      if (sub === "privacy-notices" && method === "GET") {
        const r = await privacyNotices(request, env, { ...deps, dpdp: dpdpCfg });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "privacy-notice" && method === "POST") {
        const r = await publishNotice(request, env, { ...deps, dpdp: dpdpCfg, language: body.language, title: body.title, text: body.text, dataItems: body.dataItems, purposes: body.purposes,
          withdrawConsent: body.withdrawConsent, rights: body.rights, recipients: body.recipients, collectingAgency: body.collectingAgency, boardComplaint: body.boardComplaint,
          dpoContact: body.dpoContact, grievanceContact: body.grievanceContact, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "privacy-acknowledge" && method === "POST") {
        const r = await acknowledgePrivacy(request, env, { ...deps, patientId: body.patientId || patientIdForMrn(body.mrn), language: body.language, method: body.method, givenBy: body.givenBy, giverName: body.giverName,
          healthDataConsent: body.healthDataConsent === true, consentForm: body.consentForm, consentDocumentId: body.consentDocumentId, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "privacy-acknowledgements" && method === "GET") {
        const r = await privacyAcknowledgements(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "data-requests" && method === "GET") {
        const r = await dpoQueue(request, env, { ...deps, dpdp: dpdpCfg });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "data-request" && method === "POST") {
        const r = await fileDataRequest(request, env, { ...deps, dpdp: dpdpCfg, patientId: body.patientId || patientIdForMrn(body.mrn), kind: body.kind, detail: body.detail, receivedVia: body.receivedVia, nominee: body.nominee, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "data-request-act" && method === "POST") {
        const r = await actOnDataRequest(request, env, { ...deps, requestId: body.requestId, action: body.action, response: body.response, retention: wsqCfg && wsqCfg.retention,
          dpdp: dpdpCfg, retentionDecisions: body.retentionDecisions,
          /* The registration desk's copy of the patient's optional details, cleared through its own store. */
          clearRegistrationDetails: (mrn) => PAT.clearOptionalRegistration(env, wOrgId, mrn, actor.id || "") });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "data-holdings" && method === "GET") {
        const r = await dataHoldings(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", retention: wsqCfg && wsqCfg.retention });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "data-breach" && method === "POST") {
        const r = await recordBreach(request, env, { ...deps, dpdp: dpdpCfg, detectedAt: body.detectedAt, awareAt: body.awareAt, description: body.description, dataCategories: body.dataCategories, affectedCount: body.affectedCount, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "data-breach-update" && method === "POST") {
        const r = await updateBreach(request, env, { ...deps, breachId: body.breachId, event: body.event, assessment: body.assessment, at: body.at, reference: body.reference, count: body.count, method: body.method, text: body.text, summary: body.summary,
          report: body.report, intimation: body.intimation, extendedTo: body.extendedTo, reasons: body.reasons });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ---- Retention and legal holds (retention.js) ---- */
      if (sub === "retention" && method === "GET") {
        const r = await patientRetention(request, env, { ...deps, patientId: url.searchParams.get("patientId") || patientIdForMrn(url.searchParams.get("mrn") || ""), retention: wsqCfg && wsqCfg.retention });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "retention-classes" && method === "GET") {
        const r = await retentionClassList(request, env, { ...deps, retention: wsqCfg && wsqCfg.retention, dpdp: dpdpCfg });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "legal-hold" && method === "POST") {
        const r = await placeLegalHold(request, env, { ...deps, patientId: body.patientId || patientIdForMrn(body.mrn), reason: body.reason, reference: body.reference, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "legal-hold-lift" && method === "POST") {
        const r = await liftLegalHold(request, env, { ...deps, holdId: body.holdId, patientId: body.patientId || patientIdForMrn(body.mrn), liftReference: body.liftReference });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ---- Returns and reports (compliance.js, report-builder.js) ---- */
      const csvOut = (text, name) => new Response(text, { status: 200, headers: Object.assign({ "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${name}"`, "X-Content-Type-Options": "nosniff" }, corsHeaders(request)) });
      if (sub === "nabh-indicators" && method === "GET") {
        const r = await nabhIndicators(request, env, { ...deps, months: url.searchParams.get("months") || "", utcOffsetMinutes: wsqCfg && wsqCfg.utcOffsetMinutes, reportingYearStartMonth: readStaffingNorms(wsqCfg).reportingYearStartMonth,
          staffRows: (months) => readStaffingRows(deps.recordDeps.repository, mig.tenantId, months) });
        if (r.ok && !r.skipped && url.searchParams.get("format") === "csv") return csvOut(nabhCsv(r), "nabh-indicators.csv");
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ---- Nurse staffing and staff injuries (nurse-staffing.js). The rota comes from the org store, the census and the
       * dependency levels from the record; the module joins them. ---- */
      if ((sub === "nurse-staffing" && method === "GET") || (sub === "nurse-staffing-record" && method === "POST") || (sub === "staffing-draft" && method === "GET")) {
        const nowMs = Date.now(), off = wsqCfg && wsqCfg.utcOffsetMinutes != null ? Number(wsqCfg.utcOffsetMinutes) : 330;
        const day = new Date(nowMs + off * 60000).toISOString().slice(0, 10);
        const date = (sub === "nurse-staffing-record" ? body.date : url.searchParams.get(sub === "staffing-draft" ? "from" : "date")) || day;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !Number.isFinite(Date.parse(date + "T00:00:00Z"))) return json({ ok: false, error: "bad_date", message: "A date is YYYY-MM-DD." }, 422, request);
        const to = sub === "staffing-draft" ? new Date(Date.parse(date + "T00:00:00Z") + 7 * 86400000).toISOString().slice(0, 10) : date;
        let rota;
        try {
          rota = await Promise.all([ROSTER.assignmentsBetween(env, wOrgId, date, to), ORG.listMembers(env, wOrgId), ROSTER.onDuty(env, wOrgId, "", off), ROSTER.dutyStatuses(env, wOrgId),
            sub === "staffing-draft" ? ROSTER.leaveBetween(env, wOrgId, date, to) : { ok: true, leave: [] }]);
        } catch { return json({ ok: false, error: "rota_unavailable", message: "The rota could not be read, so staffing cannot be shown." }, 502, request); }
        const [asg, members, duty, statuses, leave] = rota;
        const sctx = { ...deps, actorId: actor.id, bedBoard, beds: (wsqCfg && wsqCfg.beds) || null, shifts: asg.shifts, assignments: asg.assignments, members: members.filter((m) => m.active !== false),
          onDuty: duty.onDuty, statuses: statuses.statuses, leaves: leave.leave, rotaPartial: !!(asg.partial || duty.partial || statuses.partial || leave.partial), nowMs };
        const r = sub === "nurse-staffing" ? await nurseStaffingView(request, env, { ...sctx, date, ward: url.searchParams.get("ward") || "" })
          : sub === "staffing-draft" ? await staffingDraft(request, env, { ...sctx, from: date, ward: url.searchParams.get("ward") || "", days: url.searchParams.get("days") })
          : await recordShiftStaffing(request, env, { ...sctx, date, shiftId: body.shiftId });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "staff-injury" && method === "POST") {
        const r = await reportStaffInjury(request, env, { ...deps, actorId: actor.id, occurredAt: body.occurredAt, kind: body.kind, injuredStaff: body.injuredStaff, unit: body.unit, device: body.device,
          description: body.description, sourceKnown: body.sourceKnown, firstAid: body.firstAid, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "staff-injuries" && method === "GET") {
        const r = await staffInjuries(request, env, { ...deps, month: url.searchParams.get("month") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* ---- Infection control and quality registers (infection-control.js, quality-registers.js) ---- */
      const utcOffsetMinutes = wsqCfg && wsqCfg.utcOffsetMinutes;
      const cfgList = (k) => (wsqCfg && Array.isArray(wsqCfg[k]) ? wsqCfg[k] : []);
      if (sub === "infection-control" && method === "GET") {
        /* The "awaiting sign-off" notice is read from the seed sign-off records (null when unreadable: shown as unsigned). */
        const haiSignoff = await SEED.itemSignoffState("hai-criteria", await SEEDSTORE.listSignoffs(env).catch(() => null));
        const r = await infectionControlView(request, env, { ...deps, month: url.searchParams.get("month") || "", antibiotics: cfgList("antibiotics"), windowMinutes: wsqCfg && wsqCfg.prophylaxisWindowMinutes, utcOffsetMinutes, haiSignoff });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "hai-case" && method === "POST") {
        const r = await recordHaiCase(request, env, { ...deps, action: body.action, caseId: body.caseId, patientId: body.patientId, event: body.event, dateOfEvent: body.dateOfEvent, lineId: body.lineId, surgicalCaseId: body.surgicalCaseId,
          ssiDepth: body.ssiDepth, surveillanceDays: body.surveillanceDays, criteriaMet: body.criteriaMet, organisms: body.organisms, eligibilityNote: body.eligibilityNote, reason: body.reason, note: body.note,
          expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null, utcOffsetMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "surgical-prophylaxis" && method === "POST") {
        const r = await recordProphylaxisReview(request, env, { ...deps, caseId: body.caseId, indicated: body.indicated, agentPerPolicy: body.agentPerPolicy, note: body.note, expectedVersion: body.expectedVersion,
          antibiotics: cfgList("antibiotics"), windowMinutes: wsqCfg && wsqCfg.prophylaxisWindowMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "antibiogram" && method === "GET") {
        const r = await antibiogramReport(request, env, { ...deps, from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "", minIsolates: wsqCfg && wsqCfg.antibiogramMinIsolates, antibiotics: cfgList("antibiotics"), utcOffsetMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "quality-registers" && method === "GET") {
        const r = await qualityRegisters(request, env, { ...deps, month: url.searchParams.get("month") || "", utcOffsetMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "audit-template" && method === "POST") {
        const r = await saveAuditTemplate(request, env, { ...deps, templateId: body.templateId, name: body.name, kind: body.kind, items: body.items, active: body.active, expectedVersion: body.expectedVersion });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "quality-audit" && method === "POST") {
        const r = await recordAudit(request, env, { ...deps, templateId: body.templateId, at: body.at, unit: body.unit, patientId: body.patientId || (body.mrn ? patientIdForMrn(body.mrn) : ""), answers: body.answers, note: body.note, department: body.department, auditorOutside: body.auditorOutside, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "mock-drill" && method === "POST") {
        const r = await recordMockDrill(request, env, { ...deps, drillType: body.drillType, at: body.at, location: body.location, scenario: body.scenario, participants: body.participants, variations: body.variations, correctiveActions: body.correctiveActions, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "adr-report" && method === "POST") {
        const r = await reportAdr(request, env, { ...deps, patientId: body.patientId || (body.mrn ? patientIdForMrn(body.mrn) : ""), reaction: body.reaction, medicines: body.medicines, concomitant: body.concomitant,
          relevantTests: body.relevantTests, history: body.history, reporterOccupation: body.reporterOccupation, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "emergency-stock" && method === "GET") {
        const r = await emergencyStock(request, env, { ...deps, month: url.searchParams.get("month") || "", emergencyMedicines: cfgList("emergencyMedicines"), utcOffsetMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "stock-out" && method === "POST") {
        const r = await recordStockOut(request, env, { ...deps, emergencyMedicines: cfgList("emergencyMedicines"), medicine: body.medicine, location: body.location, occurredAt: body.occurredAt, note: body.note, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "stock-out-restore" && method === "POST") {
        const r = await restoreStockOut(request, env, { ...deps, stockOutId: body.stockOutId, restoredAt: body.restoredAt, expectedVersion: body.expectedVersion });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "ed-returns" && method === "GET") {
        const r = await edReturns(request, env, { ...deps, month: url.searchParams.get("month") || "", utcOffsetMinutes });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "ed-return-review" && method === "POST") {
        const r = await reviewEdReturn(request, env, { ...deps, encounterId: body.encounterId, similar: body.similar, note: body.note, expectedVersion: body.expectedVersion });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "hmis-monthly" && method === "GET") {
        const r = await hmisMonthly(request, env, { ...deps, month: url.searchParams.get("month") || "", utcOffsetMinutes: wsqCfg && wsqCfg.utcOffsetMinutes });
        if (r.ok && !r.skipped && url.searchParams.get("format") === "csv") return csvOut(hmisCsv(r), `hmis-${r.month}.csv`);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "dhs-checklist" && method === "GET") {
        const r = await dhsChecklist(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "dhs-checklist-save" && method === "POST") {
        const r = await saveDhsAssessment(request, env, { ...deps, entries: body.entries, expectedVersion: body.expectedVersion });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      const hasCap = async (cap) => !!(await ORG.authorizeOrg(env, actor, wOrgId, cap)).ok;
      if (sub === "report-run" && method === "POST") {
        const r = await runReport(request, env, { ...deps, spec: body.spec, hasCap });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "report-save" && method === "POST") {
        const r = await saveReport(request, env, { ...deps, reportId: body.reportId, name: body.name, spec: body.spec, shared: body.shared === true, deleted: body.deleted === true, hasCap });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "reports-saved" && method === "GET") {
        const r = await listSavedReports(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "report-csv" && method === "GET") {
        const r = await reportCsv(request, env, { ...deps, reportId: url.searchParams.get("reportId") || "", hasCap });
        if (r.ok) return csvOut(r.csv, r.filename);
        return json(r, r.status || 502, request);
      }
      if (sub === "verify-order" && method === "POST") {
        const r = await verifyOrder(request, env, { ...deps, orderId: body.orderId, outcome: body.outcome, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "verification-queue" && method === "GET") {
        const r = await verificationQueue(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", rulePack: getRulePack() });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "dispense" && method === "POST") {
        const r = await dispenseOrder(request, env, { ...deps, orderId: body.orderId, quantity: body.quantity, batch: body.batch, expiry: body.expiry, destination: body.destination, location: body.location, takeHome: body.takeHome === true, at: body.at, idempotencyKey: body.idempotencyKey || null,
          isControlled, witnessId: body.witnessId, witnessCheck, quarantineCheck: (drug, code, batch) => quarantineRefusal(deps, drug, code, batch) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "dispense-return" && method === "POST") {
        const r = await returnDispense(request, env, { ...deps, dispenseId: body.dispenseId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "dispenses" && method === "GET") {
        const r = await listDispenses(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "" });
        // The pharmacy label's size and clock: the pharmacy role does not read the ward list that carries them.
        if (r.ok) r.labels = wsqLabelSettings(wOrg);
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "handover" && method === "POST") {
        const r = await giveHandover(request, env, { ...deps, encounterId: body.encounterId, sbar: body.sbar || body, givenAt: body.givenAt, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "receive-handover" && method === "POST") {
        const r = await receiveHandover(request, env, { ...deps, handoverId: body.handoverId, note: body.note, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "handovers" && method === "GET") {
        // LT-22: each handover names its patient, ward and bed (one read per patient, not per row).
        const r = await listHandovers(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", state: url.searchParams.get("state") || "", withPatients: true });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "fluid" && method === "POST") {
        const r = await recordFluid(request, env, { ...deps, encounterId: body.encounterId, patientId: body.patientId, entries: body.entries, recordedAt: body.recordedAt, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "balance" && method === "GET") {
        const r = await fluidBalance(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer" && method === "POST") {
        const r = await transferPatient(request, env, { ...deps, encounterId: body.encounterId, ward: body.ward, bed: body.bed, reason: body.reason, movedAt: body.movedAt, emergencyOverride: body.emergencyOverride === true, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "code-set-import" && method === "POST") {
        const r = await importCodeSet(request, env, { ...deps, system: body.system, csv: body.csv, fileName: body.fileName, licenceConfirmed: body.licenceConfirmed === true });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "code-sets" && method === "GET") {
        const r = await listCodeSets(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "growth-table-import" && method === "POST") {
        const r = await importGrowthTables(request, env, { ...deps, referenceName: body.referenceName, method: body.method, csv: body.csv, fileName: body.fileName, licenceConfirmed: body.licenceConfirmed === true, withdraw: body.withdraw === true });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "growth-tables" && method === "GET") {
        const r = await listGrowthTables(request, env, { ...deps });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "code-search" && method === "GET") {
        const r = await searchCodes(request, env, { ...deps, system: url.searchParams.get("system") || "", q: url.searchParams.get("q") || "", limit: url.searchParams.get("limit") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "expected-discharge" && method === "POST") {
        const r = await setExpectedDischarge(request, env, { ...deps, encounterId: body.encounterId, expectedDate: body.expectedDate, reason: body.reason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "bed-arrival" && method === "POST") {
        const r = await recordBedArrival(request, env, { ...deps, encounterId: body.encounterId, at: body.at, reason: body.reason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "initial-assessment" && method === "POST") {
        const r = await markInitialAssessment(request, env, { ...deps, encounterId: body.encounterId, noteId: body.noteId, reason: body.reason, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "admission-times" && method === "GET") {
        const r = await admissionTimes(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "expected-discharge-history" && method === "GET") {
        const r = await expectedDischargeHistory(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-request" && method === "POST") {
        const r = await requestTransfer(request, env, { ...deps, encounterId: body.encounterId, toUnit: body.toUnit, toWard: body.toWard, toBed: body.toBed, reason: body.reason, urgency: body.urgency, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-respond" && method === "POST") {
        const r = await respondTransfer(request, env, { ...deps, requestId: body.requestId, decision: body.decision, reason: body.reason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-assign-bed" && method === "POST") {
        const r = await assignTransferBed(request, env, { ...deps, requestId: body.requestId, bed: body.bed, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-execute" && method === "POST") {
        const r = await executeTransfer(request, env, { ...deps, requestId: body.requestId, expectedVersion: body.expectedVersion, emergencyOverride: body.emergencyOverride === true, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-cancel" && method === "POST") {
        const r = await cancelTransfer(request, env, { ...deps, requestId: body.requestId, reason: body.reason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "discharge-milestone" && method === "POST") {
        const r = await recordDischargeMilestone(request, env, { ...deps, encounterId: body.encounterId, step: body.step, at: body.at, reason: body.reason, patientDelayMinutes: body.patientDelayMinutes, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "discharge-progress" && method === "GET") {
        // The rows name their patients; those reads audit together, as patient-flow's do.
        const audits = bufferReadAudits(deps.recordDeps.repository);
        const r = await dischargeProgress(request, env, { ...deps, recordDeps: { ...deps.recordDeps, repository: audits.repository }, withPatients: true, days: url.searchParams.get("days") || "" });
        try { await audits.flush(); }
        catch { return json({ ok: false, error: "audit_write_failed", message: "Discharge progress was read but could not be recorded in the audit trail, so it is not shown. Try again." }, 502, request); }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-centre-request" && method === "POST") {
        const r = await createInboundTransfer(request, env, { ...deps, facility: body.facility, contactName: body.contactName, contactPhone: body.contactPhone, facilityRef: body.facilityRef, ageYears: body.ageYears, sex: body.sex, clinicalSummary: body.clinicalSummary, requestedService: body.requestedService, requestedUnit: body.requestedUnit, urgency: body.urgency, receivedAt: body.receivedAt, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-centre-decide" && method === "POST") {
        const r = await decideInboundTransfer(request, env, { ...deps, requestId: body.requestId, decision: body.decision, reason: body.reason, mrn: body.mrn, identityConfirmed: body.identityConfirmed === true, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-centre-cancel" && method === "POST") {
        const r = await cancelInboundTransfer(request, env, { ...deps, requestId: body.requestId, reason: body.reason, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "transfer-centre" && method === "GET") {
        // Accepted calls name their patients; those reads audit together.
        const audits = bufferReadAudits(deps.recordDeps.repository);
        const r = await listInboundTransfers(request, env, { ...deps, recordDeps: { ...deps.recordDeps, repository: audits.repository }, days: url.searchParams.get("days") || "" });
        try { await audits.flush(); }
        catch { return json({ ok: false, error: "audit_write_failed", message: "Transfer centre requests were read but could not be recorded in the audit trail, so they are not shown. Try again." }, 502, request); }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub.indexOf("education-") === 0) {
        if (sub === "education-leaflets" && method === "GET") {
          const r = await listLeaflets(request, env, { ...deps, state: url.searchParams.get("state") || "" });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "education-attachments" && method === "GET") {
          const r = await listAttachments(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "" });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "education-leaflet-save" && method === "POST") {
          const r = await saveLeaflet(request, env, { ...deps, leafletId: body.leafletId, expectedVersion: body.expectedVersion, title: body.title, language: body.language, body: body.body, tags: body.tags, idempotencyKey: body.idempotencyKey || null });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "education-leaflet-import-starter" && method === "POST") {
          const r = await importStarterLeaflets(request, env, { ...deps });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "education-leaflet-approve" && method === "POST") {
          const r = await approveLeaflet(request, env, { ...deps, leafletId: body.leafletId, expectedVersion: body.expectedVersion });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "education-leaflet-retire" && method === "POST") {
          const r = await retireLeaflet(request, env, { ...deps, leafletId: body.leafletId, reason: body.reason });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "education-attach" && method === "POST") {
          const r = await attachLeaflet(request, env, { ...deps, encounterId: body.encounterId, leafletId: body.leafletId, leafletVersion: body.leafletVersion, idempotencyKey: body.idempotencyKey || null });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "education-detach" && method === "POST") {
          const r = await detachLeaflet(request, env, { ...deps, encounterId: body.encounterId, itemId: body.itemId, reason: body.reason });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
      }
      if (sub.indexOf("staff-message") === 0) {
        /* Escalation is a fixed push (no patient, ward or text) to members of the addressed roles, only when this hospital
         * turned push alerts on. Never SMS, WhatsApp or email. */
        const push = alertsEnabled(wOrg) ? (ids, msg) => pushToIdentities(env, wOrg, ids, msg) : null;
        const members = () => ORG.listMembers(env, wOrgId);
        if (sub === "staff-messages" && method === "GET") {
          const r = await listStaffMessages(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", unit: url.searchParams.get("unit") || "", view: url.searchParams.get("view") || "" });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "staff-message-send" && method === "POST") {
          const r = await sendStaffMessage(request, env, { ...deps, threadId: body.threadId, patientId: body.patientId, encounterId: body.encounterId, unit: body.unit, subject: body.subject, body: body.body, toRoles: body.toRoles, toPeople: body.toPeople, urgent: body.urgent === true, push, members, idempotencyKey: body.idempotencyKey || null });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "staff-message-people" && method === "GET") {
          const r = await listMessagePeople(request, env, { ...deps, members });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "staff-message-edit" && method === "POST") {
          const r = await editStaffMessage(request, env, { ...deps, messageId: body.messageId, body: body.body, expectedVersion: body.expectedVersion });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "staff-message-recall" && method === "POST") {
          const r = await recallStaffMessage(request, env, { ...deps, messageId: body.messageId, reason: body.reason, expectedVersion: body.expectedVersion });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "staff-message-read" && method === "POST") {
          const r = await markThreadRead(request, env, { ...deps, threadId: body.threadId });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
        if (sub === "staff-message-escalate" && method === "POST") {
          const r = await escalateStaffMessage(request, env, { ...deps, messageId: body.messageId, push, members });
          return json(r, r.ok ? 200 : (r.status || 502), request);
        }
      }
      if (sub === "transfer-requests" && method === "GET") {
        const r = await listTransferRequests(request, env, { ...deps, ward: url.searchParams.get("ward") || "", encounterId: url.searchParams.get("encounterId") || "" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "beds" && method === "GET") {
        // The ward's bed list is ORG configuration. With none configured the board reports what is
        // occupied and says it cannot know what is free, rather than reporting zero free beds.
        const r = await bedBoard(request, env, { ...deps, ward: url.searchParams.get("ward") || "", beds: (wsqCfg && wsqCfg.beds) || null });
        const masked = await mtpNameMask(deps, can(wAz.role, CAPS.REGISTER_MTP), sub, r);
        return json(masked, masked.ok ? 200 : (masked.status || 502), request);
      }
      if (sub === "criticals" && method === "GET") {
        // names=1 (the hospital-wide boards, LT-28): each row names its patient, ward and bed; those reads audit together.
        const withPatients = url.searchParams.get("names") === "1";
        const audits = withPatients ? bufferReadAudits(deps.recordDeps.repository) : null;
        const r = await listCriticalLoops(request, env, {
          ...deps, ...(audits ? { recordDeps: { ...deps.recordDeps, repository: audits.repository } } : {}),
          patientId: url.searchParams.get("patientId") || "", state: url.searchParams.get("state") || "",
          policy: (wsqCfg && wsqCfg.criticalEscalation) || null, withPatients,
        });
        if (audits) {
          try { await audits.flush(); }
          catch { return json({ ok: false, error: "audit_write_failed", message: "Critical results were read but could not be recorded in the audit trail, so they are not shown. Try again." }, 502, request); }
        }
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "flag-critical" && method === "POST") {
        // Opens the loops for a report that has already been recorded. Separate from ingestion on
        // purpose: a result is written by whoever received it, and the loop is opened against the
        // report on the record rather than against whatever a caller happened to send.
        const r = await openCriticalLoops(request, env, {
          ...deps, reportId: body.reportId,
          // The site's limits, never a request parameter: a caller who could pass these could decide
          // a potassium of 7 was not critical by asking differently.
          limits: (wsqCfg && wsqCfg.criticalLimits) || null,
          // S3 P0: the StewardMD app push channel when this hospital turned alerts on
          // (wardsynq.alerts.push.enabled); otherwise none, and every opened loop honestly records
          // NO_CHANNEL rather than a silent "sent".
          notifyDeps: notifyDepsFor(env, wOrg, mig.tenantId, deps.recordDeps.repository),
          idempotencyKey: body.idempotencyKey || null,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "alert-status" && method === "GET") {
        const test = await readTest(deps.recordDeps.repository, mig.tenantId).then(testState, () => null);
        const r = await alertDeliveryStatus({ test, repository: deps.recordDeps.repository, tenantId: mig.tenantId, wsqCfg, actorId: actor.id, smsMissing: smsSetup(env, wOrg).missing, orgId: wOrg.id, directory: directoryFromEnv(env), readers: staffReaders(env, wOrg) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* A test alert to the administrator's own phone. The hospital's alerts read "not yet tested" until the person
       * holding that phone confirms it there (POST /api/push/notice/<nid>/confirm). */
      if (sub === "alert-test" && method === "POST") {
        const r = await sendTestAlert({ repository: deps.recordDeps.repository, tenantId: mig.tenantId, orgId: wOrg.id, actorId: actor.id, directory: directoryFromEnv(env),
          sendToTokens: async (ids, msg) => sendNativeToTokens(env, await nativeTokensById(env, ids), msg) });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* Owner 2026-09-15: a ward with nobody on duty is visible BEFORE an alert happens. ?ward= one ward; blank = every
       * ward the hospital knows (rota units, wards, bed lists). A failed read is 502, never zeros. */
      if (sub === "alert-cover" && method === "GET") {
        try {
          const readers = staffReaders(env, wOrg);
          const want = String(url.searchParams.get("ward") || "").trim();
          /* LT-04: how many shifts the rota defines, so a ward nobody covers can tell an admin WHAT to set up
           * (define shifts, or assign staff to them). null = could not be read; never read as none. */
          const [members, duty, st, wards, shiftList] = await Promise.all([readers.members(), readers.onDuty(""), readers.dutyStatuses(), want ? [want] : ROSTER.wardChoices(env, wOrg), ROSTER.listShifts(env, wOrgId).catch(() => null)]);
          const nowMs = Date.now();
          const policy = (wsqCfg && wsqCfg.criticalEscalation) || null;
          const shiftsDefined = shiftList && shiftList.ok ? shiftList.shifts.filter((s) => s.active !== false).length : null;
          /* Whether an alert would reach a phone at all, for the standing notice on the ward and critical results
           * screens. Counts only. Each part that cannot be read is "unknown", never "working". */
          const [duties, test] = await Promise.all([
            dutyPhones({ orgId: wOrg.id, directory: directoryFromEnv(env), readers }, policy, want).catch(() => ({ ok: false })),
            readTest(deps.recordDeps.repository, mig.tenantId).then(testState, () => null)]);
          const phoneAlerts = { state: phoneAlertState({ enabled: alertsEnabled(wOrg), configured: nativePushEnabled(env), duty: duties, test }), onDuty: duties.ok ? duties.onDuty : null, withPhone: duties.ok ? duties.withPhone : null, testedAt: (test && test.confirmedAt) || null };
          return json({ ok: true, phoneAlerts, wards: wards.map((w) => wardAlertCover({ policy, members, duty: duty.onDuty, statuses: st.statuses, unit: w, nowMs })), partial: !!(duty.partial || st.partial), shiftsDefined }, 200, request);
        } catch (e) {
          return json({ ok: false, error: "duty_read_failed", message: "Who is on duty could not be read. Do not read this as nobody on duty." }, 502, request);
        }
      }
      if (sub === "acknowledge" && method === "POST") {
        const r = await acknowledgeCritical(request, env, {
          ...deps, loopId: body.loopId, action: body.action, close: !!body.close,
          idempotencyKey: body.idempotencyKey || null,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* P1.6 THE NURSE'S WORKLIST: every patient on the ward with overdue and soon-due doses (from the MAR
       * schedule) and the early-warning score (NEWS2/PEWS), sickest and most overdue first. Composed from the
       * same functions the chart uses, so it can never disagree with the chart. A patient whose schedule or
       * score could not be read is listed with that failure, never shown as "nothing due". */
      if (sub === "nurse-worklist" && method === "GET") {
        /* LT-21: about a minute to load, and only the first 60 patients. Every patient's schedule, score and nursing
         * columns are separate audited reads, and each audit row waited its turn on the hash chain; they are now
         * written together before the answer (bufferReadAudits), and every admitted patient is listed. */
        const audits = bufferReadAudits(deps.recordDeps.repository);
        const wdeps = { ...deps, recordDeps: { ...deps.recordDeps, repository: audits.repository } };
        const roster = await listWard(request, env, { ...wdeps, ward: url.searchParams.get("ward") || "" });
        if (!roster || !roster.ok) { await audits.flush().catch(() => {}); return json(roster || { ok: false, error: "ward_unavailable" }, (roster && roster.status) || 502, request); }
        const nowMs = Date.now();
        const patients = roster.patients || [];
        const sched = { marTimes: (wsqCfg && wsqCfg.marTimes) || null, offsetMinutes: Number.isFinite(wsqCfg && wsqCfg.utcOffsetMinutes) ? wsqCfg.utcOffsetMinutes : undefined, timeZone: (wsqCfg && wsqCfg.timeZone) || undefined, graceMinutes: Number.isFinite(wsqCfg && wsqCfg.marGraceMinutes) ? wsqCfg.marGraceMinutes : undefined };
        const rows = await Promise.all(patients.map(async (p) => {
          const row = { patientId: p.patientId, patient: p, overdue: null, dueSoon: null, news2: null, problems: [] };
          try {
            const s = await marSchedule(request, env, { ...wdeps, ...sched, patientId: p.patientId, from: new Date(nowMs - 12 * 3600e3).toISOString(), to: new Date(nowMs + 4 * 3600e3).toISOString() });
            if (s && s.ok) { row.overdue = s.due.filter((d) => d.overdue).length; row.dueSoon = s.due.filter((d) => !d.status && Date.parse(d.dueAt) >= nowMs).length; if (s.unreadDoses) row.problems.push(s.warning); }
            else row.problems.push("medication schedule could not be read");
          } catch { row.problems.push("medication schedule could not be read"); }
          try {
            const n = await news2ForPatient(request, env, { ...wdeps, patientId: p.patientId, scale: "" });
            // An unscorable result carries no number: 0 would read as "well" for a patient simply not observed.
            if (n && n.ok && n.score) row.news2 = n.score.scorable === false ? { total: null, risk: null, scorable: false } : { total: n.score.total != null ? n.score.total : null, risk: n.score.risk || null, scorable: true };
            else row.problems.push("early-warning score could not be worked out");
            if (n && n.ok) row.paging = n.paging;
          } catch { row.problems.push("early-warning score could not be worked out"); }
          return row;
        }));
        /* Nursing columns (nursing.js): assigned nurse, open/overdue tasks, obs due. A piece that could not be read
         * is null with a problem on the row, never 0 or "not due". */
        const nursing = await nursingWard(request, env, { ...wdeps, patients: patients.map((p) => ({ patientId: p.patientId, encounterId: p.encounterId })) }).catch(() => new Map());
        for (const row of rows) {
          const n = nursing.get(row.patientId);
          // The NEWS2 module's own "high" band, or anything that should have been paged and was not. The words say what
          // was really sent (deterioration-alerts.js): escalating a patient nobody was paged for is still the nurse's call.
          row.escalation = row.news2 && row.news2.scorable && (row.news2.risk === "high" || (row.paging && row.paging.paged === false))
            ? { score: row.news2.total, risk: row.news2.risk, text: "NEWS2 " + row.news2.total + " (" + row.news2.risk + "). " + ((row.paging && row.paging.say) || "Whether anyone was paged could not be read. Do not assume somebody was.") } : null;
          if (!n) { row.assignment = null; row.tasksOpen = null; row.tasksOverdue = null; row.vitals = null; row.problems.push("nursing assignment, tasks and observation schedule could not be read"); continue; }
          row.assignment = n.assignment; row.tasksOpen = n.tasksOpen; row.tasksOverdue = n.tasksOverdue; row.vitals = n.vitals;
          row.problems.push(...n.problems);
        }
        /* Who can be assigned: active staff who can record observations. Labels only, for the assign picker. */
        const staff = await ORG.listMembers(env, wOrgId).catch(() => null);
        const RISK = { high: 0, medium: 1, "low-medium": 2, low: 3 };
        rows.sort((a, b) => (b.problems.length > 0) - (a.problems.length > 0)
          || ((RISK[a.news2 && a.news2.risk] ?? 9) - (RISK[b.news2 && b.news2.risk] ?? 9))
          || ((b.overdue || 0) - (a.overdue || 0)));
        // Nothing read above is handed out before its audit rows are written; a failed write is this request's failure.
        try { await audits.flush(); }
        catch { return json({ ok: false, error: "audit_write_failed", message: "The worklist was read but could not be recorded in the audit trail, so it is not shown. Try again." }, 502, request); }
        const partial = !!roster.partial;
        return json({ ok: true, rows, me: actor.id, staff: staff ? staff.filter((m) => m.active !== false && can(m.role, CAPS.EMR_VITALS)).map((m) => ({ identity: m.identity, label: m.email || m.identity, role: m.role })) : null, total: rows.length, partial, ...(partial ? { partialWarning: roster.partialWarning } : {}) }, 200, request);
      }
      if (sub === "schedule" && method === "GET") {
        const r = await marSchedule(request, env, {
          ...deps,
          patientId: url.searchParams.get("patientId") || "",
          from: url.searchParams.get("from") || "", to: url.searchParams.get("to") || "",
          // The ward's own round times and clock. Org configuration, never a request parameter: a
          // caller who could pass these could move every dose on the chart by asking differently.
          marTimes: (wsqCfg && wsqCfg.marTimes) || null,
          offsetMinutes: Number.isFinite(wsqCfg && wsqCfg.utcOffsetMinutes) ? wsqCfg.utcOffsetMinutes : undefined,
          /* The hospital's IANA zone, when it has one. It WINS over the offset for named ward times,
           * because a site that observes DST has no single correct offset to be given. */
          timeZone: (wsqCfg && wsqCfg.timeZone) || undefined,
          graceMinutes: Number.isFinite(wsqCfg && wsqCfg.marGraceMinutes) ? wsqCfg.marGraceMinutes : undefined,
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "problem" && method === "POST") {
        const r = await recordProblem(request, env, { ...deps, problem: body.problem || body, idempotencyKey: body.idempotencyKey || null });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "problems" && method === "GET") {
        const r = await listProblems(request, env, { ...deps, patientId: url.searchParams.get("patientId") || "", includeInactive: url.searchParams.get("includeInactive") === "1" });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* LT-32: the checklist is decided here, not on the screen. Deferring the bill needs a reason; an
       * override for open orders or pending results needs a reason AND a treating clinician (emr.treat),
       * decided server-side and handed to the domain as a fact, never taken from the body. */
      if ((sub === "discharge" && method === "POST") || (sub === "discharge-checklist" && method === "GET")) {
        const tf = await wsqTariff(env, wOrgId, wsqCfg);
        const canOverride = (await ORG.authorizeOrg(env, actor, wOrgId, CAPS.EMR_TREAT)).ok === true;
        const common = { ...deps, tariff: tf.table, tariffError: tf.error, canOverride };
        const r = sub === "discharge-checklist"
          ? await readDischargeChecklist(request, env, { ...common, encounterId: url.searchParams.get("encounterId") || "" })
          : await dischargePatient(request, env, { ...common, encounterId: body.encounterId, dischargedAt: body.dischargedAt, disposition: body.disposition,
            destination: body.destination, dispositionNote: body.dispositionNote, billDeferredReason: body.billDeferredReason, overrideReason: body.overrideReason,
            continueOrderIds: body.continueOrderIds, idempotencyKey: body.idempotencyKey || null });
        if (sub === "discharge" && r.ok && r.written) abdmStayHook(body.encounterId, "discharge");
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "discharge-summary" && method === "GET") {
        // Reading the summary is reading the chart. Drafting one WRITES, so it stays emr.treat;
        // opening the screen must not require the authority to author a clinical document.
        const r = await readDischargeSummary(request, env, { ...deps, encounterId: url.searchParams.get("encounterId") || "", patientId: url.searchParams.get("patientId") || "" });
        /* Whether THIS viewer may author and sign. Told to the screen so it can offer only what the
         * person can actually do, instead of showing a Sign button that is certain to be refused.
         * It is a display fact, not a grant: drafting and signing re-check the capability and the
         * signing credential on their own routes regardless of what the screen chose to render. */
        if (r.ok) r.canAuthor = (await ORG.authorizeOrg(env, actor, wOrgId, CAPS.EMR_TREAT)).ok === true;
        if (r.ok) r.print = wsqPrintSettings(wOrg);
        const masked = await mtpNameMask(deps, can(wAz.role, CAPS.REGISTER_MTP), sub, r);
        return json(masked, masked.ok ? 200 : (masked.status || 502), request);
      }
      if (sub === "discharge-summary" && method === "POST") {
        const r = await draftDischargeSummary(request, env, { ...deps, encounterId: body.encounterId, patientId: body.patientId, dischargedAt: body.dischargedAt, sections: body.sections, idempotencyKey: body.idempotencyKey || null, medicoLegalFor });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "sign-discharge-summary" && method === "POST") {
        const r = await signDischargeSummary(request, env, { ...deps, encounterId: body.encounterId, idempotencyKey: body.idempotencyKey || null });
        if (r.ok && r.signed) abdmStayHook(body.encounterId, "summary-signed");
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      /* G2 conflict review (ward.js offline view, ward-offline.js). Only somebody who could have made the write
       * may record what happens to it: the kind names the capability, and a note also accepts the hospital's
       * noteWriterRoles exactly as /ward/note does. Audited before the device drops or re-sends anything. */
      if (sub === "offline-resolve" && method === "POST") {
        const kind = String(body.kind || "");
        const kindCap = { vitals: CAPS.EMR_VITALS, icu: CAPS.EMR_VITALS, fluid: CAPS.EMR_VITALS, "nursing-task-done": CAPS.EMR_VITALS, note: CAPS.EMR_TREAT, mar: CAPS.MED_ADMINISTER }[kind];
        if (!kindCap) return json({ ok: false, error: "unknown_kind" }, 422, request);
        let kAz = await ORG.authorizeOrg(env, actor, wOrgId, kindCap);
        if (!kAz.ok && kind === "note") {
          const roles = (wsqCfg && Array.isArray(wsqCfg.noteWriterRoles) ? wsqCfg.noteWriterRoles : []).map((x) => String(x || "").trim());
          if (roles.indexOf(String(wAz.role || "")) >= 0) kAz = wAz;
        }
        if (!kAz.ok) return json(azRefusal(kAz), 403, request);
        const r = await recordOfflineChoice(request, env, { ...deps, kind, choice: body.choice, idempotencyKey: body.idempotencyKey, patientId: body.patientId,
          error: body.error, expectedVersion: body.expectedVersion, currentVersion: body.currentVersion, reason: body.reason, createdAt: body.createdAt });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      if (sub === "mar" && method === "POST") {
        const r = await administerStep(request, env, {
          ...deps, action: body.action, orderId: body.orderId, dueAt: body.dueAt, expectedOrderVersion: body.expectedOrderVersion,
          patient: body.patient, scan: body.scan, reason: body.reason, witnessId: body.witnessId, aloneReason: body.aloneReason, uncheckedReason: body.uncheckedReason,
          // CLIN-18: the witness's own staff PIN, checked like a PIN sign-in (same hash, lockout and audit), never stored.
          witnessPinCheck: (id, pin) => verifyWitnessPin({ getMemberAuth: (x) => ORG.getMemberAuth(env, wOrgId, x),
            recordAttempt: (a, nx) => ORG.recordMemberPinAttempt(env, wOrgId, a.identity, nx),
            audit: (who, action, detail) => ORG.auditLogin(env, wOrgId, who, action, [detail, deviceLabel(request.headers.get("user-agent"))].filter(Boolean).join(" · ")) }, id, pin),
          witnessPin: body.witnessPin,
          rulePack: getRulePack(), highAlertDrugs: (wsqCfg && wsqCfg.highAlertDrugs) || [],
          idempotencyKey: body.idempotencyKey || null, isControlled, witnessCheck,
          // CLIN-11: the ward's own round times and clock, exactly as /ward/schedule is given them.
          schedule: { marTimes: (wsqCfg && wsqCfg.marTimes) || null, offsetMinutes: Number.isFinite(wsqCfg && wsqCfg.utcOffsetMinutes) ? wsqCfg.utcOffsetMinutes : undefined, timeZone: (wsqCfg && wsqCfg.timeZone) || undefined },
        });
        return json(r, r.ok ? 200 : (r.status || 502), request);
      }
      return json({ ok: false, error: "not_found" }, 404, request);
    }

    if (seg === "patient") {
      const body = method === "POST" ? await readBody(request) : {};
      const pOrg = url.searchParams.get("orgId") || body.orgId || "";
      /* THE ONE PATIENT LOOKUP behind every carrier - card QR, Ni-Key tag, wristband barcode, typed
       * StewardID. Same authority as reading the queue: anybody who can see who is waiting can find
       * the patient in front of them. A bad or revoked number is SAID, never resolved to someone else
       * (functions/_opd_patient_store.js resolveStewardId). */
      if (sub === "resolve" && method === "GET") {
        const az = await ORG.authorizeOrg(env, actor, pOrg, CAPS.QUEUE_VIEW);
        if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
        const r = await PAT.resolveStewardId(env, pOrg, url.searchParams.get("id") || "");
        return json(r, r.ok ? 200 : r.error === "not_a_steward_id" ? 422 : r.error === "revoked" ? 410 : 404, request);
      }
      /* Find a patient by name, phone, MRN or StewardID: the check-in sheet's "Find existing patient". Same authority as
       * resolve (anybody who can see the queue). Results carry name and mobile, so never logged or cached. */
      if (sub === "search" && method === "GET") {
        const az = await ORG.authorizeOrg(env, actor, pOrg, CAPS.QUEUE_VIEW);
        if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
        const r = await PAT.searchPatients(env, pOrg, url.searchParams.get("q") || "");
        return json(r, 200, request);
      }
      /* A lost or replaced card is revoked HERE, once, for every device. The desk issues cards, so the
       * desk's authority revokes them, and always with a reason. */
      if (sub === "revoke" && method === "POST") {
        const az = await ORG.authorizeOrg(env, actor, pOrg, CAPS.QUEUE_ADD);
        if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
        const r = await PAT.revokeStewardId(env, pOrg, body.stewardId, body.reason, actor.id || "");
        return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 422, request);
      }
      if (sub === "register" && method === "POST") {
        const az = await ORG.authorizeOrg(env, actor, pOrg, CAPS.QUEUE_ADD);
        /* Say WHICH refusal this is. authorizeOrgAccess already distinguishes org_not_found,
         * not_a_member, forbidden (with the role) and out_of_scope - and this threw all of it away
         * and answered a bare "forbidden". So a nurse whose membership had defaulted to "viewer"
         * saw check-in fail with nothing to act on, and neither she nor the owner could tell that
         * from being in the wrong clinic or not signed in. The reason names the fix. */
        if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
        const org = await ORG.getOrg(env, pOrg);
        if (!org) return json({ ok: false, error: "org_not_found" }, 404, request);
        /* D14: a desk registering a patient FOR THE QUEUE in a hospital that numbers per department is told
         * before an MR number is issued that the token cannot be given, rather than registering the patient
         * and then failing to queue them. "pool" (the front desk) needs the picked department; "session" (a
         * doctor's own queue) may take it from its room or session, so only a picked one is checked here.
         * The queue add itself checks again: this is the early answer, not the authority. */
        if (body.forQueue && org.tokens && org.tokens.scope === "department") {
          const pre = resolveTokenDepartment(await ORG.listDepartments(env, pOrg), org.tokens, { departmentId: body.departmentId });
          const why = pre.badId ? "department_not_found" : (!pre.department && body.forQueue === "pool") ? "token_department_required"
            : pre.department ? tokenScope(org.tokens, pre.department).error : null;
          if (why) return json({ ok: false, error: why, message: TOKEN_SAY[why], errors: { departmentId: TOKEN_SAY[why] } }, 422, request);
        }
        /* S6 A5: an ABHA verified or created at the desk comes with abdm-desk.js's proof. It is checked BEFORE the
         * MR number is issued, so an ABHA that already belongs to another patient here stops the registration
         * instead of making a second chart (TAGGING_UNIQUEPATIENTID_UNIQUEABHANUMBER). A typed ABHA has no proof
         * and is registered as typed, exactly as before. */
        let verifiedAbha = null, abhaTenant = null;
        if (body.abhaProof) {
          const abhaMig = await wsqForcedMigration(env, org);
          abhaTenant = abhaMig && !abhaMig.error ? abhaMig.tenantId : null;
          const chk = await checkVerifiedAbha(env, { orgId: pOrg, tenantId: abhaTenant, body });
          if (!chk.ok) return json(chk, chk.status || 422, request);
          verifiedAbha = chk.abha;
        }
        const r = await PAT.registerPatient(env, org, body, actor.id || "");
        /* The binding follows the MR number. Its outcome travels beside the registration's; a failure is said. */
        if (r.ok && verifiedAbha) r.abhaLink = await linkVerifiedAbha(env, { tenantId: abhaTenant, actorId: actor.id, mrn: r.mrn, abha: verifiedAbha, patient: body });
        /* A PATIENT WHO IS ALREADY REGISTERED STILL NEEDS A CLINICAL RECORD MASTER.
         *
         * This used to return here on "duplicate" / "mrn_taken", which is right for the form (the
         * receptionist is told the patient exists) but left a real hole: if the record write ever
         * failed once - a timeout, a refusal, a tenant not yet migrated - the patient existed in the
         * register with a name and a number, and had no Patient master at all. The ward list joins
         * names off that master, so the bed showed a record id instead of a human being, forever:
         * re-registering was the obvious repair and it was refused before it could repair anything.
         *
         * So a duplicate now RECONCILES. The registration itself is still refused and still reported
         * exactly as before; what changes is that the already-stored patient is read back and its
         * record master is written if it is missing. The write is the same idempotent one the first
         * registration does (unchanged records are skipped), so repeating it costs nothing and
         * cannot invent a second identity - the id is derived from the MR number. */
        if (!r.ok) {
          const dupMrn = (r.duplicateOf && r.duplicateOf.mrn) || (r.error === "mrn_taken" ? (body.mrn || "") : "");
          if (!dupMrn) return json(r, 200, request);
          const existing = await PAT.getPatient(env, pOrg, dupMrn).catch(() => null);
          if (!existing) return json(r, 200, request);
          const dupMig = (await wsqForcedMigration(env, org)) || await registrationMigration(env, { orgId: pOrg }, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow });
          if (!dupMig || dupMig.error || dupMig.mode === "off") return json(r, 200, request);
          const rec = await registerPatientRecord(request, env, {
            migration: dupMig,
            registration: { mrn: existing.mrn, mrSource: existing.mrSource, pending: existing.pending, patient: existing },
            actorDeps: wsqActorDeps(env, { orgForTenant: () => org }), recordDeps: wsqRecordDeps(env, dupMig.tenantId),
          }).catch((e) => ({ ok: false, error: "record_write_failed", detail: String((e && e.message) || e) }));
          // The registration outcome is unchanged. The reconcile is reported alongside it.
          return json(Object.assign({}, r, { reconciled: rec }), 200, request);
        }
        // WardSynQ record: the patient-identity migration (functions/_wardsynq/migrate-registration.js).
        // The MR number above is ALREADY allocated by this point in every mode — that allocation is
        // the one thing this migration is told to never touch. Off (every tenant today): none of this
        // runs and the response is exactly what it always was. A wardsynq-mode org forces this
        // authoritative directly (org already fetched above) — no global flag, same reasoning as the
        // timeline handler's four migrations.
        const wsqReg = await wsqForcedMigration(env, org);
        if (wsqReg && wsqReg.error) return json({ ok: false, error: wsqReg.error, mrn: r.mrn }, 409, request);
        const mig = wsqReg || await registrationMigration(env, { orgId: pOrg }, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow });
        if (mig.mode !== "off") {
          const rec = await registerPatientRecord(request, env, { migration: mig, registration: { mrn: r.mrn, mrSource: r.mrSource, pending: r.pending, patient: r.patient }, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId) });
          if (mig.mode === "authoritative" && !rec.ok) {
            // The MR number is already spent and is not un-spent here (see the file header for why).
            // What "authoritative" changes is that this failure is reported, not swallowed.
            return json({ ok: false, error: "record_refused", mrn: r.mrn, wardsynq: rec }, rec.status || 502, request);
          }
          return json(Object.assign({}, r, { wardsynq: rec }), 200, request);
        }
        return json(r, 200, request);
      }
      if (sub === "get" && method === "GET") {
        const az = await ORG.authorizeOrg(env, actor, pOrg, CAPS.QUEUE_VIEW);
        if (!az.ok) return json({ ok: false, error: "forbidden" }, 403, request);
        const p = await PAT.getPatient(env, pOrg, url.searchParams.get("mrn") || "");
        /* MTP Regulations 2003 reg 7 (register-routes.js mtpNameMask): in a current MTP episode the front desk sees the
         * Admission Register serial number, not the woman's name, unless the reader keeps the MTP register. */
        if (p && !can(az.role, CAPS.REGISTER_MTP)) {
          const pOrgRec = await ORG.getOrg(env, pOrg);
          const pMig = pOrgRec && pOrgRec.mode === "wardsynq" ? await wsqForcedMigration(env, pOrgRec) : null;
          if (pMig && !pMig.error && pMig.tenantId) {
            let rows;
            try { rows = await wsqRecordDeps(env, pMig.tenantId).repository.latestByType(pMig.tenantId, registerTypeOf("mtp"), REGISTER_MAX, { newest: true }); }
            catch { return json({ ok: false, error: "record_read_failed", message: "Whether a name must be withheld (MTP Regulations reg 7) could not be checked, so the patient was not shown." }, 502, request); }
            const cfg = pOrgRec.wardsynq || {};
            const ep = mtpEpisodes(rows, hospitalToday(Date.now(), { offsetMinutes: Number.isFinite(cfg.utcOffsetMinutes) ? cfg.utcOffsetMinutes : 330, timeZone: cfg.timeZone || "" })).get(patientIdForMrn(p.mrn));
            if (ep) return json({ ok: true, patient: { ...p, name: ep[0].serial, nameWithheld: "MTP Regulations 2003 reg 7" } }, 200, request);
          }
        }
        return json(p ? { ok: true, patient: p } : { ok: false, error: "not_found" }, 200, request);
      }
      // The hospital EMR issued a real MR for someone queued on a provisional id.
      if (sub === "link-mrn" && method === "POST") {
        const az = await ORG.authorizeOrg(env, actor, pOrg, CAPS.QUEUE_ADD);
        if (!az.ok) return json({ ok: false, error: "forbidden" }, 403, request);
        return json(await PAT.linkHospitalMrn(env, pOrg, body.provisionalMrn || "", body.mrn || "", body.mrSource || "ghis", actor.id || ""), 200, request);
      }
      return json({ ok: false, error: "not_found" }, 404, request);
    }

    // ---- Clinic operations: BILLING station (lean MVP). /api/queue/bill/<action>. Inert unless
    // CLINIC_BILLING_ENABLED=1. Every action is org-scoped + capability-gated + audited server-side. ----
    if (seg === "bill") {
      if (!BILL.billingEnabled(env)) return json({ ok: false, error: "billing_disabled" }, 200, request);
      const body = method === "POST" ? await readBody(request) : {};
      const bOrg = url.searchParams.get("orgId") || body.orgId || "";
      const capFor = {
        patient: method === "POST" ? CAPS.QUEUE_ADD : CAPS.ORDER_READ,
        order: CAPS.ORDER_CREATE, orders: CAPS.ORDER_READ, queue: CAPS.BILLING_VIEW,
        tariff: method === "POST" ? CAPS.STAFF_ADMIN : CAPS.BILLING_VIEW,
        invoice: method === "POST" ? CAPS.BILLING_CHARGE : CAPS.BILLING_VIEW, pay: CAPS.BILLING_CHARGE, receipt: CAPS.BILLING_CHARGE, receipts: CAPS.BILLING_VIEW, refund: CAPS.BILLING_CHARGE,   // OPD plan item 9: the cashier who takes money gives it back, with a reason
        // Day-end shift report: read-only takings by tender for the cashier closing the drawer.
        shift: CAPS.BILLING_VIEW,
        // Pharmacy station: read what is owed, and hand it over. Separate caps from billing on purpose -
        // the person releasing medicines is never the person taking the money.
        pharmacy: CAPS.ORDER_READ, dispense: CAPS.ORDER_DISPENSE
      };
      const need = capFor[sub]; if (!need) return json({ ok: false, error: "not_found" }, 404, request);
      const bAz = await ORG.authorizeOrg(env, actor, bOrg, need);
      if (!bAz.ok) return json({ ok: false, error: "forbidden" }, 403, request);
      const aid = actor.id || "";
      if (sub === "patient" && method === "POST") { const org = await ORG.getOrg(env, bOrg); return json(await BILL.registerPatient(env, bOrg, (org && org.code) || bOrg, { name: body.name, mobile: body.mobile, sex: body.sex, ageYears: body.ageYears, actor: aid }), 200, request); }
      if (sub === "patient" && method === "GET") { const p = await BILL.getPatient(env, bOrg, url.searchParams.get("id") || ""); return json(p ? Object.assign({ ok: true }, p) : { ok: false, error: "not_found" }, 200, request); }
      if (sub === "order" && method === "POST") { const bo = await ORG.getOrg(env, bOrg); return json(await BILL.createOrder(env, bOrg, body, aid, { freeReviewDays: (bo && bo.wardsynq && bo.wardsynq.freeReviewDays) || 0 }), 200, request); }
      if (sub === "orders" && method === "GET") {
        const patientId = url.searchParams.get("patientId") || "";
        const status = url.searchParams.get("status") || "";
        const orders = await BILL.ordersForPatient(env, bOrg, patientId, status).catch(() => []);
        return json({ ok: true, orders }, 200, request);
      }
      if (sub === "tariff" && method === "GET") {
        const items = await BILL.listTariff(env, bOrg).catch(() => []);
        return json({ ok: true, items }, 200, request);
      }
      if (sub === "queue" && method === "GET") {
        const bQ = await BILL.billingQueue(env, bOrg);
        const org = await ORG.getOrg(env, bOrg).catch(() => null);
        let opdPatients = [];
        if (org) {
          try {
            const bd = await boardForOrg(env, org, url.searchParams.get("date") || "");
            const seen = new Set();
            const addTkt = (t) => {
              if (!t || seen.has(t.id)) return;
              seen.add(t.id);
              const tMrn = t.mrn || t.ghisPatientId || "";
              const patientOrders = (bQ.orders || []).filter((o) => o.patientId === t.id || (tMrn && o.patientId === tMrn));
              const unbilledTot = patientOrders.reduce((s, o) => s + (o.unitPrice || 0) * (o.qty || 1), 0);
              opdPatients.push({
                id: t.id,
                mrn: tMrn,
                name: t.name || "Patient",
                mobile: t.mobile || "",
                token: t.token || "",
                status: t.status || "registered",
                department: t.department || "",
                roomId: t.roomId || "",
                unbilledCount: patientOrders.length,
                unbilledTotal: unbilledTot
              });
            };
            (bd.pool || []).forEach(addTkt);
            (bd.rooms || []).forEach((rm) => (rm.tickets || []).forEach(addTkt));
          } catch (e) {}
        }
        return json({ ok: true, ...bQ, opdPatients, cap: BILL.QUEUE_CAP }, 200, request);
      }
      if (sub === "tariff" && method === "POST") return json(await BILL.upsertTariff(env, bOrg, body, aid), 200, request);
      if (sub === "invoice" && method === "POST") {
        /* BNSS 2023 s.397 (legal review D.4.2): the OPD clinic invoice is locked like the ward invoice while a rape, acid
         * attack or POCSO medico-legal case is open for the patient. The clinic's patient is the hospital's OPD number, the
         * same one the ward knows as patientIdForMrn. A register that cannot be read refuses the invoice too. */
        const bOrgRec = await ORG.getOrg(env, bOrg);
        if (bOrgRec && bOrgRec.mode === "wardsynq" && String(body.patientId || "").trim()) {
          const bMig = await wsqForcedMigration(env, bOrgRec);
          if (!bMig || bMig.error || !bMig.tenantId) return json({ ok: false, error: "mlc_register_unreadable", message: "Whether treatment must be free of cost (BNSS s.397) could not be checked, so no invoice was raised.", written: 0 }, 502, request);
          const bDeps = { migration: bMig, recordDeps: wsqRecordDeps(env, bMig.tenantId), actor: { id: aid } };
          let free = null;
          for (const pid of [...new Set([String(body.patientId).trim(), patientIdForMrn(body.patientId)].filter(Boolean))]) {
            const cases = await listRegisterEntries({ ...bDeps, kind: "mlc", patientId: pid });
            if (!cases.ok) return json({ ok: false, error: "mlc_register_unreadable", message: "Whether treatment must be free of cost (BNSS s.397) could not be checked, so no invoice was raised.", written: 0 }, 502, request);
            free = free || cases.entries.find((e) => e.fields && e.fields.status === "open" && FREE_TREATMENT.includes(e.fields.category)) || null;
          }
          if (free) return json({ ok: false, error: "free_treatment_bnss_397", serial: free.serial, message: "BNSS s.397: this patient's medico-legal case requires first aid and medical treatment free of cost, so no invoice is raised.", written: 0 }, 409, request);
        }
        return json(await BILL.createInvoice(env, bOrg, body.patientId || "", aid), 200, request);
      }
      if (sub === "invoice" && method === "GET") { const inv = await BILL.getInvoice(env, bOrg, url.searchParams.get("id") || ""); return json(inv ? Object.assign({ ok: true }, inv) : { ok: false, error: "not_found" }, 200, request); }
      if (sub === "pay" && method === "POST") return json(await BILL.payInvoice(env, bOrg, body.invoiceId || "", body.method || "cash", aid, body.split), 200, request);
      if (sub === "receipts" && method === "GET") return json({ ok: true, receipts: await BILL.paidInvoices(env, bOrg, url.searchParams.get("patientId") || "") }, 200, request);
      if (sub === "receipt" && method === "POST") {
        const rc = await BILL.issueReceipt(env, bOrg, body.invoiceId || "", aid, body.print === true);
        if (!rc.ok) return json(rc, rc.error === "not_found" ? 404 : 422, request);
        const rcOrg = await ORG.getOrg(env, bOrg);
        const rcBrand = await brandingFor(env, bOrg).catch(() => null);
        const own = (rcOrg && rcOrg.publicPage) || {};   // address and phone as the clinic typed them for its own page
        rc.receipt.clinic = { name: (rcBrand && rcBrand.clinicName) || (rcOrg && rcOrg.name) || "", hasLogo: !!(rcBrand && rcBrand.ext), address: own.address || "", phone: own.phone || "" };
        return json(rc, 200, request);
      }
      if (sub === "refund" && method === "POST") { const rf = await BILL.refundOrder(env, bOrg, body.orderId || "", body.reason, aid); return json(rf, rf.ok ? 200 : rf.error === "not_found" ? 404 : 422, request); }
      if (sub === "shift" && method === "GET") {
        const rep = await BILL.shiftReport(env, bOrg).catch((e) => { if (e && e.status === 507) throw e; return null; });
        return json(rep ? Object.assign({ ok: true }, rep) : { ok: false, error: "shift_unreadable", message: "Today's takings could not be read. Do not read this as zero collected." }, 200, request);
      }
      if (sub === "pharmacy" && method === "GET") return json({ ok: true, ...(await BILL.pharmacyQueue(env, bOrg)), cap: BILL.QUEUE_CAP }, 200, request);
      if (sub === "dispense" && method === "POST") return json(await BILL.dispenseOrder(env, bOrg, body.orderId || "", aid, { patientId: body.patientId || "", encounterId: body.encounterId || "" }), 200, request);
      return json({ ok: false, error: "not_found" }, 404, request);
    }

    // Role + capabilities, so the client can adapt its UI (server still re-checks every mutation).
    /* TWO-STEP SIGN-IN, SELF-SERVICE. Always the caller's OWN account: the identity comes from the
     * session, never the body, so nobody can switch it on or off for someone else. Hospital staff
     * accounts only; a StewardMD account's sign-in is managed by its own identity provider. Losing the
     * phone is handled by an admin's Reset access, which clears it. */
    if (seg === "mfa") {
      if (actor.kind !== "staff") return json({ ok: false, error: "staff_accounts_only", message: "Two-step sign-in here is for hospital staff accounts." }, 403, request);
      const reply = (r) => json(r, r.ok ? 200 : r.error === "member_not_found" ? 404 : r.error === "locked" ? 429 : 422, request);
      if (method === "GET" && sub === "status") return reply(await ORG.mfaStatus(env, actor.orgId, actor.id));
      if (method === "POST" && sub === "enrol") return reply(await ORG.beginMfaEnrol(env, actor.orgId, actor.id, actor.id));
      const mb = method === "POST" ? await readBody(request) : {};
      if (method === "POST" && sub === "confirm") return reply(await ORG.confirmMfaEnrol(env, actor.orgId, actor.id, mb.code));
      if (method === "POST" && sub === "disable") return reply(await ORG.disableMfa(env, actor.orgId, actor.id, mb.code));
      if (method === "GET" && sub === "signins") return reply(await ORG.recentSignIns(env, actor.orgId, actor.id));
      // Ends every session of this account, the one making the request included.
      if (method === "POST" && sub === "signout-all") {
        const so = await ORG.signOutEverywhere(env, actor.orgId, actor.id);
        if (so.ok) { const u = await unbindMemberDevices(env, actor.orgId, actor.id, actor.id); if (!u.ok) return json({ ok: false, error: u.error, applied: true, message: "Signed out everywhere, but this account's phones could not be removed from critical-result alerts. Try again." }, 502, request); }
        return reply(so);
      }
      return json({ ok: false, error: "not_found" }, 404, request);
    }
    if (method === "GET" && seg === "whoami") {
      // For non-owner/non-doctor identities, the real role is org-scoped (q_members), not the global viewer.
      let role = actor.role, orgId = actor.orgId || url.searchParams.get("orgId") || actor.hospitalId || "", orgOwner = false;
      // For EVERY identity kind, not only staff: an account that is an invited member (or the owner)
      // of the hospital holds that hospital's role, and a console that read the global "doctor" role
      // instead hid the Admin Center from the person who owns the hospital. The server still
      // re-checks every mutation; this only tells the UI what to offer.
      if (orgId) { const az = await ORG.authorizeOrg(env, actor, orgId, null); if (az.ok && az.role) role = az.role; orgOwner = !!(az.ok && az.owner); }
      const smdId = actor.kind === "firebase" ? await ORG.userSmdId(env, actor.id, actor.email) : "";   // StewardMD ID per account
      let orgCode = "", orgName = ""; const o = orgId ? await ORG.getOrg(env, orgId) : null;
      if (o) { orgCode = o.code || ""; orgName = o.name || ""; }
      let brand = null;
      try { if (orgId) brand = await brandingFor(env, orgId); } catch (e) {}
      const effectiveOrgName = (brand && brand.clinicName) || orgName || "";
      const hasLogo = !!(brand && brand.ext);
      const doctorName = (o && o.doctorName) || (actor.name && actor.name !== "Doctor" ? actor.name : "");
      return json({ ok: true, role: role, caps: capsFor(role), kind: actor.kind, orgId: orgId, orgCode: orgCode, orgName: effectiveOrgName, hasLogo: hasLogo, mode: (o && o.mode) || "native", telehealth: TELE.telehealthSettings(o, env).on, smdId: smdId, name: actor.name, doctorName: doctorName, hospitalId: actor.hospitalId || "", billing: BILL.billingEnabled(env),
        // UI hints for Remove hospital only; POST /org/delete re-checks both.
        ...(orgOwner ? { orgOwner: true } : {}), ...(actor.isOwner === true ? { platformOwner: true } : {}), ...(actor.mfaSetupOnly ? { twoStepRequired: true } : {}) }, 200, request);
    }

    // ---- org / rooms / members config (Phase 3: multi-tenant, isolation-gated) ----
    if (method === "GET" && seg === "orgs") {
      if (actor.kind === "staff" && actor.orgId) {
        // A PIN/email staff session is minted for ONE hospital.
        const org = await ORG.getOrg(env, actor.orgId);
        if (!org) return json({ ok: true, orgs: [] }, 200, request);
        const az = await ORG.authorizeOrg(env, actor, actor.orgId, null);
        return json({ ok: true, orgs: [Object.assign({}, publicOrg(org), { memberRole: az.role || "viewer" })] }, 200, request);
      }
      // Owner orgs (an account) + orgs where this identity is an invited MEMBER (q_members, by id or
      // email - see authorizeOrg's own uid-then-email fallback), for any authenticated identity: an
      // account, a Cloudflare Access user or a GHIS employee whose membership spans hospitals. Owner
      // wins on a collision (a member row on an org this account also owns must never demote the
      // doctor's own view of it to their staff role).
      const owned = actor.kind === "firebase" ? (await ORG.listOrgsForOwner(env, actor.id)).map((o) => Object.assign({}, publicOrg(o), { memberRole: "owner" })) : [];
      const member = await ORG.listOrgsForMember(env, [actor.id, actor.email]);
      const byId = new Map();
      for (const o of member) byId.set(o.id, o);
      for (const o of owned) byId.set(o.id, o);
      return json({ ok: true, orgs: Array.from(byId.values()) }, 200, request);
    }
    /* STAFF ROSTERING (_roster.js rules, _roster_store.js storage). Staff data, never the patient record.
     * Everyone in the hospital may see the rota and act on their OWN leave and swaps (identity from the
     * session, never the body); defining shifts, assigning, removing and approving are the admin's. */
    /* THE HOSPITAL'S BOOKS (wardsynq-accounting.js rules, _accounts_store.js storage). Reading the books is
     * billing.view; posting, reversing, changing the chart and closing a period are the admin's. */
    /* FORM DEFINITIONS (hospital configuration). Saving drafts and publishing are the admin's; anyone in the
     * hospital may list them, because the ward screen needs the published forms to offer. */
    if (seg === "forms") {
      const fb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || fb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, method === "POST" ? CAPS.STAFF_ADMIN : CAPS.QUEUE_VIEW);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const out = (r) => json(r, r.ok ? 200 : 422, request);
      if (method === "GET" && sub === "definitions") return out(await FORMS.listDefinitions(env, orgId));
      if (method === "POST" && sub === "draft") return out(await FORMS.saveDraft(env, orgId, fb.definition, actor.id));
      if (method === "POST" && sub === "publish") return out(await FORMS.publishForm(env, orgId, fb.key, actor.id));
      return json({ ok: false, error: "not_found" }, 404, request);
    }
    /* CLINICAL PATHWAY DEFINITIONS (P2.12, _pathways_store.js). Hospital configuration: reading drafts, saving,
     * publishing and retiring are all the admin's. Clinicians read published pathways through /ward/pathways. */
    if (seg === "pathways") {
      const pb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || pb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const out = (r) => json(r, r.ok ? 200 : r.error === "not_found" || r.error === "no_draft" ? 404 : 422, request);
      if (method === "GET" && sub === "definitions") { const all = await PATHWAYS.listAll(env, orgId); return out({ ok: true, published: all.published, drafts: all.drafts }); }
      if (method === "POST" && sub === "draft") return out(await PATHWAYS.saveDraft(env, orgId, pb.definition, actor.id));
      if (method === "POST" && sub === "publish") return out(await PATHWAYS.publish(env, orgId, pb.key, actor.id));
      if (method === "POST" && sub === "retire") return out(await PATHWAYS.retire(env, orgId, pb.key, pb.version, pb.reason, actor.id));
      return json({ ok: false, error: "not_found" }, 404, request);
    }
    if (seg === "accounts") {
      const ab = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || ab.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, method === "POST" || sub === "income-expense" ? CAPS.STAFF_ADMIN : CAPS.BILLING_VIEW);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const out = (r) => json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 422, request);
      const q = (k) => url.searchParams.get(k) || "";
      if (method === "GET" && sub === "chart") return out(await ACCOUNTS.getChart(env, orgId));
      if (method === "GET" && sub === "trial-balance") return out(await ACCOUNTS.trialBalanceAt(env, orgId, q("to")));
      if (method === "GET" && sub === "ledger") return out(await ACCOUNTS.ledger(env, orgId, q("account"), q("from"), q("to")));
      if (method === "GET" && sub === "periods") return out(await ACCOUNTS.periods(env, orgId));
      if (method === "GET" && sub === "income-expense") return out(await ACCOUNTS.incomeExpense(env, orgId, q("from"), q("to")));
      if (method === "POST" && sub === "account") return out(await ACCOUNTS.saveAccount(env, orgId, ab, actor.id));
      if (method === "POST" && sub === "entry") return out(await ACCOUNTS.postEntry(env, orgId, ab, actor.id));
      if (method === "POST" && sub === "reverse") return out(await ACCOUNTS.reverseEntry(env, orgId, ab.entryId, ab.date, ab.reason, actor.id));
      if (method === "POST" && sub === "close-period") return out(await ACCOUNTS.closePeriodFor(env, orgId, ab.period, actor.id));
      return json({ ok: false, error: "not_found" }, 404, request);
    }
    if (seg === "roster") {
      const rb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || rb.orgId || "";
      const ADMIN_SUBS = new Set(["shift", "assign", "unassign", "leave-decide", "swap-approve", "leave-pending", "swap-pending", "duty", "draft-publish"]);
      const az = await ORG.authorizeOrg(env, actor, orgId, ADMIN_SUBS.has(sub) ? CAPS.STAFF_ADMIN : CAPS.QUEUE_VIEW);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const me = actor.id;
      const out = (r) => json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 422, request);
      /* SELF-MARKED DUTY (owner 2026-09-15). The caller's OWN status only: the identity is the caller's membership in
       * THIS hospital, read from the credential (a StewardMD account by uid or email), never from the body. Only the
       * ward team (nurse, resident, consultant roles) may mark it: nobody else is on the level-2 ladder by duty. */
      if (sub === "duty-status" && (method === "GET" || method === "POST")) {
        const m = az.owner ? null : (await ORG.getMembership(env, orgId, actor.id)) || (actor.email ? await ORG.getMembership(env, orgId, actor.email) : null);
        if (!m || !m.identity || !wardTeamGroupOf(m.role)) {
          /* LT-04: READING is not refused. The ward home asks every signed-in member (an admin included) for
           * their own duty status; a 403 there was a console error on every ward open. The answer says this
           * role has no duty status to show. Marking duty (POST) stays the ward team's alone. */
          if (method === "GET") return json({ ok: true, notWardTeam: true, role: (m && m.role) || az.role || null, status: null }, 200, request);
          return json({ ok: false, error: "not_ward_team", message: `Only nurses, residents and consultants (${Object.values(WARD_TEAM_ROLES).flat().join(", ")}) mark themselves on or off duty. Your role here is "${(m && m.role) || az.role || "none"}".` }, 403, request);
        }
        // A body naming anybody is asking to set another person's status: refused, never quietly applied to the caller.
        if (method === "POST" && rb.identity !== undefined && String(rb.identity) !== m.identity) return json({ ok: false, error: "not_your_status", message: "You can only mark your own duty status." }, 403, request);
        const dOrg = await ORG.getOrg(env, orgId);
        if (method === "GET") return out(await ROSTER.myDutyStatus(env, dOrg, m.identity));
        const r = await ROSTER.setDutyStatus(env, dOrg, m.identity, { status: rb.status, unit: rb.unit });
        return json(r, r.ok ? 200 : r.error === "duty_status_not_saved" ? 503 : 422, request);
      }
      if (method === "GET" && sub === "duty") return out(await ROSTER.dutyByWard(env, await ORG.getOrg(env, orgId), await ORG.listMembers(env, orgId)));
      if (method === "GET" && sub === "shifts") return out(await ROSTER.listShifts(env, orgId));
      if (method === "GET" && sub === "mine") return out(await ROSTER.mine(env, orgId, me));
      if (method === "GET" && sub === "coverage") {
        const members = await ORG.listMembers(env, orgId);
        const roleOf = (id) => ((members.find((m) => m.identity === id) || {}).role || "");
        return out(await ROSTER.coverageFor(env, orgId, url.searchParams.get("from") || "", url.searchParams.get("to") || "", roleOf));
      }
      if (method === "GET" && sub === "on-duty") {
        const o = await ORG.getOrg(env, orgId);
        return out(await ROSTER.onDuty(env, orgId, url.searchParams.get("unit") || "", o && o.wardsynq && o.wardsynq.utcOffsetMinutes != null ? o.wardsynq.utcOffsetMinutes : 330));
      }
      if (method === "GET" && sub === "leave-pending") return out(await ROSTER.pendingLeave(env, orgId));
      if (method === "GET" && sub === "swap-pending") return out(await ROSTER.pendingSwaps(env, orgId));
      if (method === "POST" && sub === "shift") return out(await ROSTER.saveShift(env, orgId, rb, me));
      if (method === "POST" && sub === "assign") return out(await ROSTER.assign(env, orgId, rb, me));
      // P4: a draft roster (GET /ward/staffing-draft) becomes the rota only here, each entry checked again, all or nothing.
      if (method === "POST" && sub === "draft-publish") return out(await ROSTER.publishDraft(env, orgId, rb.entries, me));
      if (method === "POST" && sub === "unassign") return out(await ROSTER.unassign(env, orgId, rb.assignmentId, rb.reason, me));
      if (method === "POST" && sub === "leave-request") return out(await ROSTER.requestLeave(env, orgId, me, rb));
      if (method === "POST" && sub === "leave-decide") return out(await ROSTER.decideLeave(env, orgId, rb.leaveId, rb.approve === true, me));
      if (method === "POST" && sub === "swap-propose") return out(await ROSTER.proposeSwap(env, orgId, me, rb.assignmentId, rb.to));
      if (method === "POST" && sub === "swap-respond") return out(await ROSTER.respondSwap(env, orgId, me, rb.swapId, rb.accept === true));
      if (method === "POST" && sub === "swap-approve") return out(await ROSTER.approveSwap(env, orgId, rb.swapId, rb.approve === true, me));
      return json({ ok: false, error: "not_found" }, 404, request);
    }
    /* D10: CLINICAL SEED DATA SIGN-OFF. GET /seed/status lists every seed item with its sign-off state: the
     * platform owner, or a hospital's staff.admin (?orgId=) so an admin can see what is still unapproved. POST
     * /seed/signoff records one item's sign-off and is the PLATFORM OWNER's act only (a StewardMD owner
     * account, never a hospital role), in the name the owner's decision gives, for the exact content the
     * signer was shown (its fingerprint), with an explicit attestation. The record and its audit row are one
     * commit; a record is created once and never rewritten. Nothing here is PHI. */
    if (seg === "seed" && (sub === "status" || sub === "signoff")) {
      const records = () => SEEDSTORE.listSignoffs(env);
      if (sub === "status" && method === "GET") {
        if (!actor.isOwner) {
          const az = await ORG.authorizeOrg(env, actor, url.searchParams.get("orgId") || "", CAPS.STAFF_ADMIN);
          if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
        }
        let held;
        try { held = await records(); } catch (e) { return json({ ok: false, error: "signoffs_unreadable", message: "The sign-off records could not be read, so no item can be shown as signed." }, 503, request); }
        return json({ ok: true, signatory: SEED.SIGNATORY, canSign: !!(actor.kind === "firebase" && actor.isOwner), lists: await SEED.seedStatus(held) }, 200, request);
      }
      if (sub === "signoff" && method === "POST") {
        if (!(actor.kind === "firebase" && actor.isOwner)) return json({ ok: false, error: "platform_owner_only", message: "Clinical seed data is signed off by the StewardMD platform owner only." }, 403, request);
        const sb = await readBody(request);
        const list = SEED.seedLists().find((l) => l.id === sb.listId);
        const item = list && list.items.find((i) => i.id === sb.itemId);
        if (!item) return json({ ok: false, error: "not_found", message: "No such seed item." }, 404, request);
        if (sb.attest !== true) return json({ ok: false, error: "attestation_required", message: "Confirm that you have reviewed this item's content." }, 422, request);
        if (String(sb.signatory || "").trim() !== SEED.SIGNATORY) return json({ ok: false, error: "wrong_signatory", message: "Clinical seed data is signed off by " + SEED.SIGNATORY + "." }, 422, request);
        const hash = await SEED.fingerprint(item.content);
        if (sb.contentHash !== hash) return json({ ok: false, error: "content_changed", message: "This item's content is not what was shown for signing. Reload and review it again." }, 409, request);
        const at = new Date().toISOString();
        const version = list.seedVersion + "#" + hash.slice(0, 12);
        const rec = { listId: list.id, itemId: item.id, contentHash: hash, version, signedBy: SEED.SIGNATORY, signedByAccount: actor.id, signedAt: at,
          text: "Signed off by " + SEED.SIGNATORY + ", " + at.slice(0, 10) + ", version " + version };
        const id = SEED.signoffId(list.id, item.id, hash);
        try { await SEEDSTORE.createSignoff(env, id, rec, actor.id); }
        catch (e) {
          if (e && e.code === "precondition") return json({ ok: false, error: "already_signed", message: "This exact content is already signed off." }, 409, request);
          return json({ ok: false, error: "signoff_not_saved", message: "The sign-off was not saved. Nothing was recorded; try again." }, 503, request);
        }
        return json({ ok: true, signoff: { id, ...rec } }, 200, request);
      }
      return json({ ok: false, error: "not_found" }, 404, request);
    }
    /* R4-4: critical limits, delta limits, autoverification, MAR times and note templates (clinical-content-settings.js), one card
     * each on Admin > Hospital. The formulary pattern: a dry run item by item, any problem refuses the whole save, a commit writes
     * only the dry run's result (confirmCount, planId) with a reason and the name of who signed the values off, audited and read
     * back. staff.admin AND the key's clinical capability (CAP_FOR). /org/update refuses these keys. */
    if (seg === "org" && sub === "clinical-settings" && parts[2]) {
      const key = parts[2];
      if (!CONTENT.CONTENT_KEYS.includes(key) || parts[3]) return json({ ok: false, error: "not_found" }, 404, request);
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      if (capsFor(az.role).indexOf(CONTENT.CAP_FOR[key]) < 0) return json({ ok: false, error: "forbidden", role: az.role, need: [CAPS.STAFF_ADMIN, CONTENT.CAP_FOR[key]], message: 'Your role here is "' + az.role + '", which cannot change this setting. It needs staff administration and ' + CONTENT.CAP_FOR[key] + " (the admin role)." }, 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Clinical settings belong to a WardSynQ hospital." }, 409, request);
      const w = o.wardsynq || {};
      const signOff = (w[CONTENT.SIGNOFF_KEY] && w[CONTENT.SIGNOFF_KEY][key]) || null;
      if (method === "GET") {
        const chk = CONTENT.checkContent(key, w[key]);
        return json({ ok: true, key, configured: w[key] != null, saved: w[key] == null ? CONTENT.emptyOf(key) : w[key], problems: chk.problems, signOff, reference: CONTENT.referenceFor(key) }, 200, request);
      }
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      if (cb.value === undefined) return json({ ok: false, error: "value_required", message: "Send the whole setting. Nothing was saved." }, 422, request);
      const plan = await CONTENT.planContent(key, w[key], cb.value);
      const report = { step: "preview", key, planId: plan.planId, counts: plan.counts, changeCount: plan.changeCount, rows: plan.rows };
      if (!plan.ok) return json({ ok: false, error: "invalid_clinical_content", message: "Nothing was saved. Every item with a problem is listed with the reason; correct them and run the dry run again.", ...report }, 422, request);
      if (cb.commit !== true) return json({ ok: true, ...report }, 200, request);
      if (!plan.changeCount) return json({ ok: true, ...report, step: "done", written: 0 }, 200, request);
      const reason = String(cb.reason || "").trim().slice(0, 200), signedOffBy = String(cb.signedOffBy || "").trim().slice(0, 120);
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why this setting is being changed. Nothing was saved.", ...report }, 422, request);
      if (!signedOffBy) return json({ ok: false, error: "signoff_required", message: "Name who signed these values off clinically (a person and role, or a committee). Nothing was saved.", ...report }, 422, request);
      if (Number(cb.confirmCount) !== plan.changeCount || String(cb.planId || "") !== plan.planId) return json({ ok: false, error: "preview_changed", message: "The setting or the changes differ from the dry run. Run the dry run again; nothing was saved.", ...report }, 409, request);
      const record = { signedOffBy, reason, by: actor.id, at: new Date().toISOString(), planId: plan.planId };
      await ORG.updateOrg(env, orgId, { wardsynq: { [key]: plan.value, [CONTENT.SIGNOFF_KEY]: { ...(w[CONTENT.SIGNOFF_KEY] || {}), [key]: record } } }, actor.id,
        { action: "org:clinical_content", meta: CONTENT.auditMeta(key, plan, reason, signedOffBy) });
      const back = ((await ORG.getOrg(env, orgId)) || {}).wardsynq || {};
      if (JSON.stringify(back[key]) !== JSON.stringify(plan.value) || !back[CONTENT.SIGNOFF_KEY] || JSON.stringify(back[CONTENT.SIGNOFF_KEY][key]) !== JSON.stringify(record))
        return json({ ok: false, error: "not_saved", message: "The setting did not read back as sent, so do not rely on it. Open it again and check." }, 502, request);
      return json({ ok: true, ...report, step: "done", written: plan.changeCount, signOff: record }, 200, request);
    }
    /* D11 A: the hospital's clinical settings template (Admin Center > Hospital). staff.admin reads and saves;
     * only a WardSynQ hospital has these settings. The read is what the screen shows as "what is saved". */
    if (seg === "org" && sub === "clinical-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Clinical settings belong to a WardSynQ hospital." }, 409, request);
      if (method === "GET") return json({ ok: true, settings: CLINICAL.readClinicalSettings(o.wardsynq), templates: CLINICAL.TEMPLATES, whenBlank: CLINICAL.WHEN_BLANK }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const tpl = cb.templateId ? CLINICAL.TEMPLATES[cb.templateId] : null;
      if (cb.templateId && !tpl) return json({ ok: false, error: "unknown_template", message: "There is no such template." }, 422, request);
      const { value, errors } = CLINICAL.validateClinicalSettings(cb.settings);
      if (Object.keys(errors).length) return json({ ok: false, error: "invalid_clinical_settings", errors, message: "Nothing was saved. " + Object.values(errors).join(" ") }, 422, request);
      const changed = CLINICAL.changedClinicalKeys(o.wardsynq, value);
      if (!changed.length) return json({ ok: true, changed: [], settings: CLINICAL.readClinicalSettings(o.wardsynq) }, 200, request);
      // The audit row names the settings changed and the template, never the values (a drug list is not needed to know who changed it).
      await ORG.updateOrg(env, orgId, { wardsynq: CLINICAL.mergeInto(o.wardsynq, value) }, actor.id,
        { action: "org:clinical_settings", meta: JSON.stringify({ changed, template: cb.templateId || null }) });
      const back = await ORG.getOrg(env, orgId);
      return json({ ok: true, changed, settings: CLINICAL.readClinicalSettings(back && back.wardsynq) }, 200, request);
    }
    /* P4 nursing-staffing: the hospital's staffing norms (nurse-staffing.js), on the Staff rota screen. staff.admin reads and
     * saves. WardSynQ ships no ratio: every unit type, dependency level and patients-per-nurse figure is the hospital's own,
     * checked against its risk tools and rota shifts. The audit row counts what changed, not the values. */
    if (seg === "org" && sub === "staffing-norms") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Staffing norms belong to a WardSynQ hospital." }, 409, request);
      const tools = (o.wardsynq && Array.isArray(o.wardsynq.riskTools) ? o.wardsynq.riskTools : []).map((t) => ({ id: t && t.id, name: t && t.name, bands: ((t && t.bands) || []).map((b) => b && b.band).filter(Boolean) }));
      const shifts = (await ROSTER.listShifts(env, orgId)).shifts.map((x) => ({ id: x.id, name: x.name, unit: x.unit }));
      const view = (cfg) => ({ ok: true, settings: readStaffingNorms(cfg), tools, shifts });
      if (method === "GET") return json(view(o.wardsynq), 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, errors } = validateStaffingNorms(cb.settings, o.wardsynq && o.wardsynq.riskTools, shifts.map((x) => x.id));
      if (errors.length) return json({ ok: false, error: "invalid_staffing_norms", errors, message: "Nothing was saved. " + errors.slice(0, 5).join(" ") }, 422, request);
      // The reporting year is saved on its own route with a reason, and is kept as it is when the norms are saved.
      await ORG.updateOrg(env, orgId, { wardsynq: { staffing: { ...value, reportingYearStartMonth: readStaffingNorms(o.wardsynq).reportingYearStartMonth } } }, actor.id, { action: "org:staffing_norms", meta: JSON.stringify({ wards: Object.keys(value.wardTypes).length, norms: value.norms.length, tool: !!value.dependencyToolId, icu: value.icuUnitTypes.length }) });
      const back = await ORG.getOrg(env, orgId);
      return json(view(back && back.wardsynq), 200, request);
    }
    /* R2-1 nabh-kpi-closure: the first month of the hospital's reporting year, for NABH #30 year to date (NABH does not say
     * calendar or financial year). staff.admin, a reason every time it changes; no default. */
    if (seg === "org" && sub === "reporting-year" && method === "POST") {
      const cb = await readBody(request);
      const orgId = cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "The reporting year belongs to a WardSynQ hospital." }, 409, request);
      const month = Number(cb.month), reason = String(cb.reason || "").trim();
      if (!Number.isInteger(month) || month < 1 || month > 12) return json({ ok: false, error: "month_invalid", message: "Choose the month the reporting year starts, 1 to 12. Nothing was saved." }, 422, request);
      const before = readStaffingNorms(o.wardsynq).reportingYearStartMonth;
      if (before === month) return json({ ok: true, changed: false, reportingYearStartMonth: month }, 200, request);
      if (reason.length < 5) return json({ ok: false, error: "reason_required", message: "Say why the reporting year is being changed (at least 5 characters). Nothing was saved." }, 422, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { staffing: { ...((o.wardsynq && o.wardsynq.staffing) || {}), reportingYearStartMonth: month } } }, actor.id, { action: "org:reporting_year", meta: JSON.stringify({ from: before, to: month, reason: reason.slice(0, 80) }) });
      const back = await ORG.getOrg(env, orgId);
      return json({ ok: true, changed: true, reportingYearStartMonth: readStaffingNorms(back && back.wardsynq).reportingYearStartMonth }, 200, request);
    }
    /* Blood donor selection criteria (donor-criteria.js, owner decision 2026-09-17 as corrected by the legal review): the
     * stricter of WHO 2012 and the law of the hospital's region is in force, and a hospital may only make a criterion
     * stricter. staff.admin reads and saves; the read shows each value in force and where it comes from. The audit row
     * names the criteria changed, not the values. */
    if (seg === "org" && sub === "blood-donor-criteria") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Donor criteria belong to a WardSynQ hospital." }, 409, request);
      const view = (cfg) => ({ ok: true, criteria: donorCriteriaFor(cfg, o.region), saved: (cfg && cfg.bloodDonorCriteria) || {} });
      if (method === "GET") return json(view(o.wardsynq), 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, errors } = validateDonorCriteria(cb.criteria, o.region);
      if (Object.keys(errors).length) return json({ ok: false, error: "invalid_donor_criteria", errors, message: "Nothing was saved. " + Object.values(errors).join(" ") }, 422, request);
      const flatOf = (x) => ({ ...x.values, ...Object.fromEntries(Object.entries(x.deferrals).map(([c2, d]) => [`deferrals.${c2}`, d.days])) });
      const before = flatOf(donorCriteriaFor(o.wardsynq, o.region)), after = flatOf(donorCriteriaFor({ bloodDonorCriteria: value }, o.region));
      const changed = Object.keys(after).filter((k) => before[k] !== after[k]);
      if (!changed.length && JSON.stringify((o.wardsynq && o.wardsynq.bloodDonorCriteria) || {}) === JSON.stringify(value)) return json({ ...view(o.wardsynq), changed: [] }, 200, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { bloodDonorCriteria: value } }, actor.id, { action: "org:blood_donor_criteria", meta: JSON.stringify({ changed }) });
      const back = await ORG.getOrg(env, orgId);
      return json({ ...view(back && back.wardsynq), changed }, 200, request);
    }
    /* Blood centre settings (blood-centre-rules.js, legal opinion 2026-09-17 section G): NAT required, shorter component
     * shelf lives, longer sample and record retention; never looser than the Rules. staff.admin reads and saves, the
     * same authority as the donor criteria; the audit row names the settings changed, not the values. */
    if (seg === "org" && sub === "blood-centre-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Blood centre settings belong to a WardSynQ hospital." }, 409, request);
      if (method === "GET") return json({ ok: true, centre: bloodCentreView(o.wardsynq) }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, errors } = validateBloodCentreSettings(cb.settings);
      if (Object.keys(errors).length) return json({ ok: false, error: "invalid_blood_centre_settings", errors, message: "Nothing was saved. " + Object.values(errors).join(" ") }, 422, request);
      const before = bloodCentreView(o.wardsynq).saved, flat = (x) => ({ natRequired: !!x.natRequired, sampleRetentionDays: x.sampleRetentionDays || null, recordRetentionYears: x.recordRetentionYears || null, ...Object.fromEntries(Object.entries(x.shelfHours || {}).map(([k, v]) => [`shelfHours.${k}`, v])) });
      const b1 = flat(before), a1 = flat(value);
      const changed = [...new Set([...Object.keys(b1), ...Object.keys(a1)])].filter((k) => (b1[k] == null ? null : b1[k]) !== (a1[k] == null ? null : a1[k]));
      if (!changed.length) return json({ ok: true, centre: bloodCentreView(o.wardsynq), changed: [] }, 200, request);
      /* The record period is retention.js's blood-centre class (floor five years), so it is saved there, not in bloodCentre. */
      const { recordRetentionYears, ...centre } = value, patch = { bloodCentre: centre };
      if (changed.includes("recordRetentionYears")) patch.retention = retentionWithRecordYears(o.wardsynq && o.wardsynq.retention, recordRetentionYears);
      await ORG.updateOrg(env, orgId, { wardsynq: patch }, actor.id, { action: "org:blood_centre_settings", meta: JSON.stringify({ changed }) });
      const back = await ORG.getOrg(env, orgId);
      return json({ ok: true, centre: bloodCentreView(back && back.wardsynq), changed }, 200, request);
    }
    /* gst-packages: the hospital's GST settings where the law is not settled (functions/_wardsynq/gst-settings.js), on
     * Admin > Price list. staff.admin reads and saves; a choice other than the review's default needs the chartered
     * accountant's opinion reference and date, every change needs a reason, and the audit row names the settings changed. */
    /* R4-5 follow-up: patient forms before a booked appointment (form-response.js intakeSettings), on Admin > Hospital. Off
     * unless set. staff.admin reads and saves with a reason; the audit names the change. /org/update refuses wardsynq.intake. */
    if (seg === "org" && sub === "intake-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Intake settings belong to a WardSynQ hospital." }, 409, request);
      const before = intakeSettings(o.wardsynq && o.wardsynq.intake);
      if (method === "GET") return json({ ok: true, settings: before }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const v = cb.settings && cb.settings.forAppointments;
      if (typeof v !== "boolean") return json({ ok: false, error: "invalid_intake_settings", message: "Say whether patient forms are offered before an appointment (true) or not (false). Nothing was saved." }, 422, request);
      if (v === before.forAppointments) return json({ ok: true, changed: [], settings: before }, 200, request);
      const reason = String(cb.reason || "").trim();
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why the intake settings are being changed. Nothing was saved." }, 422, request);
      const value = { ...((o.wardsynq && o.wardsynq.intake) || {}), forAppointments: v };
      await ORG.updateOrg(env, orgId, { wardsynq: { intake: value } }, actor.id, { action: "org:intake_settings", meta: JSON.stringify({ changed: ["forAppointments"], to: v, reason: reason.slice(0, 80) }) });
      const saved = intakeSettings((((await ORG.getOrg(env, orgId)) || {}).wardsynq || {}).intake);
      if (saved.forAppointments !== v) return json({ ok: false, error: "not_saved", message: "The setting did not read back as sent, so do not rely on it. Try again." }, 502, request);
      return json({ ok: true, changed: ["forAppointments"], settings: saved }, 200, request);
    }
    /* Video visits (functions/_telehealth.js), on Admin > Hospital. Off unless a video server is saved. staff.admin reads and
     * saves with a reason; the audit names the change; the answer carries publicServer so the screen can say the video then
     * passes through a server the hospital does not run. /org/update refuses wardsynq.telehealth. */
    if (seg === "org" && sub === "telehealth-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Video visit settings belong to a WardSynQ hospital." }, 409, request);
      const before = TELE.telehealthSettings(o, env);
      if (method === "GET") return json({ ok: true, settings: before }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      if (before.comingSoon) return json({ ok: false, error: "coming_soon", message: "Video visits are coming soon. Nothing was saved." }, 409, request);
      const p = TELE.providerFrom(cb.settings && cb.settings.baseUrl);
      if (!p.ok) {
        const say = { invalid_url: "That is not a web address.", https_required: "The video server address must start with https://.", plain_address_required: "Give the server address only, with no sign-in, ? or # part." };
        return json({ ok: false, error: p.error, message: (say[p.error] || "The video server address was not accepted.") + " Nothing was saved." }, 422, request);
      }
      if (p.baseUrl === before.baseUrl) return json({ ok: true, changed: [], settings: before }, 200, request);
      const reason = String(cb.reason || "").trim();
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why the video visit settings are being changed. Nothing was saved." }, 422, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { telehealth: { baseUrl: p.baseUrl } } }, actor.id, { action: "org:telehealth_settings", meta: JSON.stringify({ changed: ["baseUrl"], on: !!p.baseUrl, publicServer: p.publicServer, reason: reason.slice(0, 80) }) });
      const saved = TELE.telehealthSettings((await ORG.getOrg(env, orgId)) || {}, env);
      if (saved.baseUrl !== p.baseUrl) return json({ ok: false, error: "not_saved", message: "The setting did not read back as sent, so do not rely on it. Try again." }, 502, request);
      return json({ ok: true, changed: ["baseUrl"], settings: saved }, 200, request);
    }
    if (seg === "org" && sub === "gst-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "GST settings belong to a WardSynQ hospital." }, 409, request);
      if (method === "GET") return json({ ok: true, settings: readGstSettings(o.wardsynq) }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, errors } = validateGstSettings(cb.settings, o.wardsynq);
      if (Object.keys(errors).length) return json({ ok: false, error: "invalid_gst_settings", errors, message: "Nothing was saved. " + Object.values(errors).join(" ") }, 422, request);
      const changed = changedGstKeys(o.wardsynq, value);
      if (!changed.length) return json({ ok: true, changed: [], settings: readGstSettings(o.wardsynq) }, 200, request);
      const reason = String(cb.reason || "").trim();
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why the GST settings are being changed. Nothing was saved." }, 422, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { gst: value } }, actor.id,
        { action: "org:gst_settings", meta: JSON.stringify({ changed, reason: reason.slice(0, 80) }) });
      const back = await ORG.getOrg(env, orgId);
      return json({ ok: true, changed, settings: readGstSettings(back && back.wardsynq) }, 200, request);
    }
    /* rcm-claims-ops: the hospital's claims settings (functions/_wardsynq/claims-ops.js), on Admin > Price list: its own
     * denial reasons and the receivables ageing bands. staff.admin reads and saves; every change needs a reason and the
     * audit row names what changed. */
    /* R2-4: the hospital's reorder suggestion numbers (purchasing.js readReorderPolicy): window, lead time, safety days and
     * minimum days of data, all four or none, no default. staff.admin reads and saves with a reason; the audit names the change. */
    /* R3-4: the dialysis unit's stations, serology groups and dialyzer reuse maximum (dialysis.js), on the Dialysis unit
     * screen. No default for any of them (owner item O13). staff.admin reads and saves with a reason; the audit names what changed. */
    if (seg === "org" && sub === "dialysis-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Dialysis settings belong to a WardSynQ hospital." }, 409, request);
      if (method === "GET") return json({ ok: true, settings: readDialysisSettings(o.wardsynq) }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, errors } = validateDialysisSettings(cb.settings);
      if (Object.keys(errors).length) return json({ ok: false, error: "invalid_dialysis_settings", errors, message: "Nothing was saved. " + Object.values(errors).join(" ") }, 422, request);
      const before = (o.wardsynq && o.wardsynq.dialysis) || {};
      const changed = ["stations", "serologyGroups", "maxReuses"].filter((k) => JSON.stringify(before[k] == null ? null : before[k]) !== JSON.stringify(value[k] == null ? null : value[k]));
      if (!changed.length) return json({ ok: true, changed: [], settings: readDialysisSettings(o.wardsynq) }, 200, request);
      const reason = String(cb.reason || "").trim();
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why the dialysis settings are being changed. Nothing was saved." }, 422, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { dialysis: value } }, actor.id, { action: "org:dialysis_settings", meta: JSON.stringify({ changed, reason: reason.slice(0, 80) }) });
      const back = ((await ORG.getOrg(env, orgId)) || {}).wardsynq;
      if (JSON.stringify((back && back.dialysis) || null) !== JSON.stringify(value)) return json({ ok: false, error: "not_saved", message: "The settings did not read back as sent, so do not rely on them. Try again." }, 502, request);
      return json({ ok: true, changed, settings: readDialysisSettings(back) }, 200, request);
    }
    if (seg === "org" && sub === "reorder-policy") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Reorder settings belong to a WardSynQ hospital." }, 409, request);
      if (method === "GET") return json({ ok: true, policy: readReorderPolicy(o.wardsynq) }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, errors } = validateReorderPolicy(cb.policy);
      if (!value) return json({ ok: false, error: "invalid_reorder_policy", errors, message: "Nothing was saved. " + Object.values(errors).join(" ") }, 422, request);
      const before = readReorderPolicy(o.wardsynq);
      const changed = Object.keys(value).filter((k) => !before || before[k] !== value[k]);
      if (!changed.length) return json({ ok: true, changed: [], policy: before }, 200, request);
      const reason = String(cb.reason || "").trim();
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why the reorder settings are being changed. Nothing was saved." }, 422, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { reorderPolicy: value } }, actor.id, { action: "org:reorder_policy", meta: JSON.stringify({ changed, reason: reason.slice(0, 80) }) });
      const back = readReorderPolicy((await ORG.getOrg(env, orgId) || {}).wardsynq);
      if (JSON.stringify(back) !== JSON.stringify(value)) return json({ ok: false, error: "not_saved", message: "The settings did not read back as sent, so do not rely on them. Try again." }, 502, request);
      return json({ ok: true, changed, policy: back }, 200, request);
    }
    /* R3-2: the hospital's formulary (formulary-settings.js), on Admin > Hospital. The editor (POST /org/formulary, the whole
     * list) and the CSV load (POST /org/formulary-import) both dry run first, row by row; a commit writes only the dry run's
     * result (confirmCount, planId), refuses the whole save on any problem, needs a reason, and its audit row names the
     * entries. formulary.manage (O19): the pharmacy and admin hold it; hr, which holds staff.admin, does not. /org/update refuses the key. */
    if (seg === "org" && (sub === "formulary" || sub === "formulary-import")) {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.FORMULARY_MANAGE);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "The formulary belongs to a WardSynQ hospital." }, 409, request);
      const w = o.wardsynq || {};
      const current = Array.isArray(w.formulary) ? w.formulary : [];
      const flagNow = w.requireReasonOffFormulary === true;
      if (method === "GET" && sub === "formulary") {
        const chk = FORMULARY.checkFormulary(current);
        return json({ ok: true, entries: chk.entries, requireReasonOffFormulary: flagNow, problems: chk.problems, maxEntries: FORMULARY.MAX_ENTRIES }, 200, request);
      }
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      let plan, rows, fileProblems = false;
      if (sub === "formulary") {
        if (!Array.isArray(cb.entries)) return json({ ok: false, error: "entries_required", message: "Send the whole formulary as a list. Nothing was saved." }, 422, request);
        plan = await FORMULARY.planFormulary(current, cb.entries, flagNow, cb.requireReasonOffFormulary === undefined ? flagNow : cb.requireReasonOffFormulary === true);
        rows = plan.rows.filter((r) => r.status !== "unchanged");
      } else {
        const read = FORMULARY.readFormularyCsv(cb.csv, cb.mapping, cb.mode, current);
        if (read.error) return json({ ok: false, error: read.error, message: read.message }, read.status, request);
        if (read.step === "map") return json({ ok: true, ...read }, 200, request);
        plan = await FORMULARY.planFormulary(current, read.list, flagNow, flagNow);
        // Every file row, in file order; an entry already on the list appears only when it has a problem of its own.
        rows = plan.rows.map((r) => {
          const row = read.sourceRow[r.index], extra = row == null ? [] : read.rowProblems.get(row) || [];
          if (extra.length) fileProblems = true;
          return { ...r, row, ...(extra.length ? { status: "invalid", problems: [...extra, ...(r.problems || [])] } : {}) };
        }).filter((r) => r.row != null || r.status === "invalid").sort((a, b) => (a.row == null ? 0 : a.row) - (b.row == null ? 0 : b.row));
      }
      const report = { step: "preview", planId: plan.planId, counts: plan.counts, changeCount: plan.changeCount, rows, removed: plan.removed, requireReasonOffFormulary: plan.requireReasonOffFormulary,
        ...(plan.problems.some((p) => p.index < 0) ? { listProblems: plan.problems.filter((p) => p.index < 0) } : {}) };
      if (!plan.ok || fileProblems) return json({ ok: false, error: "invalid_formulary", message: "Nothing was saved. Every entry with a problem is listed with the reason; correct them and run the dry run again.", ...report }, 422, request);
      if (cb.commit !== true) return json({ ok: true, ...report }, 200, request);
      if (!plan.changeCount) return json({ ok: true, ...report, step: "done", written: 0 }, 200, request);
      const reason = String(cb.reason || "").trim();
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why the formulary is being changed. Nothing was saved.", ...report }, 422, request);
      if (Number(cb.confirmCount) !== plan.changeCount || String(cb.planId || "") !== plan.planId) return json({ ok: false, error: "preview_changed", message: "The formulary or the changes differ from the dry run. Run the dry run again; nothing was saved.", ...report }, 409, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { formulary: plan.entries, requireReasonOffFormulary: plan.requireReasonOffFormulary } }, actor.id,
        { action: "org:formulary", meta: FORMULARY.auditMeta(plan, reason, sub === "formulary" ? "editor" : "csv-" + cb.mode) });
      const back = ((await ORG.getOrg(env, orgId)) || {}).wardsynq || {};
      if (JSON.stringify(back.formulary || []) !== JSON.stringify(plan.entries) || (back.requireReasonOffFormulary === true) !== plan.requireReasonOffFormulary)
        return json({ ok: false, error: "not_saved", message: "The formulary did not read back as sent, so do not rely on it. Open it again and check." }, 502, request);
      return json({ ok: true, ...report, step: "done", written: plan.changeCount }, 200, request);
    }
    if (seg === "org" && sub === "rcm-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Claims settings belong to a WardSynQ hospital." }, 409, request);
      if (method === "GET") return json({ ok: true, settings: rcmSettings(o.wardsynq) }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, errors } = validateRcmSettings(cb.settings);
      if (Object.keys(errors).length) return json({ ok: false, error: "invalid_rcm_settings", errors, message: "Nothing was saved. " + Object.values(errors).join(" ") }, 422, request);
      const before = rcmSettings(o.wardsynq);
      const changed = ["denialReasons", "ageingBands"].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(value[k]));
      if (!changed.length) return json({ ok: true, changed: [], settings: before }, 200, request);
      const reason = String(cb.reason || "").trim();
      if (!reason) return json({ ok: false, error: "reason_required", message: "Say why the claims settings are being changed. Nothing was saved." }, 422, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { rcm: value } }, actor.id, { action: "org:rcm_settings", meta: JSON.stringify({ changed, reason: reason.slice(0, 80) }) });
      const back = await ORG.getOrg(env, orgId);
      return json({ ok: true, changed, settings: rcmSettings(back && back.wardsynq) }, 200, request);
    }
    /* The statutory registers' hospital-editable settings (register-settings.js): where the law is unsettled, the safest
     * default and a setting, with the note shown beside it. staff.admin reads and saves; the audit row names the change
     * and never the values. */
    if (seg === "org" && sub === "register-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Register settings belong to a WardSynQ hospital." }, 409, request);
      if (method === "GET") return json({ ok: true, settings: registerSettings(o.wardsynq), notes: REGISTER_NOTES }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const { value, problems } = validateRegisterSettings(cb.settings);
      if (problems.length) return json({ ok: false, error: "invalid_register_settings", problems, message: "Nothing was saved. " + problems.join("; ") }, 422, request);
      const before = registerSettings(o.wardsynq);
      const changed = Object.keys(value).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(value[k]));
      if (!changed.length) return json({ ok: true, changed: [], settings: before, notes: REGISTER_NOTES }, 200, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { registers: value } }, actor.id, { action: "org:register_settings", meta: JSON.stringify({ changed }) });
      const back = await ORG.getOrg(env, orgId);
      const saved = registerSettings(back && back.wardsynq);
      if (JSON.stringify(saved) !== JSON.stringify(value)) return json({ ok: false, error: "not_saved", message: "The settings did not read back as sent, so do not rely on them. Try again." }, 502, request);
      return json({ ok: true, changed, settings: saved, notes: REGISTER_NOTES }, 200, request);
    }
    /* The legal requirement registry (legal-requirements.js, owner's legal guidance 2026-09-17): read-only for the admin
     * and for every register keeper; staff.admin edits only the State/UT values the registry leaves to the hospital, with a
     * reason, and the audit row names the kind, the State/UT, the keys and the reason, never the values. */
    if (seg === "org" && sub === "legal-requirements") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const readCaps = [CAPS.REGISTER_PCPNDT, CAPS.REGISTER_PCPNDT_READ, CAPS.REGISTER_MTP, CAPS.REGISTER_RECORDS, CAPS.MLC_RECORD, CAPS.REGISTER_NDPS, CAPS.REGISTER_NDPS_READ, CAPS.REGISTER_IHIP];
      let az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      const isAdmin = az.ok;
      if (!az.ok && method === "GET" && az.reason !== "org_not_found") for (const cap of readCaps) { const x = await ORG.authorizeOrg(env, actor, orgId, cap); if (x.ok) { az = x; break; } }
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o || o.mode !== "wardsynq") return json({ ok: false, error: "not_a_wardsynq_hospital", message: "Legal requirements belong to a WardSynQ hospital." }, 409, request);
      const cfg = o.wardsynq || {};
      const today = hospitalToday(Date.now(), { offsetMinutes: Number.isFinite(cfg.utcOffsetMinutes) ? cfg.utcOffsetMinutes : 330, timeZone: cfg.timeZone || "" });
      const stateUt = (o.regionProfile && o.regionProfile.stateUt) || null;
      const view = (c) => ({ ok: true, ...legalView(stateUt, c && c.legal, today, o.region), canEdit: isAdmin });
      if (method === "GET") return json(view(cfg), 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const kind = String(cb.kind || "");
      const { value, problems } = validateStateConfig(kind, stateUt, cb.values, cfg.legal, today);
      if (problems.length) return json({ ok: false, error: "invalid_state_config", problems, message: "Nothing was saved. " + problems.join("; ") }, 422, request);
      const reason = String(cb.reason || "").trim();
      if (reason.length < 5) return json({ ok: false, error: "reason_required", message: "Say why this State/UT configuration is being changed (at least 5 characters). Nothing was saved." }, 422, request);
      const prevLegal = cfg.legal && typeof cfg.legal === "object" ? cfg.legal : {};
      const prevStates = prevLegal.stateConfig && typeof prevLegal.stateConfig === "object" ? prevLegal.stateConfig : {};
      const nextLegal = { ...prevLegal, stateConfig: { ...prevStates, [stateUt]: { ...(prevStates[stateUt] || {}), [kind]: value } } };
      const changed = Object.keys(cb.values || {});
      await ORG.updateOrg(env, orgId, { wardsynq: { legal: nextLegal } }, actor.id, { action: "org:legal_state_config", meta: JSON.stringify({ kind, stateUt, changed, reason: reason.slice(0, 80) }) });
      const back = await ORG.getOrg(env, orgId);
      const after = stateConfigFor(kind, stateUt, back && back.wardsynq && back.wardsynq.legal, today);
      if (changed.some((k) => JSON.stringify(after.values[k]) !== JSON.stringify(value[k] === undefined ? null : value[k]))) {
        return json({ ok: false, error: "not_saved", message: "The configuration did not read back as sent, so do not rely on it. Try again." }, 502, request);
      }
      return json({ ...view(back && back.wardsynq), changed }, 200, request);
    }
    /* Owner ask G2: the day close on WhatsApp. The setting is the owner's and the administrator's (staff.admin); the
     * number is shown back masked. Send now (analytics.view) sends today's close to the saved number at once, so the
     * owner can see it arrive before trusting the daily one; it is audited and never counts as the day's send. */
    if (seg === "org" && sub === "day-close-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o) return json({ ok: false, error: "org_not_found" }, 404, request);
      const view = async (org) => {
        const st = DC.dayCloseSettings(org.wardsynq && org.wardsynq.dayClose), today = DC.dayCloseDue(st, Date.now(), orgOffsetMinutes(org)).date;
        let last = null;
        try { last = await DC.sendRecord(env, orgId, today); if (last) last = { date: today, status: last.status, reason: last.reason || "", attempts: last.attempts || 0 }; } catch (e) {}
        return { enabled: st.enabled, hour: st.hour, mobileMasked: DC.maskMobile(st.mobile), hasMobile: !!st.mobile, last };
      };
      if (method === "GET") return json({ ok: true, settings: await view(o) }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const before = DC.dayCloseSettings(o.wardsynq && o.wardsynq.dayClose);
      // A number left blank keeps the saved one: the screen only ever sees it masked.
      const asked = Object.assign({}, cb.settings || {}, { mobile: (cb.settings && String(cb.settings.mobile || "").trim()) || before.mobile });
      const why = DC.settingsRefusal(asked);
      if (why) return json({ ok: false, error: "invalid_day_close_settings", message: why + " Nothing was saved." }, 422, request);
      const value = DC.dayCloseSettings(Object.assign({}, asked, { enabled: asked.enabled === true }));
      await ORG.updateOrg(env, orgId, { wardsynq: { dayClose: value } }, actor.id, { action: "org:day_close_settings", meta: JSON.stringify({ enabled: value.enabled, hour: value.hour, to: DC.maskMobile(value.mobile) }) });
      const saved = await ORG.getOrg(env, orgId);
      const back = DC.dayCloseSettings(saved && saved.wardsynq && saved.wardsynq.dayClose);
      if (back.enabled !== value.enabled || back.hour !== value.hour || back.mobile !== value.mobile) return json({ ok: false, error: "not_saved", message: "The setting did not read back as sent, so do not rely on it. Try again." }, 502, request);
      return json({ ok: true, settings: await view(saved) }, 200, request);
    }
    /* The free-review window (org.wardsynq.freeReviewDays, read by bill/order): how many days after a paid
     * consultation a follow-up costs nothing. staff.admin reads and saves; 0 means off. Works for native and
     * wardsynq orgs alike. /org/update cannot change it (see the guard there). */
    if (seg === "org" && sub === "free-review-settings") {
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o) return json({ ok: false, error: "org_not_found" }, 404, request);
      const cur = (org) => { const v = org && org.wardsynq && org.wardsynq.freeReviewDays; return Number.isInteger(v) && v >= 0 && v <= 60 ? v : 0; };
      if (method === "GET") return json({ ok: true, settings: { freeReviewDays: cur(o) } }, 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      const asked = cb.settings && cb.settings.freeReviewDays;
      if (!Number.isInteger(asked) || asked < 0 || asked > 60) return json({ ok: false, error: "invalid_free_review_days", message: "Free review days must be a whole number from 0 to 60. Nothing was saved." }, 422, request);
      if (asked === cur(o)) return json({ ok: true, changed: [], settings: { freeReviewDays: asked } }, 200, request);
      await ORG.updateOrg(env, orgId, { wardsynq: { freeReviewDays: asked } }, actor.id, { action: "org:free_review_settings", meta: JSON.stringify({ from: cur(o), to: asked }) });
      const saved = await ORG.getOrg(env, orgId);
      if (cur(saved) !== asked) return json({ ok: false, error: "not_saved", message: "The setting did not read back as sent, so do not rely on it. Try again." }, 502, request);
      return json({ ok: true, changed: ["freeReviewDays"], settings: { freeReviewDays: asked } }, 200, request);
    }
    /* Public clinic page (functions/_public_page.js): only what the admin types for this page.
     * staff.admin reads and saves the draft; publishing needs its own explicit confirmation.
     * /org/update cannot change it (see the guard there). No booking in v1. */
    if (seg === "org" && sub === "public-page") {
      const isPublish = parts[2] === "publish";
      const cb = method === "POST" ? await readBody(request) : {};
      const orgId = url.searchParams.get("orgId") || cb.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
      const o = await ORG.getOrg(env, orgId);
      if (!o) return json({ ok: false, error: "org_not_found" }, 404, request);
      const curPage = PP.normalizePublicPage(o.publicPage);
      const view = (pg) => ({ ok: true, publicPage: pg, publicUrl: pg.slug ? PP.publicUrl(url.origin, pg.slug) : "" });
      if (!isPublish && method === "GET") return json(view(curPage), 200, request);
      if (method !== "POST") return json({ ok: false, error: "not_found" }, 404, request);
      if (isPublish) {
        const want = cb.published === true;
        if (want && !PP.publishingOn(env)) return json({ ok: false, error: "publishing_off", message: "Public pages are not open yet. Your details are saved as a draft." }, 409, request);
        if (want && String(cb.confirm || "") !== PP.CONFIRM_TEXT) return json({ ok: false, error: "confirm_required", message: "Type the confirmation to publish: " + PP.CONFIRM_TEXT + " Nothing was saved." }, 422, request);
        if (want && !curPage.slug) return json({ ok: false, error: "slug_required", message: "Save a page address before publishing. Nothing was saved." }, 422, request);
        if (want === curPage.published) return json(Object.assign(view(curPage), { changed: [] }), 200, request);
        const r = await ORG.savePublicPage(env, orgId, Object.assign({}, curPage, { published: want }), actor.id, want ? "org:public_page_publish" : "org:public_page_unpublish", curPage);
        if (!r.ok) return json({ ok: false, error: r.error, message: r.error === "conflict" ? "Someone else changed this page while you were editing. Close it, open it again and retry. Nothing was saved." : "That page address is taken by another clinic. Nothing was saved." }, 409, request);
        const back = PP.normalizePublicPage(r.org && r.org.publicPage);
        if (back.published !== want) return json({ ok: false, error: "not_saved", message: "The page did not read back as sent, so do not rely on it. Try again." }, 502, request);
        return json(Object.assign(view(back), { changed: ["published"] }), 200, request);
      }
      const chk = PP.validatePublicPage(cb.publicPage || {});
      if (!chk.ok) return json({ ok: false, error: "invalid_public_page", errors: chk.errors, message: "Nothing was saved. " + Object.values(chk.errors).join(" ") }, 422, request);
      const value = Object.assign({}, chk.value, { published: curPage.published });
      if (JSON.stringify(value) === JSON.stringify(curPage)) return json(Object.assign(view(curPage), { changed: [] }), 200, request);
      const r = await ORG.savePublicPage(env, orgId, value, actor.id, "org:public_page", curPage);
      if (!r.ok) return json({ ok: false, error: r.error, message: r.error === "slug_taken" ? "That page address is taken by another clinic. Nothing was saved." : r.error === "conflict" ? "Someone else changed this page while you were editing. Close it, open it again and retry. Nothing was saved." : "Nothing was saved." }, r.error === "slug_taken" || r.error === "conflict" ? 409 : 422, request);
      const back = PP.normalizePublicPage(r.org && r.org.publicPage);
      if (back.slug !== value.slug || back.name !== value.name) return json({ ok: false, error: "not_saved", message: "The page did not read back as sent, so do not rely on it. Try again." }, 502, request);
      return json(Object.assign(view(back), { changed: ["publicPage"] }), 200, request);
    }
    if (method === "GET" && (seg === "org" || seg === "rooms" || seg === "members" || seg === "wards" || seg === "beds")) {
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, seg === "members" ? CAPS.STAFF_ADMIN : CAPS.QUEUE_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      if (seg === "org") return json({ ok: true, org: publicOrg(await ORG.getOrg(env, orgId)), departments: await ORG.listDepartments(env, orgId), rooms: await ORG.listRooms(env, orgId), wards: await ORG.listWards(env, orgId) }, 200, request);
      if (seg === "rooms") return json({ ok: true, rooms: await ORG.listRooms(env, orgId) }, 200, request);
      if (seg === "wards") return json({ ok: true, wards: await ORG.listWards(env, orgId) }, 200, request);
      if (seg === "beds") return json({ ok: true, beds: await ORG.listBeds(env, orgId, url.searchParams.get("wardId") || "") }, 200, request);
      return json({ ok: true, members: await ORG.listMembers(env, orgId) }, 200, request);
    }
    // Native investigation/medication catalog (WardSynQ-native hospitals only, initially): a doctor
    // searching to order a test or prescribe a drug needs SOME catalog to search, and GHIS's own
    // /inv-search and /drug-search are meaningless for a hospital with no GHIS. Reuses the org's
    // EXISTING billing tariff store (kind:"investigation"|"medication" rows) as the catalog — no new
    // configuration system, and deliberately NOT gated behind CLINIC_BILLING_ENABLED: whether an
    // org has turned invoicing on is unrelated to whether a doctor may order a test or a drug. An
    // org with no tariff rows yet returns an empty list — honest, not fabricated — and rows are
    // added the same way any tariff item is (bill/tariff POST). ?kind=medication added 2026-09-06
    // for native prescribing; investigation stays the default (unchanged for every existing caller).
    if (method === "GET" && seg === "inv-catalog") {
      // MaikOS unified catalog: phone app and web share the org's ONE tariff catalog (q_tariff).
      // The org resolves from the queue session when opened from a ticket, or directly from
      // ?orgId= for an on-device EMR with no queue session in scope. Rich rows carry what the
      // doctor's picker shows: formulation, unit price and stock — never gated behind the billing flag.
      const sessionId = url.searchParams.get("sessionId");
      let orgId = url.searchParams.get("orgId") || "";
      if (sessionId) {
        const { s, err } = await loadSessionFor(env, sessionId, actor, request); if (err) return err;
        await requireSessionCap(env, actor, s, CAPS.EMR_TREAT);
        orgId = orgId || s.orgId || s.hospitalId;
      } else {
        if (!orgId) return json({ ok: false, error: "not_found" }, 404, request);
        await requireOrgOrGlobal(env, actor, orgId, CAPS.EMR_TREAT);
      }
      const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
      const wantKind = url.searchParams.get("kind") === "medication" ? "medication" : "investigation";
      let rows = (await BILL.listTariff(env, orgId)).filter((t) => t.kind === wantKind);
      if (q) rows = rows.filter((t) => (t.name || "").toLowerCase().indexOf(q) > -1 || (t.code || "").toLowerCase().indexOf(q) > -1);
      return json({ ok: true, rows: rows.slice(0, 50).map((t) => ({ id: t.id, name: t.name, code: t.code || "", kind: t.kind, pricePaise: (t.pricePaise != null ? t.pricePaise : (t.price || 0)), dosageForm: t.dosageForm || "", stock: t.stock != null ? t.stock : null, unit: t.unit || "" })) }, 200, request);
    }
    /* The outpatient prescription check: the ward's order check (functions/_wardsynq/opd-rx-check.js) for this visit's
     * patient, shown to the doctor BEFORE they confirm. It writes nothing; /timeline asks it again before the order is
     * written. POST carries the draft in the body; GET stays for an app that has not updated yet. */
    if ((method === "GET" || method === "POST") && seg === "rx-safety") {
      const rb = method === "POST" ? await readBody(request) : { sessionId: url.searchParams.get("sessionId"), ticketId: url.searchParams.get("ticketId"),
        rx: { name: url.searchParams.get("drug") || "", generic: url.searchParams.get("generic") || "" } };
      const { s, err } = await loadSessionFor(env, rb.sessionId, actor, request); if (err) return err;
      await requireSessionCap(env, actor, s, CAPS.EMR_TREAT);
      const t = await Q.getTicket(env, rb.ticketId || "");
      if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
      const wOrg = await ORG.getOrg(env, s.orgId || s.hospitalId);
      const wsq = await wsqForcedMigration(env, wOrg);
      if (!wsq || wsq.error) return json({ ok: true, safety: { unapproved: true, rulePackVersion: null, unresolvedDrug: true, findings: [], degraded: true, needsReason: true } }, 200, request);
      return json({ ok: true, safety: await opdRxCheck(request, env, wOrg, wsq.tenantId, t, rb.rx) }, 200, request);
    }
    // Nurse-station board: rooms (status/counts) + unassigned pool for an org+day.
    /* THE OPD PULSE: one hospital's whole outpatient day, in the figures somebody can act on.
     *
     * Deliberately hospital-wide and not per session: the doctor's own analytics answers "how did my
     * clinic go", and the question at the desk is "is the OPD running, and where is it stuck". Same
     * capability as the board it sits beside (queue.view) because it is the board's summary, and it
     * names NOBODY - counts and durations only, so it can live on a screen the whole desk can see.
     *
     * Every room's session plus the pool, exactly as boardForOrg walks them, but the tickets are NOT
     * filtered to the active ones: a day with 40 completed and 9 no-shows is the day being measured. */
    /* RECONCILE: re-send today's visits whose clinical record did not land (syncEncounter marked them
     * "failed"). The desk's authority, because it is the desk's patients; bounded to 50 per call so one
     * tap cannot become a long request. Says how many landed and how many still did not. */
    if (method === "POST" && seg === "opd-reconcile") {
      const rb = await readBody(request);
      const orgId = String(rb.orgId || "");
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.QUEUE_ADD);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const org = await ORG.getOrg(env, orgId);
      if (!org) return json({ ok: false, error: "org_not_found" }, 404, request);
      const sessions = [];
      for (const rm of await ORG.listRooms(env, orgId)) {
        if (!resolveRoomDoctor(rm)) continue;
        try { const s1 = await Q.getOrCreateRoomSession(env, org, rm, rb.date || ""); if (s1) sessions.push(s1); } catch (e) {}
      }
      try { const p1 = await Q.getOrCreatePoolSession(env, org, rb.date || ""); if (p1) sessions.push(p1); } catch (e) {}
      let retried = 0, landed = 0;
      for (const s1 of sessions) {
        for (const t of await Q.listTickets(env, s1.id)) {
          if (retried >= 50) break;
          if (!t || t.encounterSync !== "failed") continue;
          retried++;
          const r = await syncEncounter(request, env, s1, t);
          if (r && r.ok !== false) landed++;
        }
      }
      return json({ ok: true, retried, landed, stillFailed: retried - landed }, 200, request);
    }
    if (method === "GET" && seg === "live") {   // plan item 16: the consoles' live stream (queue.view on the hospital)
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.QUEUE_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      return liveStream(env, orgId, request);
    }
    if (method === "GET" && seg === "opd-pulse") {
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.QUEUE_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const org = await ORG.getOrg(env, orgId);
      if (!org) return json({ ok: false, error: "org_not_found" }, 404, request);
      const { rows, unread } = await opdDay(env, org, url.searchParams.get("date") || "");
      return json({ ok: true, pulse: opdPulse(rows, Date.now()), ...(unread.length ? { unread } : {}) }, 200, request);
    }
    /* The console's dashboard: hourly registrations, the month, the visit mix and today against the same time
     * yesterday. Counts and durations only (no names), so queue.view like the pulse. */
    if (method === "GET" && seg === "opd-insights") {
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.QUEUE_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const org = await ORG.getOrg(env, orgId);
      if (!org) return json({ ok: false, error: "org_not_found" }, 404, request);
      return json(await opdInsights(env, org), 200, request);
    }
    if (method === "GET" && seg === "opd-board") {
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.QUEUE_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const org = await ORG.getOrg(env, orgId);
      return json(Object.assign({ ok: true }, await boardForOrg(env, org, url.searchParams.get("date") || "")), 200, request);
    }
    /* Plan item 15: the owner's day close. The OPD by room, the day's money (takings, refunds, net, by method) and
     * what is still open, in one read. analytics.view, the owner's and the administrator's right. The money is
     * TODAY's on the hospital's clock (the cashier's shift report); a read that fails is said, never shown as zero. */
    if (method === "GET" && seg === "day-close") {
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.ANALYTICS_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const org = await ORG.getOrg(env, orgId);
      if (!org) return json({ ok: false, error: "org_not_found" }, 404, request);
      return json(await dayCloseReport(env, org), 200, request);
    }
    if (method === "POST" && seg === "day-close" && sub === "send") {
      const orgId = (await readBody(request)).orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.ANALYTICS_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const org = await ORG.getOrg(env, orgId);
      if (!org) return json({ ok: false, error: "org_not_found" }, 404, request);
      const st = DC.dayCloseSettings(org.wardsynq && org.wardsynq.dayClose);
      if (!st.mobile) return json({ ok: false, error: "no_number", message: "Save the WhatsApp number first." }, 422, request);
      const r = await DC.sendDayClose(env, org, await dayCloseReport(env, org), st, "test", Date.now());
      return json({ ok: r.ok, error: r.ok ? undefined : r.reason, message: r.ok ? "Sent to " + DC.maskMobile(st.mobile) + "." : r.reason === "whatsapp_not_configured" ? "WhatsApp is not set up on the server, so nothing was sent." : "WhatsApp did not accept it (" + r.reason + ")." }, r.ok ? 200 : 502, request);
    }
    // The doctor's OWN room session in an org — the exact queue the sister routes into on the console.
    // Resolves WHICH room by normalized identity (fb uid / email / ghis id); ?roomId= loads a specific
    // room (the app's picker fallback when no room is auto-assigned to this doctor).
    if (method === "GET" && seg === "my-room") {
      const orgId = url.searchParams.get("orgId") || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.QUEUE_VIEW);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const org = await ORG.getOrg(env, orgId);
      const rooms = await ORG.listRooms(env, orgId);
      const roomId = url.searchParams.get("roomId") || "";
      const rm = roomId ? rooms.filter((r) => r.id === roomId)[0] : roomForActor(rooms, actor);
      if (!rm || !resolveRoomDoctor(rm)) {
        const staffed = rooms.filter((r) => resolveRoomDoctor(r)).map((r) => ({ id: r.id, name: r.name, number: r.number, department: r.department }));
        return json({ ok: true, resolved: false, rooms: staffed }, 200, request);
      }
      const sess = await Q.getOrCreateRoomSession(env, org, rm, url.searchParams.get("date") || "");
      await Q.recompute(env, sess);   // refresh ETAs/positions, then return only the LIVE queue (no terminal/checked-out)
      const active = (await Q.listTickets(env, sess.id)).filter((t) => ACTIVE.indexOf(t.status) > -1);
      /* Clinic Messaging: null unless the meter is on AND this doctor's allowance is spent, in which
       * case the client pops the top-up sheet. The queue itself is unaffected either way.
       * The entitlement must be read here: the allowance is included + whatever Clinic Messaging
       * subscription the doctor holds, and without it a subscriber would be told they are out. */
      let msgQuota = null;
      try {
        const ment = sess.doctorUid ? await msgEntitlement(env, sess.doctorUid) : null;
        msgQuota = await msgRefusalIfOut(env, sess.doctorUid, { role: ment && ment.role, msgTier: ment && ment.msgTier, msgTierExp: ment && ment.msgTierExp });
      } catch (e) { msgQuota = null; }
      return json(Object.assign({ ok: true, resolved: true, room: { id: rm.id, name: rm.name, number: rm.number, department: rm.department }, session: sess, tickets: await ticketView(env, orderRoomView(active)) }, msgQuota ? { msgQuota } : {}), 200, request);
    }
    // Owner/admin mints the login-free wall-display link for a waiting-room screen (90-day, regenerable).
    if (method === "POST" && seg === "display-link") {
      const b = await readBody(request);
      const orgId = b.orgId || "";
      const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.STAFF_ADMIN);
      if (!az.ok) return json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const exp = Date.now() + 90 * 24 * 3600 * 1000;
      const base = (env && env.QUEUE_LINK_BASE) || "https://stewardmd.in";
      const token = await mintDisplayToken(env, orgId, exp);
      return json({ ok: true, url: base.replace(/\/+$/, "") + "/opd-display?t=" + token, expiresAt: exp }, 200, request);
    }

    if (method === "GET" && seg === "session") {
      const hospitalId = url.searchParams.get("hospitalId") || "manual";
      await requireOrgOrGlobal(env, actor, hospitalId, CAPS.QUEUE_VIEW);   // staff must be a member of this org
      const doctorUid = (actor.kind === "firebase" && !actor.isOwner) ? actor.id : (url.searchParams.get("doctorUid") || actor.id);
      const s = await Q.getOrCreateSession(env, {
        hospitalId: hospitalId,
        doctorUid: doctorUid, doctorName: url.searchParams.get("doctorName") || actor.name || "",
        department: url.searchParams.get("department") || "", date: url.searchParams.get("date") || today(),
        source: url.searchParams.get("source") || "manual"
      });
      const tickets = await Q.recompute(env, s);
      return json({ ok: true, session: s, tickets: await ticketView(env, tickets) }, 200, request);
    }

    // Multi-doctor front-desk board (LEGACY; deprecated in favour of opd-board). Requires org
    // OWNERSHIP/MEMBERSHIP of the hospitalId — no global-role bypass, no cross-account reads.
    if (method === "GET" && seg === "board") {
      const hospitalId = url.searchParams.get("hospitalId") || "";
      if (!hospitalId) return json({ ok: false, error: "hospital_required" }, 400, request);
      const azb = await ORG.authorizeOrg(env, actor, hospitalId, CAPS.QUEUE_VIEW);
      if (!azb.ok) return json({ ok: false, error: azb.reason || "forbidden" }, azb.reason === "org_not_found" ? 404 : 403, request);
      const sessions = await Q.listSessions(env, hospitalId, url.searchParams.get("date") || today());
      const board = [];
      for (const s of sessions) board.push({ session: s, tickets: await ticketView(env, await Q.listTickets(env, s.id)) });
      return json({ ok: true, board: board }, 200, request);
    }

    /* D13: the no-shows still recallable (4 hours or the session's end). ?sessionId= for one queue (the
     * doctor's app), ?orgId=&date= for every queue in a hospital that day (the desk). Staff view: names
     * are shown, as on /list. queue.view reads; recalling needs queue.reorder (below). */
    if (method === "GET" && seg === "no-show" && sub === "list") {
      const sid = url.searchParams.get("sessionId");
      let sessions;
      if (sid) {
        const { s, err } = await loadSessionFor(env, sid, actor, request); if (err) return err;
        await requireSessionCap(env, actor, s, CAPS.QUEUE_VIEW);
        sessions = [s];
      } else {
        const orgId = url.searchParams.get("orgId") || "";
        const az = await ORG.authorizeOrg(env, actor, orgId, CAPS.QUEUE_VIEW);
        if (!az.ok) return json(azRefusal(az), az.reason === "org_not_found" ? 404 : 403, request);
        sessions = await Q.listSessions(env, orgId, url.searchParams.get("date") || today());
      }
      const out = [];
      for (const s of sessions) for (const t of await Q.recallableNoShows(env, s)) out.push(t);
      return json({ ok: true, noShows: await ticketView(env, out) }, 200, request);
    }
    if (method === "GET" && seg === "list") {
      const { s, err } = await loadSessionFor(env, url.searchParams.get("sessionId"), actor, request); if (err) return err;
      await requireSessionCap(env, actor, s, CAPS.QUEUE_VIEW);
      // Only ACTIVE tickets, matching /my-room. The clients already ignore finished ones
      // (queue.js isQueued), but without this every poll shipped completed and cancelled patients to
      // every signed-in client holding queue.view - reception and interns included. Data minimisation.
      const all = await Q.listTickets(env, s.id);
      return json({ ok: true, session: s, tickets: await ticketView(env, all.filter((t) => ACTIVE.indexOf(t.status) > -1)) }, 200, request);
    }

    // Audit timeline (transparency / anti-misuse) — anyone who can view the queue can see the trail.
    if (method === "GET" && seg === "audit") {
      const { s, err } = await loadSessionFor(env, url.searchParams.get("sessionId"), actor, request); if (err) return err;
      await requireSessionCap(env, actor, s, CAPS.QUEUE_VIEW);
      return json({ ok: true, events: await Q.auditTimeline(env, s, url.searchParams.get("limit")) }, 200, request);
    }

    // Staff role mapping (owner/admin only).
    if (method === "GET" && seg === "staff") {
      requireCap(actor.role, CAPS.STAFF_ADMIN);
      return json({ ok: true, staff: await Q.listStaff(env, url.searchParams.get("hospitalId") || "") }, 200, request);
    }

    // This visit's saved assessment, so the phone can refill the form (WardSynQ hospitals; GHIS has its own read).
    if (method === "GET" && seg === "assessment") {
      const { s, err } = await loadSessionFor(env, url.searchParams.get("sessionId"), actor, request); if (err) return err;
      await requireSessionCap(env, actor, s, CAPS.EMR_TREAT);
      const t = await Q.getTicket(env, url.searchParams.get("ticketId") || "");
      if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
      const aMig = await wsqForcedMigration(env, await ORG.getOrg(env, s.orgId || s.hospitalId));
      if (!aMig || aMig.error) return json({ ok: false, error: (aMig && aMig.error) || "not_wardsynq" }, 409, request);
      const note = await readAssessment(request, env, { migration: aMig, ticket: t, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, aMig.tenantId) });
      return json(note, note.ok ? 200 : note.status, request);
    }

    // Encounter timeline, staff/doctor view (decrypted). Needs EMR view rights.
    if (method === "GET" && seg === "timeline") {
      const { s, err } = await loadSessionFor(env, url.searchParams.get("sessionId"), actor, request); if (err) return err;
      await requireSessionCap(env, actor, s, CAPS.EMR_VIEW);
      const t = await Q.getTicket(env, url.searchParams.get("ticketId") || "");
      if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
      const out = { ok: true, timeline: await QT.getTimeline(env, t.id) };
      // Where this patient's WardSynQ record lives, whenever this org's tenant is reachable at all —
      // NOT gated to whichever specific write (vitals, registration, assessment...) happens to be
      // migrated for this tenant, because a device reading back must not have to guess which one.
      // Off, the default: no key, the response is what it was. The console reads
      // GET /api/wardsynq/:tenant/patient/:patientId/<Observation|ClinicalNote> with its own
      // credentials; the record decides for itself whether this person may see them.
      // A native wardsynq org links to its record regardless of the global flag (the same
      // wsqForcedMigration() every write for it already uses); every other mode is unchanged.
      const forced = await wsqForcedMigration(env, await ORG.getOrg(env, s.orgId || s.hospitalId));
      const link = forced && !forced.error ? { tenantId: forced.tenantId } : await recordLinkForOrg(env, s.orgId || s.hospitalId, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow });
      if (link) {
        out.record = { tenantId: link.tenantId, patientId: patientIdForTicket(t), ticketId: t.id };
        // Results is the one migration where "authoritative" does not mean "WardSynQ is the write
        // target" (see migrate-results.js's header) — GHIS is never asked to write anything here.
        // It means only this: the console MAY ALSO read DiagnosticReport back from WardSynQ. Every
        // other card above appears whenever the tenant's record is reachable AT ALL; this key is
        // deliberately narrower, exactly as asked — explicit opt-in, not "any migration is on".
        const rm = await resultsMigration(env, s, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow });
        if (rm.mode === "authoritative") out.record.results = true;
      }
      return json(out, 200, request);
    }
    // Doctor's treated-patient history (self-expiring at the link's 7-30d window).
    if (method === "GET" && seg === "treated") {
      requireCap(actor.role, CAPS.EMR_VIEW);
      return json({ ok: true, treated: await QT.listTreated(env, actor.id) }, 200, request);
    }

    if (method === "GET" && seg === "link") {
      const { s, err } = await loadSessionFor(env, url.searchParams.get("sessionId"), actor, request); if (err) return err;
      await requireSessionCap(env, actor, s, CAPS.QUEUE_VIEW);
      const t = await Q.getTicket(env, url.searchParams.get("ticketId") || "");
      if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
      return json(Object.assign({ ok: true }, await Q.linkFor(env, t)), 200, request);
    }

    if (method === "GET" && seg === "config") return json({ ok: true, config: await Q.getConfig(env, actor.id) }, 200, request);
    if (method === "GET" && seg === "analytics") {
      const { s, err } = await loadSessionFor(env, url.searchParams.get("sessionId"), actor, request); if (err) return err;
      await requireSessionCap(env, actor, s, CAPS.ANALYTICS_VIEW);
      const analytics = await Q.analytics(env, s);
      /* Clinic revenue dashboard: today's paid total on the hospital's clock (null when billing off). A read that fails
       * says so on the tile (revenueUnread) instead of the tile quietly disappearing. */
      try {
        const rOrg = BILL.billingEnabled(env) ? await ORG.getOrg(env, s.orgId || s.hospitalId) : null, rc = (rOrg && rOrg.wardsynq) || {};
        const tzOff = rc.timeZone ? zoneOffsetAt(rc.timeZone, Date.now()) : null;
        const rev = await BILL.revenueToday(env, s.orgId || s.hospitalId, Number.isFinite(tzOff) ? tzOff : Number.isFinite(rc.utcOffsetMinutes) ? rc.utcOffsetMinutes : undefined);
        if (rev) Object.assign(analytics, rev);
      } catch (e) { analytics.revenueUnread = true; }
      return json({ ok: true, analytics: analytics }, 200, request);
    }

    // ---- Oncology treatment plans (Phase 2, data layer; no UI wiring yet - flag smd_onco_protocols
    // gates the client). Read is allowed even with QUEUE_ONCO_WRITE unset (nothing to disable on a
    // GET); the doctor EMR_TREAT cap is authorized against the PLAN'S OWN hospitalId/orgId (fetched
    // first, same fetch-then-authorize order as loadSessionFor), never a client-supplied one. ----
    if (method === "GET" && seg === "onco" && sub === "plan") {
      const plan = await ONCO.getPlan(env, url.searchParams.get("planId"));
      if (!plan) return json({ ok: false, error: "not_found" }, 404, request);
      await requireOrgOrGlobal(env, actor, plan.hospitalId || plan.orgId, CAPS.EMR_TREAT, plan.doctorUid);
      return json({ ok: true, plan: plan }, 200, request);
    }
    // Cycle read (gap-fix, Phase 5): gated on CAPS.QUEUE_VIEW - the org-member READ cap every role
    // holds (down to a bare "viewer") - NOT CAPS.EMR_TREAT like /onco/plan above. A nurse has no
    // EMR_TREAT, so this is the ONLY way a nurse session can ever read a cycle's give-list +
    // administration history. The plan is deliberately reduced (no lockedTemplate/dose formulas) -
    // just enough to label the header (name/MRN/intent/cycle length); the clinically-actionable
    // CONFIRMED doses travel on the cycle itself (cycle.confirmedDoses), same as the doctor matrix.
    if (method === "GET" && seg === "onco" && sub === "cycle") {
      const cyc = await ONCO.getCycle(env, url.searchParams.get("cycleId"));
      if (!cyc) return json({ ok: false, error: "not_found" }, 404, request);
      const plan = await ONCO.getPlan(env, cyc.planId);
      if (!plan) return json({ ok: false, error: "not_found" }, 404, request);
      await requireOrgOrGlobal(env, actor, plan.hospitalId || plan.orgId, CAPS.QUEUE_VIEW, plan.doctorUid);
      const adminRecords = await ONCO.getAdminRecords(env, cyc.cycleId);
      // Nurse-safe template: drug names / routes / days / premeds for the give-list, NO dose formulas.
      const nurseTmpl = ONCO._nurseTemplate(plan.lockedTemplate);
      return json({ ok: true, cycle: cyc, plan: {
        protocolId: plan.protocolId,
        name: nurseTmpl.name,
        ghisPatientId: plan.ghisPatientId,
        intent: plan.intent,
        cycleLengthDays: nurseTmpl.cycleLengthDays,
        lockedTemplate: nurseTmpl,
      }, adminRecords: adminRecords }, 200, request);
    }
    // ONCQIS Phase B: read-only protocol RECOMMENDATION (flag smd_onco_recommend gates the client).
    // Decision-SUPPORT only - suggests APPLICABLE ACTIVE Standard Protocols for a clinical phenotype
    // and never auto-selects/prescribes (always the full applicable list, reviewRequired:true). Gated
    // on CAPS.QUEUE_VIEW (a pure read; nothing to disable on a GET). The phenotype is CLINICAL params
    // ONLY (diseaseId/stage/biomarkers/setting/intent/line) - NEVER a name/MRN, and nothing here logs.
    if (method === "GET" && seg === "onco" && sub === "recommend") {
      requireCap(actor.role, CAPS.QUEUE_VIEW);   // any org-member read cap; PHI-free reference data
      let biomarkers = null;
      try { const raw = url.searchParams.get("biomarkers"); if (raw) biomarkers = JSON.parse(raw); } catch (e) { biomarkers = null; }
      const phenotype = {
        diseaseId: url.searchParams.get("diseaseId") || null,
        stage: url.searchParams.get("stage") || null,
        biomarkers: biomarkers,
        setting: url.searchParams.get("setting") || null,
        intent: url.searchParams.get("intent") || null,
        line: url.searchParams.get("line") || null,
      };
      const active = activeStandardProtocols();
      if (!active.length) return json({ ok: true, applicable: [], note: "no ACTIVE protocols published yet", reviewRequired: true }, 200, request);
      const rec = ONCORECOMMEND.recommend(phenotype, active);
      return json({ ok: true, applicable: rec.applicable, reviewRequired: rec.reviewRequired }, 200, request);
    }

    if (method === "POST") {
      const body = await readBody(request);
      if (seg === "config") { requireCap(actor.role, CAPS.SESSION_MANAGE); return json({ ok: true, config: await Q.saveConfig(env, actor.id, body.config || body) }, 200, request); }
      if (seg === "staff") {   // owner manages the employeeId -> role mapping
        requireCap(actor.role, CAPS.STAFF_ADMIN);
        if (body.remove) { await Q.removeStaff(env, body.employeeId, actor.id); return json({ ok: true }, 200, request); }
        return json({ ok: true, staff: await Q.setStaff(env, body.employeeId, body, actor.id) }, 200, request);
      }
      // ---- org / rooms / members config + onboarding (Phase 3, isolation-gated) ----
      const azOrg = async (cap, target) => ORG.authorizeOrg(env, actor, body.orgId, cap, target);
      const deny = (az) => json({ ok: false, error: az.reason || "forbidden" }, az.reason === "org_not_found" ? 404 : 403, request);
      const tokenRefusal = tokenRefusalFor(request);
      const needAccount = () => actor.kind !== "firebase";   // creating an org needs a StewardMD account (= the owner)
      if (seg === "org" && !sub) {
        if (needAccount()) return json({ ok: false, error: "account_required" }, 403, request);
        /* A PG institution is SOLD, not self-served: it is provisioned for a college through the
         * owner-gated /api/tenants route, which also names its admin. Anyone may still create a
         * clinic here - that is the existing OPD flow and is unchanged - but minting an institution
         * would put a self-appointed "Academic Cell" in charge of a recognised programme. */
        if (String(body && body.kind) === "institution" && !(await ownerOK(request, env)))
          return json({ ok: false, error: "institution_provisioning_required" }, 403, request);
        return json({ ok: true, org: await ORG.createOrg(env, body, actor.id) }, 200, request);
      }
      if (seg === "org" && sub === "update") {
        const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az);
        // The clinic's own number for patient SMS ("contact us at"): saved cleaned, or refused whole.
        if (body.phone !== undefined) {
          const ph = clinicPhone(body.phone);
          if (!ph.ok) return json({ ok: false, error: "bad_clinic_phone", message: "Enter the clinic's 10-digit mobile, or its landline with the STD code (for example 04023456789). Nothing was saved." }, 422, request);
          body.phone = ph.value;
        }
        // P2.6: country identifiers are validated by the region adapter AFTER authorization, so an
        // unauthorised caller learns nothing from this route.
        if (body.regionProfile !== undefined) {
          const cur = await ORG.getOrg(env, body.orgId);
          const errors = validateOrgProfile(body.regionProfile, body.region !== undefined ? body.region : (cur && cur.region));
          if (Object.keys(errors).length) return json({ ok: false, error: "invalid_region_profile", errors }, 422, request);
        }
        /* D14: numbering per department is saved only when every active department has its own prefix and
         * no two share one. Checked against the departments as they are now, after authorization. */
        if (body.tokens !== undefined) {
          const problems = tokenConfigProblems(body.tokens, await ORG.listDepartments(env, body.orgId));
          if (problems.length) return json({ ok: false, error: "token_prefixes_required", problems, message: "Token numbering was not saved. Each department numbers separately only when every department has its own prefix: " + problems.join(" ") }, 422, request);
        }
        /* Owner decision 2026-09-14: an external ABDM invoice is a clinical document; no other handling is built. */
        const invoiceRefusal = externalInvoiceHandlingRefusal(body.wardsynq);
        if (invoiceRefusal) return json({ ok: false, error: "abdm_invoice_handling_not_built", message: invoiceRefusal }, 422, request);
        /* R3-2: the formulary is saved only through /org/formulary and /org/formulary-import (dry run, checked, reason, audited). */
        const wb = body.wardsynq;
        if (wb && typeof wb === "object" && ("formulary" in wb || "requireReasonOffFormulary" in wb))
          return json({ ok: false, error: "use_formulary_route", message: "The formulary is changed on Admin Center > Hospital > Formulary (POST /org/formulary), where it is checked and audited. Nothing was saved." }, 422, request);
        /* R4-4: the same for critical limits, delta limits, autoverification, MAR times, note templates and their sign-off record. */
        if (wb && typeof wb === "object" && CONTENT.CONTENT_KEYS.concat(CONTENT.SIGNOFF_KEY).some((k) => k in wb))
          return json({ ok: false, error: "use_clinical_settings_route", message: "Critical limits, delta limits, autoverification, MAR times and note templates are changed on Admin Center > Hospital (POST /org/clinical-settings/<setting>), where they are checked, signed off and audited. Nothing was saved." }, 422, request);
        /* R4-5 follow-up: forms before an appointment are switched on Admin > Hospital (POST /org/intake-settings), with a reason. */
        if (wb && typeof wb === "object" && "intake" in wb)
          return json({ ok: false, error: "use_intake_settings_route", message: "Patient forms before an appointment are switched on Admin Center > Hospital (POST /org/intake-settings), where the change is recorded with its reason. Nothing was saved." }, 422, request);
        /* Video visits are switched on Admin > Hospital (POST /org/telehealth-settings): checked, with a reason, audited. */
        if (wb && typeof wb === "object" && "telehealth" in wb)
          return json({ ok: false, error: "use_telehealth_settings_route", message: "Video visits are set on Admin Center > Hospital (POST /org/telehealth-settings), where the address is checked and the change is recorded with its reason. Nothing was saved." }, 422, request);
        /* The free-review window is set only on the price list (POST /org/free-review-settings), checked and audited.
         * A whole-blob save that carries the saved value unchanged is not a change: drop it and carry on. */
        if (wb && typeof wb === "object" && "freeReviewDays" in wb) {
          const curOrg = await ORG.getOrg(env, body.orgId);
          const curFrd = curOrg && curOrg.wardsynq && curOrg.wardsynq.freeReviewDays;
          if (wb.freeReviewDays !== curFrd) return json({ ok: false, error: "use_free_review_settings_route", message: "The free review window is changed in the price list (POST /org/free-review-settings), where it is checked and audited. Nothing was saved." }, 422, request);
          delete wb.freeReviewDays;
        }
        /* The public page is set only on POST /org/public-page (and published on its publish route). */
        if (body.publicPage !== undefined) {
          const curOrg2 = await ORG.getOrg(env, body.orgId);
          if (JSON.stringify(PP.normalizePublicPage(body.publicPage)) !== JSON.stringify(PP.normalizePublicPage(curOrg2 && curOrg2.publicPage))) return json({ ok: false, error: "use_public_page_route", message: "The public page is changed under Branding > Public page (POST /org/public-page), where it is checked and audited. Nothing was saved." }, 422, request);
          delete body.publicPage;
        }
        /* Owner decision 2026-09-15: level 2 tells the on-duty ward team by a named rule; only the rules built may be saved. */
        const wardRuleRefusal = level2WardRuleRefusal(body.wardsynq && body.wardsynq.criticalEscalation);
        if (wardRuleRefusal) return json({ ok: false, error: "level2_ward_rule_not_built", message: wardRuleRefusal }, 422, request);
        const maikUrlBad = wb && typeof wb === "object" && wb.maik && typeof wb.maik === "object" ? localUrlProblem(wb.maik.localBaseUrl) : null;   // SEC-08
        if (maikUrlBad) return json({ ok: false, error: "bad_maik_local_url", message: maikUrlBad + ". Nothing was saved." }, 422, request);
        const linkRefusal = body.connectTenantId ? await tenantLinkRefusal(env, actor, await ORG.getOrg(env, body.orgId), body.connectTenantId) : null;   // SEC-02
        if (linkRefusal) return json({ ok: false, ...linkRefusal }, linkRefusal.status, request);
        const updated = await ORG.updateOrg(env, body.orgId, body, actor.id);
        // Best-effort, only when this update actually set/changed the tenant link - see
        // wsqLinkTenantOrg's own header for why this is a real fix, not a nice-to-have.
        if (body.connectTenantId) await wsqLinkTenantOrg(env, updated);
        return json({ ok: true, org: publicOrg(updated) }, 200, request);
      }
      /* REMOVING A HOSPITAL IS THE OWNER'S ACT (BUG-MU2PHANW). It was any staff admin's, with no typed
       * confirmation. Now: the hospital's owner or the platform owner only, the body must carry
       * confirm:"DELETE", and it stays a soft delete audited in the same commit (deleteOrg). */
      if (seg === "org" && sub === "delete") {
        const az = await azOrg(null);
        const platformOwner = actor.isOwner === true && !!(await ORG.getOrg(env, body.orgId));
        if (!(az.ok && az.owner === true) && !platformOwner) return az.ok ? json({ ok: false, error: "owner_only" }, 403, request) : deny(az);
        if (String(body.confirm || "") !== "DELETE") return json({ ok: false, error: "confirm_required", detail: "type DELETE to remove this hospital" }, 422, request);
        return json({ ok: true, deleted: await ORG.deleteOrg(env, body.orgId, actor.id) }, 200, request);
      }
      // One-tap: turn a Connect EMR connection into an OPD hospital (so it appears in the app's Hospital list
      // and its FHIR worklist auto-imports). Called from the Connect wizard's "Use in OPD" button.
      if (seg === "org" && sub === "from-connect") {
        if (needAccount()) return json({ ok: false, error: "account_required" }, 403, request);
        if (!body.connectTenantId || !body.connectConnectionId) return json({ ok: false, error: "missing_link" }, 400, request);
        const fcRefusal = await tenantLinkRefusal(env, actor, null, body.connectTenantId);   // SEC-02
        if (fcRefusal) return json({ ok: false, ...fcRefusal }, fcRefusal.status, request);
        const o = await ORG.createOrg(env, { name: body.name || "Connected Hospital", mode: "connect", connectorId: "connect" }, actor.id);
        const linked = await ORG.updateOrg(env, o.id, { connectTenantId: body.connectTenantId, connectConnectionId: body.connectConnectionId }, actor.id);
        return json({ ok: true, org: linked }, 200, request);
      }
      if (seg === "dept") { const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az); return json({ ok: true, department: await ORG.createDepartment(env, body.orgId, body, actor.id) }, 200, request); }
      if (seg === "opd") { const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az); return json({ ok: true, opd: await ORG.createOpd(env, body.orgId, body, actor.id) }, 200, request); }
      /* D7: a room's department is the id of one of THIS hospital's departments, or none. A department id
       * from another hospital would put this room's tokens on that hospital's counter name. */
      const roomDeptRefusal = async () => {
        if (!body.departmentId) return null;
        const d = await ORG.getDepartment(env, body.departmentId);
        return d && d.orgId === String(body.orgId) ? null : json({ ok: false, error: "department_not_found", message: "That department is not one of this hospital's departments." }, 422, request);
      };
      if (seg === "room" && !sub) {
        const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az);
        const bad = await roomDeptRefusal(); if (bad) return bad;
        return json({ ok: true, room: await ORG.createRoom(env, body.orgId, body, actor.id) }, 200, request);
      }
      if (seg === "room" && sub === "update") {
        const az = await azOrg(CAPS.STAFF_ADMIN, { roomId: body.roomId }); if (!az.ok) return deny(az);
        // The room must be this hospital's: an admin elsewhere could otherwise rename or retire it by id.
        const roomNow = await ORG.getRoom(env, body.roomId || "");
        if (!roomNow || roomNow.orgId !== body.orgId) return json({ ok: false, error: "not_found" }, 404, request);
        const bad = await roomDeptRefusal(); if (bad) return bad;
        return json({ ok: true, room: await ORG.updateRoom(env, body.roomId, body, actor.id) }, 200, request);
      }
      if (seg === "ward" && !sub) { const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az); return json({ ok: true, ward: await ORG.createWard(env, body.orgId, body, actor.id) }, 200, request); }
      if (seg === "ward" && sub === "update") {
        const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az);
        /* The ward must belong to the hospital the caller administers. Without this an admin of one
         * hospital could rename or deactivate another hospital's ward by naming its id. */
        const w = await ORG.getWard(env, body.wardId || "");
        if (!w || w.orgId !== body.orgId) return json({ ok: false, error: "not_found" }, 404, request);
        const wPatch = {}; for (const k of ["name", "code", "type", "active"]) if (body[k] !== undefined) wPatch[k] = body[k];
        return json({ ok: true, ward: await ORG.updateWard(env, body.wardId, wPatch, actor.id) }, 200, request);
      }
      if (seg === "bed" && !sub) { const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az); return json({ ok: true, bed: await ORG.createBed(env, body.orgId, body, actor.id) }, 200, request); }
      if (seg === "bed" && sub === "update") {
        const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az);
        // TASK 4.3: server-side concurrency, not trust in the client. Two staff racing to
        // assign/release/block the same bed get ONE winner; the loser is told to refetch and
        // retry, never handed a write that silently overwrote what they thought they saw.
        // The bed must be this hospital's: an admin elsewhere could otherwise block or release it by id.
        const bedNow = await ORG.getBed(env, body.bedId || "");
        if (!bedNow || bedNow.orgId !== body.orgId) return json({ ok: false, error: "not_found" }, 404, request);
        // BUG-MU072XAL-4EHO: retiring is how a bed is removed. A bed with a patient in it is not retired out from under them.
        if (body.active === false && bedNow.active && bedNow.state === "occupied") return json({ ok: false, error: "bed_occupied", message: "A patient is in this bed. Transfer or discharge them before retiring it." }, 409, request);
        /* A hospital that inspects cleans (supportServices.housekeepingInspection) gets a bed back from cleaning only
         * through a passed housekeeping inspection (housekeeping.js). Any other state change stays the bed board's. */
        if (bedNow.state === "cleaning" && body.state === "available") {
          const bedOrg = await ORG.getOrg(env, body.orgId);
          const ss = bedOrg && bedOrg.wardsynq && bedOrg.wardsynq.supportServices;
          if (ss && ss.housekeepingInspection === true) return json({ ok: false, error: "housekeeping_inspection_required", message: "This hospital releases a cleaned bed only after the clean is inspected. Finish and inspect it on the Housekeeping screen." }, 409, request);
        }
        try { return json({ ok: true, bed: await ORG.updateBed(env, body.bedId, body, actor.id) }, 200, request); }
        catch (e) { if (e && e.code === "bed_changed") return json({ ok: false, error: "bed_changed", message: "This bed changed under you - reload it and try again." }, 409, request); throw e; }
      }
      if (seg === "member") {   // staff lifecycle (owner/admin only): invite/role/scope + credentials + enable/disable
        const az = await azOrg(CAPS.STAFF_ADMIN); if (!az.ok) return deny(az);
        // staff.admin manages people no more powerful than the caller, and never the owner or the caller's own role.
        const mTarget = await ORG.getMembership(env, body.orgId, body.identity || "");
        const refusal = memberChangeRefusal(await ORG.getOrg(env, body.orgId), az, [actor.id, actor.email],
          body.identity, mTarget && mTarget.role, !sub && !body.remove ? body.role : null);
        if (refusal) return json({ ok: false, error: refusal, message: "Only the hospital owner, or someone holding every permission involved, can make this change." }, 403, request);
        // Each refuses an identity with no member row instead of creating one (memberMissing in the store).
        const lifecycle = async (p, unbind) => {
          const r = await p;
          const status = r && r.ok === false ? (r.error === "member_not_found" ? 404 : 422) : 200;
          // S3 P0: a credential change or removal also stops this member's phones receiving alerts.
          if (status === 200 && unbind) {
            const u = await unbindMemberDevices(env, body.orgId, body.identity, actor.id);
            if (!u.ok) return json({ ok: false, error: u.error, applied: true, message: "The change was saved, but this person's phones could not be removed from critical-result alerts. Try again." }, 502, request);
          }
          return json(r, status, request);
        };
        if (sub === "pin") return lifecycle(ORG.setMemberPin(env, body.orgId, body.identity, body.pin, actor.id), true);
        if (sub === "password") return lifecycle(ORG.setMemberPassword(env, body.orgId, body.identity, body.email, body.password, actor.id), true);
        if (sub === "disable") return lifecycle(ORG.setMemberActive(env, body.orgId, body.identity, false, actor.id), true);
        if (sub === "restore") return lifecycle(ORG.setMemberActive(env, body.orgId, body.identity, true, actor.id));
        if (sub === "reset") return lifecycle(ORG.resetMemberAccess(env, body.orgId, body.identity, actor.id), true);
        if (body.remove) return lifecycle(ORG.removeMembership(env, body.orgId, body.identity, actor.id), true);
        if (body.alertMobile !== undefined && String(body.alertMobile).trim() && !alertMobileOf(body.alertMobile)) {
          return json({ ok: false, error: "invalid_alert_mobile", message: "The alert mobile must be 10 to 15 digits, with the country code if outside India." }, 422, request);
        }
        if (body.displayName !== undefined && String(body.displayName).trim() && notAName(body.displayName)) {
          return json({ ok: false, error: "invalid_display_name", message: "The name is the person's name as the ward should read it, not a mobile number, an email or an account id." }, 422, request);
        }
        if (body.regionProfile !== undefined) {
          const mOrg = await ORG.getOrg(env, body.orgId);
          const errors = validateMemberProfile(body.regionProfile, mOrg && mOrg.region);
          if (Object.keys(errors).length) return json({ ok: false, error: "invalid_region_profile", errors }, 422, request);
        }
        // setMembership refuses a create with no role rather than writing a silent read-only viewer.
        const saved = await ORG.setMembership(env, body.orgId, body.identity, body, actor.id);
        if (saved && saved.ok === false) return json(saved, 400, request);
        return json({ ok: true, member: saved }, 200, request);
      }
      if (seg === "onboard" && sub === "clinic") {   // private-clinic quick setup: native org + one room
        if (needAccount()) return json({ ok: false, error: "account_required" }, 403, request);
        const o = await ORG.createOrg(env, { name: body.name || "My Clinic", mode: "native" }, actor.id);
        const r = await ORG.createRoom(env, o.id, { name: body.roomName || "Consulting Room", assignment: { mode: "primary", primary: actor.id, doctors: [actor.id] } }, actor.id);
        return json({ ok: true, org: o, room: r }, 200, request);
      }
      if (seg === "onboard" && sub === "hospital") {  // EMR hospital: connect org (connector by config)
        if (needAccount()) return json({ ok: false, error: "account_required" }, 403, request);
        /* A chosen id is a platform operator's call: any signed-in account naming one could claim a real
         * hospital's id before that hospital arrived, and own the org every connector points at. */
        if (body.hospitalId && !actor.isOwner) return json({ ok: false, error: "forbidden", message: "Only StewardMD can create a hospital under a chosen ID." }, 403, request);
        const chosenId = body.hospitalId ? String(body.hospitalId).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 80) : "";
        if (chosenId) {
          // A chosen id that a hospital or a clinical record already uses would make this org its staff
          // registry (_wardsynq/org.js links the two by a shared id).
          const tenant = env.CONNECT_DB ? await env.CONNECT_DB.prepare("SELECT id FROM connect_tenant WHERE id=?").bind(chosenId).first() : null;
          if (tenant || await ORG.getOrg(env, chosenId)) return json({ ok: false, error: "id_in_use", message: "That hospital ID is already in use. Choose another one." }, 409, request);
        }
        const o = await ORG.createOrg(env, { name: body.name || "Hospital", mode: "connect", connectorId: body.connectorId || null }, actor.id, { chosenId });
        return json({ ok: true, org: o }, 200, request);
      }
      if (seg === "onboard" && sub === "wardsynq") {   // self-service: a WardSynQ-native hospital (org + its own clinical-record tenant)
        if (needAccount()) return json({ ok: false, error: "account_required" }, 403, request);
        if (!env.CONNECT_DB) return json({ ok: false, error: "record_store_unavailable" }, 503, request);
        const t = await selfCreateTenant({ db: env.CONNECT_DB, identifyFn: identify }, request, env, { name: body.name });
        try {
          // The hospital's country, chosen at creation. Absent means India, as everywhere else.
          let o = await ORG.createOrg(env, { name: body.name, mode: "wardsynq", region: body.region }, actor.id);
          o = await ORG.updateOrg(env, o.id, { connectTenantId: t.id }, actor.id);
          await wsqLinkTenantOrg(env, o);
          return json({ ok: true, org: o, tenantId: t.id }, 200, request);
        } catch (e) {
          // The tenant already exists at this point - never leave it silently unlinked without saying so.
          return json({ ok: false, error: "org_create_failed", tenantId: t.id }, 500, request);
        }
      }
      if (seg === "migrate" && sub === "backfill") {  // idempotent legacy hospitalId -> org
        if (needAccount()) return json({ ok: false, error: "account_required" }, 403, request);
        if (!actor.isOwner) return json({ ok: false, error: "forbidden", message: "Legacy hospital migration is run by StewardMD." }, 403, request);
        return json({ ok: true, org: await ORG.backfillOrg(env, body.hospitalId, actor.id, body.mode, body.connectorId) }, 200, request);
      }
      // ---- nurse-station runtime: register into the pool + assign a patient to a room ----
      if (seg === "offline-series") {   // plan item 13: a desk reserves today's offline token series while it is still online
        const az = await azOrg(CAPS.QUEUE_ADD); if (!az.ok) return deny(az);
        try { return json({ ok: true, ...(await Q.reserveOfflineSeries(env, body.orgId, Q.opdDate(body.date), actor.id)) }, 200, request); }
        catch (e) { if (e && e.status) return json({ ok: false, error: e.message, message: e.detail || "" }, e.status, request); throw e; }
      }
      if (seg === "pool") {   // register a department-level walk-in into the central unassigned pool
        const az = await azOrg(CAPS.QUEUE_ADD); if (!az.ok) return deny(az);
        // Plan item 12: registering ahead of the queue is the priority right, not the desk's; dropped (the patient is still registered) without it.
        if ((body.priority || body.priorityReason) && !(await azOrg(CAPS.QUEUE_PRIORITY)).ok) { body.priority = 0; body.priorityReason = ""; }
        const org = await ORG.getOrg(env, body.orgId);
        let t;
        try { t = await Q.addToPool(env, org, body, actor.id); }
        catch (e) { if (e && e.status >= 400 && e.status < 500) return tokenRefusal(e); throw e; }
        // AUTO-ROUTE (2026-08-24): the pool exists so a big hospital's reception can triage into many
        // rooms. A clinic with exactly ONE staffed room has nothing to triage - but the ticket still sat
        // in the pool until someone tapped "Route to a room", and the doctor's app (which polls only its
        // OWN room session) never saw the patient. Staff reasonably read "Add to pool" as done.
        // So when there is exactly one room with a resolved doctor, route it there immediately.
        // Multi-room orgs are untouched: they still get the explicit triage step.
        try {
          const staffed = (await ORG.listRooms(env, org.id)).filter((r) => resolveRoomDoctor(r));
          if (staffed.length === 1) {
            await Q.assignToRoom(env, org, t.id, staffed[0], { date: body.date }, actor.id);
            t = (await Q.getTicket(env, t.id)) || t;
          }
        } catch (e) { /* routing is best-effort: the ticket still exists in the pool to route by hand */ }
        return json({ ok: true, ticket: (await ticketView(env, [t]))[0], board: await boardForOrg(env, org, body.date || "") }, 200, request);
      }
      if (seg === "assign-room") {   // nurse assigns a pool/room ticket to a specific room
        const room = await ORG.getRoom(env, body.roomId);
        if (!room || String(room.orgId) !== String(body.orgId)) return json({ ok: false, error: "room_not_found" }, 404, request);
        const az = await azOrg(CAPS.QUEUE_ASSIGN, { roomId: room.id, departmentId: room.departmentId }); if (!az.ok) return deny(az);
        // Setting urgent priority needs QUEUE_PRIORITY separately - reception may route but not mark urgent. Drop the
        // priority (never deny the whole routing) unless the actor also holds it, so a crafted request can't bypass the role.
        const azP = body.priorityReason ? await azOrg(CAPS.QUEUE_PRIORITY, { roomId: room.id, departmentId: room.departmentId }) : { ok: false };
        const org = await ORG.getOrg(env, body.orgId);
        try { await Q.assignToRoom(env, org, body.ticketId, room, { priorityReason: (azP.ok ? body.priorityReason : ""), reason: body.reason, date: body.date, doctorName: body.doctorName }, actor.id); }
        catch (e) { return json({ ok: false, error: (e && e.message) || "assign_failed" }, (e && e.status) || 500, request); }
        return json({ ok: true, board: await boardForOrg(env, org, body.date || "") }, 200, request);
      }
      // ---- Oncology treatment plans (Phase 2 data layer + Phase 5 cycle/clearance/nurse execution;
      // suggest-and-confirm, no auto-order). Every mutating route is inert (501) until
      // QUEUE_ONCO_WRITE=1; then role-split via requireOrgOrGlobal, authorized against the underlying
      // plan's OWN hospitalId - resource is fetched first (cycle -> its plan) so a caller can never
      // borrow a hospitalId they belong to to reach a cycle/plan that belongs to a different org.
      // DOCTOR cap (EMR_TREAT, same cap the timeline "extend"/assessment write path uses): create
      // plan, confirm & activate plan, create cycle, resolve clearance, confirm cycle to ready.
      // NURSE cap (EMR_VITALS, same cap the "record vitals" timeline path uses - the least-privilege
      // clinical-write cap a nurse/intern/resident/doctor role actually holds, unlike QUEUE_VIEW which
      // every role including a bare "viewer" has): start a cycle, record administration, complete a
      // cycle. A nurse can never create/dose/override/confirm-to-ready (spec R11).
      if (seg === "onco") {
        if (!oncoWriteEnabled(env)) return json({ error: "onco_write_disabled" }, 501, request);
        const sub2 = parts[2] || "";
        if (sub === "plan" && !sub2) {   // create - DOCTOR
          const tmpl = oncoProtocolTemplate(body.protocolId) || clientProtocolTemplate(body.template);
          if (!tmpl) return json({ ok: false, error: "protocol_not_found" }, 404, request);
          await requireOrgOrGlobal(env, actor, body.hospitalId || body.orgId, CAPS.EMR_TREAT);
          return json({ ok: true, plan: await ONCO.createPlan(env, body, tmpl) }, 200, request);
        }
        if (sub === "plan" && sub2 === "confirm") {   // confirm & activate - DOCTOR
          const plan = await ONCO.getPlan(env, body.planId);
          if (!plan) return json({ ok: false, error: "not_found" }, 404, request);
          await requireOrgOrGlobal(env, actor, plan.hospitalId || plan.orgId, CAPS.EMR_TREAT, plan.doctorUid);
          // Options-form call -> Phase F pre-activation gate runs. physicianConfirmed must be an EXPLICIT
          // client true (the doctor's CONFIRM & ACTIVATE tap); it is never inferred, so activation is
          // gated and never automatic. The gate throws (400) with the blocker list on any failure.
          try { return json({ ok: true, plan: await ONCO.confirmPlan(env, body.planId, { overrides: body.overrides || [], physicianConfirmed: body.physicianConfirmed === true }) }, 200, request); }
          catch (e) { return json({ ok: false, error: (e && e.message) || "confirm_failed" }, 400, request); }
        }
        if (sub === "plan" && sub2 === "emr") {   // ADD TO EMR (structured write) - DOCTOR, EXPLICIT action ONLY, only after activation
          const plan = await ONCO.getPlan(env, body.planId);
          if (!plan) return json({ ok: false, error: "not_found" }, 404, request);
          await requireOrgOrGlobal(env, actor, plan.hospitalId || plan.orgId, CAPS.EMR_TREAT, plan.doctorUid);
          if (plan.status !== "active") return json({ ok: false, error: "plan_not_active" }, 400, request);   // never before CONFIRM & ACTIVATE
          // GHIS auth: writing into the LIVE hospital EMR needs the doctor's GHIS session token (its own
          // header, never a URL param, never the Firebase Authorization Bearer). No GHIS session -> no write.
          const ghisToken = request.headers.get("X-Ghis-Token") || "";
          if (!ghisToken) return json({ ok: false, error: "ghis_auth_required" }, 401, request);
          // Which structured fields the EMR supports is owner-config (VERIFIED slots only); default none.
          // The GHIS structured-write network call stays unwired here until a real oncology payload is
          // captured (same discipline as prescribe() in functions/api/ghis), so with no emrWrite dep every
          // field falls back to the attached Tata PDF - never a fabricated structured write.
          // ponytail: supported-field config is the calibration knob for a real EMR; wire deps.emrWrite/
          // emrAttachPdf here once the GHIS oncology payload is captured + verified.
          let supported = []; try { supported = JSON.parse(env.QUEUE_ONCO_EMR_FIELDS || "[]"); } catch (e) { supported = []; }
          try { return json({ ok: true, emr: await ONCO.writePlanToEmr(env, body.planId, { supportedFields: supported, diagnosis: body.diagnosis || "", patientName: body.patientName || "", by: actor.id }) }, 200, request); }
          catch (e) { return json({ ok: false, error: (e && e.message) || "emr_write_failed" }, 400, request); }
        }
        if (sub === "cycle" && !sub2) {   // create - DOCTOR
          const plan = await ONCO.getPlan(env, body.planId);
          if (!plan) return json({ ok: false, error: "not_found" }, 404, request);
          await requireOrgOrGlobal(env, actor, plan.hospitalId || plan.orgId, CAPS.EMR_TREAT, plan.doctorUid);
          return json({ ok: true, cycle: await ONCO.createCycle(env, body.planId, body.cycleNo) }, 200, request);
        }
        if (sub === "cycle" && sub2 === "clearance") {   // pre-chemo clearance attestation - DOCTOR
          const cyc = await ONCO.getCycle(env, body.cycleId);
          if (!cyc) return json({ ok: false, error: "not_found" }, 404, request);
          const plan = await ONCO.getPlan(env, cyc.planId);
          await requireOrgOrGlobal(env, actor, plan && (plan.hospitalId || plan.orgId), CAPS.EMR_TREAT, plan && plan.doctorUid);
          try { return json({ ok: true, cycle: await ONCO.resolveClearance(env, body.cycleId, { checks: body.checks || [], status: body.status, by: actor.id }) }, 200, request); }
          catch (e) { return json({ ok: false, error: (e && e.message) || "clearance_failed" }, 400, request); }
        }
        if (sub === "cycle" && sub2 === "confirm") {   // planned -> ready, BLOCKED unless clearance is "cleared" - DOCTOR
          const cyc = await ONCO.getCycle(env, body.cycleId);
          if (!cyc) return json({ ok: false, error: "not_found" }, 404, request);
          const plan = await ONCO.getPlan(env, cyc.planId);
          await requireOrgOrGlobal(env, actor, plan && (plan.hospitalId || plan.orgId), CAPS.EMR_TREAT, plan && plan.doctorUid);
          try { return json({ ok: true, cycle: await ONCO.confirmCycle(env, body.cycleId) }, 200, request); }
          catch (e) { return json({ ok: false, error: (e && e.message) || "confirm_failed" }, 400, request); }
        }
        if (sub === "cycle" && sub2 === "start") {   // ready -> administering ("nurse starts") - NURSE
          const cyc = await ONCO.getCycle(env, body.cycleId);
          if (!cyc) return json({ ok: false, error: "not_found" }, 404, request);
          const plan = await ONCO.getPlan(env, cyc.planId);
          await requireOrgOrGlobal(env, actor, plan && (plan.hospitalId || plan.orgId), CAPS.EMR_VITALS, plan && plan.doctorUid);
          try { return json({ ok: true, cycle: await ONCO.startCycle(env, body.cycleId) }, 200, request); }
          catch (e) { return json({ ok: false, error: (e && e.message) || "start_failed" }, 400, request); }
        }
        if (sub === "cycle" && sub2 === "complete") {   // administering -> done - NURSE
          const cyc = await ONCO.getCycle(env, body.cycleId);
          if (!cyc) return json({ ok: false, error: "not_found" }, 404, request);
          const plan = await ONCO.getPlan(env, cyc.planId);
          await requireOrgOrGlobal(env, actor, plan && (plan.hospitalId || plan.orgId), CAPS.EMR_VITALS, plan && plan.doctorUid);
          try { return json({ ok: true, cycle: await ONCO.completeCycle(env, body.cycleId) }, 200, request); }
          catch (e) { return json({ ok: false, error: (e && e.message) || "complete_failed" }, 400, request); }
        }
        if (sub === "admin" && !sub2) {   // record one administration row (append-only) - NURSE
          const cyc = await ONCO.getCycle(env, body.cycleId);
          if (!cyc) return json({ ok: false, error: "not_found" }, 404, request);
          const plan = await ONCO.getPlan(env, cyc.planId);
          await requireOrgOrGlobal(env, actor, plan && (plan.hospitalId || plan.orgId), CAPS.EMR_VITALS, plan && plan.doctorUid);
          return json({ ok: true, admin: await ONCO.recordAdmin(env, Object.assign({}, body, { administeredBy: actor.id })) }, 200, request);
        }
        return json({ ok: false, error: "not_found" }, 404, request);
      }
      const { s, err } = await loadSessionFor(env, body.sessionId, actor, request); if (err) return err;
      if (seg === "ticket" && sub === "contact") {
        await requireSessionCap(env, actor, s, CAPS.QUEUE_ADD);
        try {
          const t = await Q.updateTicketContact(env, s, body.ticketId, body.mobile, actor.id);
          return json({ ok: true, ticket: (await ticketView(env, [t]))[0], patientRecordChanged: false }, 200, request);
        } catch (e) { if (e && e.status) return json({ ok: false, error: e.message, message: e.detail || "" }, e.status, request); throw e; }
      }
      if (seg === "ticket" && sub === "resend") {
        await requireSessionCap(env, actor, s, CAPS.QUEUE_ADD);
        try {
          const r = await Q.resendTicketMessage(env, s, body.ticketId, actor.id);
          const tv = r.ticket ? (await ticketView(env, [r.ticket]))[0] : undefined;
          if (r.state === "sent") return json({ ok: true, state: "sent", event: r.event, channel: r.channel || "", resendCount: r.resendCount, ticket: tv }, 200, request);
          if (r.state === "limit_reached") return json({ ok: false, state: "limit_reached", error: "resend_limit", message: "Resend limit reached. Wait a minute between resends, and at most 3 per visit.", retryAfterSeconds: r.retryAfterSeconds || 0, resendCount: r.resendCount }, 429, request);
          if (r.state === "not_configured") return json({ ok: false, state: "not_configured", error: "not_configured", message: "Messaging is not set up for this hospital, so no message was sent.", resendCount: r.resendCount }, 409, request);
          return json({ ok: false, state: "failed", error: "send_failed", reason: r.reason || "send_failed", message: "The message could not be sent: " + (r.reason || "send_failed") + ".", event: r.event, channel: r.channel || "", resendCount: r.resendCount, ticket: tv }, 502, request);
        } catch (e) { if (e && e.status) return json({ ok: false, error: e.message, message: e.detail || "" }, e.status, request); throw e; }
      }
      /* VIDEO VISIT, THE HOSPITAL'S SIDE (functions/_telehealth.js). Every route refuses with 409 while the hospital has no
       * video server saved. enable: the desk records who agreed (the consent and its audit row are one commit) and the visit
       * gets its room. start: the doctor takes the patient in and gets the room address (audited). send-link: the patient's
       * waiting-page link by SMS/WhatsApp, no name or MR number in it. */
      if (seg === "tele" && (sub === "enable" || sub === "start" || sub === "send-link")) {
        const cfg = TELE.telehealthSettings(await ORG.getOrg(env, s.orgId || s.hospitalId), env);
        if (!cfg.on) return json({ ok: false, error: "video_off", message: "Video visits are off for this hospital. An administrator turns them on under Admin Center > Hospital > Video visits." }, 409, request);
        await requireSessionCap(env, actor, s, sub === "enable" ? CAPS.QUEUE_ADD : CAPS.QUEUE_STATUS);
        const t0 = await Q.getTicket(env, body.ticketId || "");
        if (!t0 || t0.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
        if (sub === "enable") {
          const c = TELE.consentFrom(body.teleConsent);
          if (!c.ok) return json({ ok: false, error: c.error, message: c.error === "unknown_giver" ? "Pick who agreed to the video visit from the list." : "Record who agreed to a video visit before it becomes one. Nothing was saved." }, 422, request);
          let t;
          try { t = await Q.makeTeleconsult(env, s, t0.id, { givenBy: c.givenBy, by: actor.id }, actor.id); }
          catch (e) { if (e && e.status === 409) return json({ ok: false, error: e.message, message: e.detail || "" }, 409, request); throw e; }
          await syncEncounter(request, env, s, t);   // the record's Encounter learns it is a virtual visit
          // A WardSynQ hospital also keeps the consent on the patient's record (best-effort; the ticket already carries it).
          let teleConsentRecord = null;
          const tOrg = await ORG.getOrg(env, s.orgId || s.hospitalId), tMig = await wsqForcedMigration(env, tOrg);
          if (tMig && !tMig.error && t.patientId) teleConsentRecord = await recordTeleConsent(request, env, { migration: tMig, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, tMig.tenantId), orgId: tOrg.id, wsqCfg: tOrg.wardsynq || null }, t.patientId, c.givenBy);
          if (teleConsentRecord) return json({ ok: true, ticket: (await ticketView(env, [t]))[0], teleConsentRecord }, 200, request);
          return json({ ok: true, ticket: (await ticketView(env, [t]))[0] }, 200, request);
        }
        if (!t0.teleconsult) return json({ ok: false, error: "not_teleconsult", message: "This is not a video visit. Tap Video visit and record the consent first." }, 409, request);
        if (sub === "start") {
          if (t0.status !== "in_consultation") {
            if (!canTransition(t0.status, "in_consultation")) return json({ ok: false, error: "visit_closed", message: "This visit is not waiting, so the video call cannot start." }, 409, request);
            await Q.setStatus(env, s, t0.id, "in_consultation", actor.id);
          }
          const t = (await Q.getTicket(env, t0.id)) || t0;
          await Q.qAudit(env, { hospitalId: s.hospitalId, ticketId: t.id, actor: actor.id, action: "tele_start", meta: "" });
          if (t0.status !== "in_consultation") await syncEncounter(request, env, s, t);
          return json({ ok: true, roomUrl: TELE.roomUrl(cfg.baseUrl, t.teleRoom), tickets: await ticketView(env, await Q.listTickets(env, s.id)) }, 200, request, { "Cache-Control": "no-store" });
        }
        if (!TELE.joinState(t0).live) return json({ ok: false, error: "visit_closed", message: "This visit has ended, so no link was sent." }, 409, request);
        const link = TELE.patientLink(env.QUEUE_LINK_BASE, (await Q.linkFor(env, t0)).token);
        const sent = await notifyTeleLink(env, s, t0, TELE.inviteText(link), link);
        return json({ ok: true, sent: !!(sent && sent.ok), reason: (sent && sent.reason) || "", url: link }, 200, request);
      }
      if (seg === "ticket") {
        await requireSessionCap(env, actor, s, CAPS.QUEUE_ADD);
        if (body.priority || body.priorityReason) { try { await requireSessionCap(env, actor, s, CAPS.QUEUE_PRIORITY); } catch (e) { body.priority = 0; body.priorityReason = ""; } }   // plan item 12, as /pool
        let t;
        try { t = await Q.addTicket(env, s, body, actor.id); }
        catch (e) { if (e && e.status >= 400 && e.status < 500) return tokenRefusal(e); throw e; }
        await syncEncounter(request, env, s, t);   // open: today's visit begins at check-in
        return json({ ok: true, ticket: (await ticketView(env, [t]))[0] }, 200, request);
      }
      if (seg === "import") {
        await requireSessionCap(env, actor, s, CAPS.QUEUE_ADD);
        const before = new Set((await Q.listTickets(env, s.id)).map((x) => x.id));
        const r = await importRoster(env, s, body.rows || [], actor.id);
        const tickets = await Q.listTickets(env, s.id);
        // Only the tickets THIS import actually created — not the whole roster on every poll (see
        // migrate-encounter.js's header on the reconciliation cancel this diff does not catch either).
        for (const t of tickets) { if (!before.has(t.id)) await syncEncounter(request, env, s, t); }
        return json({ ok: true, imported: r.imported, skipped: r.skipped, removed: r.removed, issues: r.issues || [], tickets: await ticketView(env, tickets) }, 200, request);
      }
      // OPD engine → resolveOpdSource(org) → connector → existing EMR. Server pulls the worklist via the
      // org's connector (GHIS or other) instead of the client hitting /api/ghis; degrades to native.
      if (seg === "import-from-source") {
        await requireSessionCap(env, actor, s, CAPS.QUEUE_ADD);
        // A stored connect org (linked to an EMR-Connect hospital) uses its own connector + linkage; a GHIS
        // org (env-mapped hospitalId like "manual", no stored record) falls back to the env connector map.
        const stored = await ORG.getOrg(env, s.hospitalId);
        const org = (stored && stored.mode === "connect") ? stored : opdOrgFor(env, s.hospitalId);
        const ghisToken = request.headers.get("X-Ghis-Token") || "";
        const before = new Set((await Q.listTickets(env, s.id)).map((x) => x.id));
        const r = await importFromSource(env, s, org, { ghisToken: ghisToken, date: body.date || "", cb: body.cb || "", actor: actor.id });
        const tickets = await Q.listTickets(env, s.id);
        for (const t of tickets) { if (!before.has(t.id)) await syncEncounter(request, env, s, t); }
        return json({ ok: true, source: r.source, connector: org.connectorId || null, imported: r.imported || 0, skipped: r.skipped || 0, removed: r.removed || 0, issues: r.issues || [], degraded: !!r.degraded, native: !!r.native, tickets: await ticketView(env, tickets) }, 200, request);
      }
      if (seg === "advance") { await requireSessionCap(env, actor, s, CAPS.QUEUE_STATUS); return json({ ok: true, tickets: await ticketView(env, await Q.advance(env, s, actor.id)) }, 200, request); }
      if (seg === "status") {
        await requireSessionCap(env, actor, s, CAPS.QUEUE_STATUS);
        const tickets = await Q.setStatus(env, s, body.ticketId, body.status, actor.id);
        // Continuation and close both land here: recordEncounterSync reads the ticket's CURRENT
        // status (whatever it just became) and maps it itself — see migrate-encounter.js's header.
        const changed = tickets.find((x) => x.id === body.ticketId);
        /* D13: a no-show is not the end of the visit any more (it can be recalled), so its Encounter is not
         * closed on it: a closed Encounter can never be reopened (migrate-encounter.js), and a recalled
         * patient's visit would have nowhere to be recorded. */
        if (changed && changed.status !== "no_show") await syncEncounter(request, env, s, changed);
        return json({ ok: true, tickets: await ticketView(env, tickets) }, 200, request);
      }
      if (seg === "no-show" && sub === "recall") {
        // Recalling puts the patient at the head of their band: that is a reorder, so it needs queue.reorder.
        await requireSessionCap(env, actor, s, CAPS.QUEUE_REORDER);
        try { return json({ ok: true, tickets: await ticketView(env, await Q.recallNoShow(env, s, body.ticketId, body, actor.id)) }, 200, request); }
        catch (e) {
          const say = { reason_required: "Say why the patient is recalled.", not_no_show: "This patient is not marked no-show.", recall_window_passed: "A no-show can be recalled for 4 hours. Register the patient again.", session_ended: "This OPD session has ended. Register the patient again.", ticket_changed: "This patient changed while you were recalling them. Reload and try again." };
          if (e && say[e.message]) return json({ ok: false, error: e.message, message: say[e.message] }, e.status, request);
          throw e;
        }
      }
      if (seg === "priority") { await requireSessionCap(env, actor, s, CAPS.QUEUE_PRIORITY); return json({ ok: true, tickets: await ticketView(env, await Q.setPriority(env, s, body.ticketId, { reason: body.reason, note: body.note }, actor.id)) }, 200, request); }
      if (seg === "move") { await requireSessionCap(env, actor, s, CAPS.QUEUE_REORDER); return json({ ok: true, tickets: await ticketView(env, await Q.moveTicket(env, s, body.ticketId, body, actor.id)) }, 200, request); }
      if (seg === "assign") { await requireSessionCap(env, actor, s, CAPS.QUEUE_ASSIGN); return json({ ok: true, tickets: await ticketView(env, await Q.assignTicket(env, s, body.ticketId, body.toDoctorUid, body, actor.id)) }, 200, request); }
      if (seg === "revoke") { await requireSessionCap(env, actor, s, CAPS.QUEUE_REMOVE); await Q.revokeTicket(env, s, body.ticketId, actor.id); return json({ ok: true, tickets: await ticketView(env, await Q.listTickets(env, s.id)) }, 200, request); }
      if (seg === "session" && sub === "status") {
        await requireSessionCap(env, actor, s, CAPS.SESSION_MANAGE);
        const sess = await Q.setSessionStatus(env, s, body, actor.id);
        try { await Q.recompute(env, sess); } catch (e) {}   // plan item 14: estimates move now, and the waiting hall hears the doctor is running late
        return json({ ok: true, session: sess }, 200, request);
      }

      // Add a clinical entry to the encounter timeline. Vitals => nurse (EMR_VITALS); notes/meds/
      // assessment => doctor (EMR_TREAT). "Add to timeline" for meds writes ONLY here (no pharmacy/EMR).
      if (seg === "timeline" && sub === "revoke-link") {   // SEC-12: stop the patient's timeline link on its own
        await requireSessionCap(env, actor, s, CAPS.EMR_TREAT);
        const t = await Q.getTicket(env, body.ticketId);
        if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
        const rv = await QT.revokeTimelineLink(env, t.id);
        if (rv.error) return json({ ok: false, error: rv.error }, 404, request);
        await Q.qAudit(env, { hospitalId: s.hospitalId, ticketId: t.id, actor: actor.id, action: "link_revoke", meta: "timeline" });
        return json({ ok: true }, 200, request);
      }
      if (seg === "timeline" && sub === "extend") {
        await requireSessionCap(env, actor, s, CAPS.EMR_TREAT);
        const t = await Q.getTicket(env, body.ticketId);
        if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
        const ext = await QT.extendTimeline(env, t.id, body.days);
        // Was ok:true with an error inside it, so a missing timeline looked like a success.
        if (ext.error) return json({ ok: false, error: ext.error }, ext.error === "not_found" ? 404 : 409, request);
        await Q.qAudit(env, { hospitalId: s.hospitalId, ticketId: t.id, actor: actor.id, action: "link_extend", meta: new Date(ext.linkExpiresAt).toISOString() });
        return json(ext, 200, request);
      }
      if (seg === "timeline") {
        const isVitals = QT.tlKind(body.kind) === "vitals";
        const isAssessment = QT.tlKind(body.kind) === "assessment";
        const isSignOff = isAssessment && body.signOff === true;   // the doctor's Authorise, after GHIS confirmed it
        // The doctor's investigation order rides the kind:"note" line it ALREADY mirrors as, told
        // apart by the structured `order` payload opd-emr.js now sends beside the sentence. A plain
        // note (the many other things that kind carries) has no `order` and is untouched.
        const isInvOrder = QT.tlKind(body.kind) === "note" && !!body.order && typeof body.order === "object";
        // The prescription rides its own kind:"medication" line the same way, told apart by the
        // structured `rx` payload. A "medication" line with no `rx` (the local clinic store's
        // "Medication added to the record") is not a prescription and is untouched.
        const isPrescription = QT.tlKind(body.kind) === "medication" && !!body.rx && typeof body.rx === "object";
        // Immunisation has its OWN cap (owner-decided: doctor + authorised staff). Not emr.treat, because
        // the nurse who administers the dose must be able to record it; not emr.vitals, because this can
        // end up permanently in a national health record once the care context is linked. Reception,
        // supervisor and cashier hold neither and are refused.
        const isImmunization = QT.tlKind(body.kind) === "immunization";
        await requireSessionCap(env, actor, s, isVitals ? CAPS.EMR_VITALS : isImmunization ? CAPS.EMR_IMMUNISE : CAPS.EMR_TREAT);
        const t = await Q.getTicket(env, body.ticketId);
        if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
        // MaikOS vitals sync: the nurse's structured vitals ride on the ticket itself, so the
        // doctor's EMR (queue.js -> opd-emr.js "Initial Assessment") prefills BP/Pulse/Temp/SpO2/
        // RR/Weight/GRBS without re-parsing timeline text. The ticket mirror is best-effort and
        // never fails the save; the same payload also travels as the timeline entry's structured
        // data (appendTimeline's `data`), so a reader can prefer either source.
        const vitalsData = (isVitals && body.vitals && typeof body.vitals === "object") ? { vitals: body.vitals } : null;
        if (vitalsData) { try { await fsCommit(env, [wUpdate(env, "q_tickets/" + t.id, { vitals: body.vitals, updatedAt: Date.now() })]); } catch (e) {} }
        if (isImmunization) {
          // The CODE is validated against the IG's value set server-side. A client-supplied code is a
          // claim, and an unrecognised one would put an invented SNOMED concept into a patient's PHR - so
          // it is refused rather than stored as free text. The display is taken from the IG, never the body.
          // An OPD timeline entry, not a WardSynQ record type: the ward chart's Immunization record is
          // functions/_wardsynq/immunization.js, and what ABDM lands is filed there (sccm adapter).
          const built = buildImmunisation(body);
          if (built.error) return json({ ok: false, error: built.error }, 400, request);
          const imm = await QT.appendTimeline(env, s, t, "immunization", built.data.text, actor.id, built.data);
          return json(Object.assign({ ok: true }, imm), 200, request);
        }
        // NATIVE WARDSYNQ HOSPITAL (org.mode "wardsynq"): vitals, assessment and investigation orders
        // go DIRECTLY to the WardSynQ record for such an org - no GHIS to shadow, so this bypasses the
        // global WARDSYNQ_RECORD flag entirely (stays OFF/untouched - it governs the separate
        // GHIS-shadow feature). org.mode is the ONLY signal, never inferred; every other mode (native
        // personal clinic, connect FHIR EMR, GHIS) takes the unchanged flag-gated path below. Reuses
        // the SAME migrator/ctx dispatch and recordX functions verbatim - only how `mig` is computed
        // differs. PRESCRIPTIONS, since 2026-09-06 (second pass): forced authoritative like the other
        // three. The order check (opd-rx-check.js) is asked here again, on the server: a serious finding,
        // or a check that did not run, needs the prescriber's reason; nothing found needs nothing.
        let wsqMig = null;
        let wsqOrg = null;
        if (isVitals || isAssessment || isInvOrder || isPrescription) {
          const wOrg = await ORG.getOrg(env, s.orgId || s.hospitalId);
          wsqMig = await wsqForcedMigration(env, wOrg); wsqOrg = wOrg;
          if (wsqMig && wsqMig.error) return json({ ok: false, error: wsqMig.error }, 409, request);
        }
        // Four independent migrations share this one endpoint, because that is where each write
        // already lands: the nurse's vitals (_wardsynq/migrate-vitals.js), the doctor's assessment
        // (_wardsynq/migrate-assessment.js), the investigation order (_wardsynq/migrate-inv-order.js)
        // and, since 2026-09-06, the prescription (_wardsynq/migrate-prescription.js). Each reads its
        // OWN tenant settings key, so a clinic can run vitals on and prescriptions off. A "note" with
        // no `order`, and a "medication" with no `rx`, are both still untouched. With the tenant "off"
        // (the default, and every tenant today) no branch is entered and the response is unchanged.
        //
        // The prescription additionally cannot fire at all for a GHIS/Connect hospital until GHIS
        // prescribing is verified and enabled (QUEUE_EMR_PRESCRIBE_OK): /prescribe answers 501 today
        // and opd-emr.js's postWrite returns before the timeline mirror, so a prescription GHIS
        // refused reaches nothing here. A wardsynq org has no GHIS gate to wait on - see wsqMig above.
        const mig = wsqMig || (isVitals ? await vitalsMigration(env, s, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow })
          : isAssessment ? await assessmentMigration(env, s, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow })
          : isInvOrder ? await invOrderMigration(env, s, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow })
          : isPrescription ? await prescriptionMigration(env, s, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow })
          : { mode: "off" });
        let rxSafety = null;
        if (isPrescription && wsqMig) {
          rxSafety = await opdRxCheck(request, env, wsqOrg, wsqMig.tenantId, t, body.rx);
          const no = opdRefusal(rxSafety, body.overrideReason);
          if (no) return json({ ok: false, error: "record_refused", safety: rxSafety, wardsynq: { ok: false, written: 0, ...no } }, 409, request);
        }
        const migrator = isVitals ? recordVitals : isSignOff ? recordAssessmentSignOff : isInvOrder ? recordInvestigationOrder : isPrescription ? recordPrescription : recordAssessment;
        if (mig.mode !== "off") {
          const ctx = isVitals
            ? { migration: mig, session: s, ticket: t, vitals: body.vitals, note: body.vitals && body.vitals.note, recordedAt: new Date().toISOString(), actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId) }
            : isInvOrder
            ? { migration: mig, session: s, ticket: t, order: body.order, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId) }
            : isPrescription
            ? { migration: mig, session: s, ticket: t, rx: body.rx, safety: rxSafety, overrideReason: body.overrideReason, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId) }
            : { migration: mig, session: s, ticket: t, vals: body.vals, baseVersion: body.baseVersion, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId) };
          if (mig.mode === "authoritative") {
            // The record must accept before the timeline copy is made — true for vitals, whose
            // record write and timeline write are peers in this ONE request. For the assessment, the
            // investigation order and the prescription the GHIS write already happened via a wholly
            // separate request before this endpoint was even reached (each migrate-*.js explains
            // why); "authoritative" there means the refusal is reported to the caller, not that
            // anything upstream is undone.
            const rec = await migrator(request, env, ctx);
            if (!rec.ok) return json({ ok: false, error: "record_refused", wardsynq: rec }, rec.status || 502, request);
            // Best-effort allergy capture, wardsynq-native content saves ONLY (never sign-off, which
            // carries no vals; never a GHIS-shadow tenant that happens to also be authoritative -
            // wsqMig, not mig.mode alone, is what distinguishes them). Reuses the SAME
            // Known_allergies_details field the assessment form already asks every doctor - no new
            // UI. A failure here must never affect the assessment's own success: it is exactly the
            // syncEncounter() contract (await, but the result changes nothing about this response).
            if (isAssessment && !isSignOff && wsqMig) {
              try { await recordAllergiesFromAssessment(request, env, { migration: mig, ticket: t, vals: body.vals, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId), rulePack: getRulePack() }); } catch (e) {}
            }
            // Same contract as the allergies: the signature stands whether or not the problem list took it.
            if (isSignOff && wsqMig) {
              try { await recordDiagnosesFromAssessment(request, env, ctx); } catch (e) {}
            }
            const legacy = await QT.appendTimeline(env, s, t, body.kind, body.text, actor.id, vitalsData || undefined);
            return json(Object.assign({ ok: true }, legacy, { wardsynq: rec }), 200, request);
          }
          // shadow: the timeline is still what the ward reads; the record write reports, never throws.
          const legacy = await QT.appendTimeline(env, s, t, body.kind, body.text, actor.id, vitalsData || undefined);
          const rec = await migrator(request, env, ctx);
          return json(Object.assign({ ok: true }, legacy, { wardsynq: rec }), 200, request);
        }
        // Off (no migration): the original single line, unchanged for every pre-existing payload.
        // Only a vitals write carrying structured values takes the data-carrying variant above it.
        if (vitalsData) return json(Object.assign({ ok: true }, await QT.appendTimeline(env, s, t, body.kind, body.text, actor.id, vitalsData)), 200, request);
        return json(Object.assign({ ok: true }, await QT.appendTimeline(env, s, t, body.kind, body.text, actor.id)), 200, request);
      }
      // A mirror of a READ, not of a write (migrate-results.js's header explains why this is its own
      // segment rather than riding "timeline"): after the client fetches a lab/radiology result from
      // GHIS via /api/ghis (unchanged, untouched by this route), it separately reports what it saw
      // here so a tenant with the migration on can also file it as a DiagnosticReport. There is no
      // legacy timeline entry to append — a result is not a new sentence in the visit summary, it is
      // GHIS data becoming available. Requires EMR_TREAT: see migrate-results.js for why a nurse's
      // Observation-only write scope makes this a doctor-only mirror, unlike the vitals write above.
      if (seg === "result") {
        await requireSessionCap(env, actor, s, CAPS.EMR_TREAT);
        const t = await Q.getTicket(env, body.ticketId);
        if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
        const mig = await resultsMigration(env, s, { getOrg: ORG.getOrg, tenantRow: wsqTenantRow });
        const rec = await recordResult(request, env, { migration: mig, ticket: t, source: body.source, order: body.order, detail: body.detail, actorDeps: wsqActorDeps(env), recordDeps: wsqRecordDeps(env, mig.tenantId) });
        // Best-effort either way: GHIS's read already happened and is not reopened by this outcome.
        return json({ ok: true, wardsynq: rec }, 200, request);
      }
      // Slide-to-checkout: seal + share the timeline, close the patient, call the next.
      if (seg === "checkout") {
        await requireSessionCap(env, actor, s, CAPS.QUEUE_STATUS);
        const t = await Q.getTicket(env, body.ticketId);
        if (!t || t.sessionId !== s.id) return json({ ok: false, error: "not_found" }, 404, request);
        const fin = await QT.finalizeCheckout(env, s, t, actor.id);
        if (t.status !== "in_consultation" && t.status !== "completed") await Q.setStatus(env, s, t.id, "in_consultation", actor.id).catch(() => {});
        await Q.setStatus(env, s, t.id, "completed", actor.id).catch(() => {});
        // Close: the visit just ended. Read the ticket back rather than trust `t`, which is still the
        // PRE-checkout snapshot taken above.
        const closed = await Q.getTicket(env, t.id);
        if (closed) await syncEncounter(request, env, s, closed);
        // The clinic's own number fills the SMS template's "contact us at"; without one the link goes by WhatsApp only.
        let clinic = null; try { clinic = await ORG.getOrg(env, s.hospitalId); } catch (e) {}
        let sent = null; try { sent = await notifyTimeline(env, s, t, fin.url, clinic && clinic.phone); } catch (e) {}   // WhatsApp/SMS the link
        const tickets = await Q.callNext(env, s, actor.id);
        return json({ ok: true, timelineUrl: fin.url, linkExpiresAt: fin.linkExpiresAt, sent: !!(sent && sent.ok), tickets: await ticketView(env, tickets) }, 200, request);
      }
    }

    return json({ ok: false, error: "not_found" }, 404, request);
  } catch (e) {
    const status = (e && e.status) || 500;
    /* OBSERVABILITY, 2026-09-10. The single choke point every unhandled exception on this router
     * already passes through - the one place a request-error + latency line can be emitted with no
     * new plumbing and no new risk to the response itself. PHI-free by construction: `seg` is a URL
     * PATH SEGMENT ("ward", "auth", "patient" - a route name, never patient content), and
     * observability.js's own allow-list refuses anything else. Never blocks or alters the response -
     * logEvent() cannot throw, and is called AFTER the response is already decided. */
    logEvent(KIND.REQUEST_ERROR, { route: seg, status, durationMs: Date.now() - __t0, code: e && e.name });
    return json({ ok: false, error: (e && e.message) || "error" }, status, request);
  }
}
