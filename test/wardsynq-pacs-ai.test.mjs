/* test/wardsynq-pacs-ai.test.mjs - the PACS-AI bridge (pacs-ai.js, imaging-ai.js).
 *
 * A fake PACS-AI follows pacs-ai-backend v1.1.0's published shapes: POST /api/v1/iam/login
 * answers {data:{sessionToken}}, sessions die with a 401, unaccepted policies answer 428,
 * DICOMweb lives at /api/proxy/orthanc/dicom-web, latest-results lists metadata only and the
 * stored result is read per job. NOT verified against a live PACS-AI.
 *
 * node --test --experimental-test-module-mocks test/wardsynq-pacs-ai.test.mjs
 */
import { as, seed, docs, H, T, ORG_ID, ADMIN, NURSE, HR, DOCTOR, OTHER_ADMIN, withFetch } from "./wardsynq-connectors-harness.mjs";
import { createHash } from "node:crypto";
const RADIOLOGIST = "radiologist@example.test";
import { test } from "node:test";
import assert from "node:assert/strict";

const P = await import("../functions/_wardsynq/pacs-ai.js");
const { CONNECTOR_TYPE } = await import("../functions/_wardsynq/connectors.js");

const BASE = "https://93.184.216.34/api";
const PASSWORD = "pacs-ai-service-password-do-not-leak";
const STUDY_UID = "1.2.840.113619.2.55.3.604688119.969";
const SETTINGS = { pacsAiUrl: BASE, tenantId: "tenant-hospital-1", email: "wardsynq@pacs.example" };

/** A fake PACS-AI. opts: { policy428, expireFirst, noResults, wrongStudy } */
function fakePacsAi(opts = {}) {
  const calls = [];
  let logins = 0, tokenSeq = 0, validToken = null, expiredOnce = false;
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetchImpl = async (url, init) => {
    const u = String(url);
    calls.push({ url: u, method: (init && init.method) || "GET", headers: (init && init.headers) || {}, body: init && init.body });
    if (u === `${BASE}/v1/iam/login`) {
      logins++;
      const sent = JSON.parse(init.body);
      assert.equal(sent.tenantId, SETTINGS.tenantId);
      assert.equal(sent.email, SETTINGS.email);
      assert.equal(sent.password, PASSWORD);
      validToken = `session-token-${++tokenSeq}`;
      return json(201, { success: true, message: "Successfully signed-in tenant user.", data: { sessionToken: validToken } });
    }
    const auth = (init.headers || {}).Authorization;
    if (opts.expireFirst && !expiredOnce && auth === `Bearer ${validToken}`) { expiredOnce = true; validToken = "dead"; }
    if (auth !== `Bearer ${validToken}`) return json(401, { success: false, message: "Unauthorized access.", errorCode: "UNAUTHORIZED_ACCESS", data: {} });
    if (opts.policy428) return json(428, { success: false, message: "Acceptance of the current Terms and Privacy Policy is required.", errorCode: "POLICY_ACCEPTANCE_REQUIRED", data: {} });
    if (u === `${BASE}/proxy/orthanc/dicom-web/studies?limit=1`) return json(200, []);
    if (u === `${BASE}/proxy/orthanc/dicom-web/studies/${STUDY_UID}/series`) {
      return json(200, [{ "0020000E": { vr: "UI", Value: ["1.2.3.4"] }, "00200011": { vr: "IS", Value: [1] }, "00080060": { vr: "CS", Value: ["XA"] } }]);
    }
    if (u === `${BASE}/proxy/orthanc/dicom-web/studies/${STUDY_UID}/series/1.2.3.4/instances`) {
      return json(200, [{ "00080018": { vr: "UI", Value: ["1.2.3.4.5"] }, "00200013": { vr: "IS", Value: [1] }, "00280008": { vr: "IS", Value: [30] } }]);
    }
    if (u.startsWith(`${BASE}/proxy/orthanc/dicom-web/studies?StudyInstanceUID=`)) return json(200, []);
    if (u === `${BASE}/v1/inference/worklist/studies/${STUDY_UID}/latest-results`) {
      return json(200, { success: true, data: { studyInstanceUID: opts.wrongStudy ? "9.9.9" : STUDY_UID, results: opts.noResults ? [] : [
        { modelName: "CathEF-CLIP", modelVersion: "1.2.0", modality: "angiogram", studyServiceJobId: "job-1", completedAt: "2026-12-22T10:00:00Z", reportAvailable: true },
      ] } });
    }
    if (u === `${BASE}/v1/inference/worklist/studies/${STUDY_UID}/jobs/job-1/result`) {
      return json(200, { success: true, data: { studyServiceJobId: "job-1", studyInstanceUID: STUDY_UID, modelName: "CathEF-CLIP", status: "completed",
        result: { diagnosis: "Reduced ejection fraction pattern.", predictions: { LVEF: { value: 42.0, unit: "%" }, reducedEF: { probability: 0.812, threshold: 0.5, diagnosis: "reduced" } },
          modelRecommendations: { en: "Consider cardiology review.", presentable: true },
          studyInstanceUID: STUDY_UID } } });
    }
    return json(404, { success: false, message: "not found", data: {} });
  };
  return { calls, fetchImpl, logins: () => logins };
}

async function seedHospital() {
  seed();
  const sanitize = (x) => String(x).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 80);
  const idFor = (email) => "cfa:" + createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 24);
  docs.set(`q_members/${sanitize(ORG_ID)}__${sanitize(idFor(RADIOLOGIST))}`,
    { fields: { orgId: ORG_ID, identity: idFor(RADIOLOGIST), role: "radiologist", active: true }, updateTime: "t1" });
  P.resetPacsAiSessions();
  const saved = await as(ADMIN, "/ward/connector-save", "POST", { orgId: ORG_ID, kind: "dicom", provider: "pacsai", settings: SETTINGS, secrets: { password: PASSWORD } });
  assert.equal(saved.__status, 200, saved.__text);
  assert.ok(!saved.__text.includes(PASSWORD), "the save answer never echoes the password");
  const reg = await as(DOCTOR, "/patient/register", "POST", { orgId: ORG_ID, name: "Pacs Ai Person", mobile: "9876500022", gender: "male", ageYears: 61 });
  assert.equal(reg.__status, 200, reg.__text);
  const adm = await as(DOCTOR, "/ward/admit", "POST", { orgId: ORG_ID, mrn: reg.mrn, ward: "Cardiology", bed: "4" });
  const order = await as(DOCTOR, "/ward/investigation", "POST", { orgId: ORG_ID, encounterId: adm.encounterId, code: "Coronary angiogram", category: "imaging" });
  assert.equal(order.__status, 200, order.__text);
  await H.RECORD.append(T, [{ resourceType: "ImagingStudy", id: "study-pacsai-1", version: 1, patientId: adm.patientId,
    studyUid: STUDY_UID, accessionNumber: order.orderId, modality: "XA",
    meta: { source: { system: "pacs-ai", sourceId: STUDY_UID } } }]);
  return { patientId: adm.patientId, orderId: order.orderId };
}

test("pure: base normalisation, validation in words, result lines drop identifiers", () => {
  assert.equal(P.baseOf({ pacsAiUrl: "https://pacs.example" }), "https://pacs.example/api");
  assert.equal(P.baseOf({ pacsAiUrl: "https://pacs.example/api/" }), "https://pacs.example/api");
  assert.equal(P.dicomwebBaseOf({ pacsAiUrl: "https://pacs.example" }), "https://pacs.example/api/proxy/orthanc/dicom-web");
  assert.match(P.validatePacsAi({ tenantId: "", email: "a@b.co" }, { password: true }), /tenant ID/);
  assert.match(P.validatePacsAi({ tenantId: "t", email: "nope" }, { password: true }), /email/);
  assert.match(P.validatePacsAi({ tenantId: "t", email: "a@b.co" }, {}), /password/);
  assert.equal(P.validatePacsAi({ tenantId: "t", email: "a@b.co" }, { password: true }), null);
  const lines = P.resultLines({ diagnosis: "Reduced.", predictions: { LVEF: { value: 42, unit: "%" } }, studyInstanceUID: STUDY_UID, seriesUid: "1.2.3" });
  assert.ok(lines.some((l) => l.label === "predictions.LVEF.value" && l.value === "42"));
  assert.ok(!JSON.stringify(lines).includes(STUDY_UID), "no UID in the lines a doctor reads");
});

test("connector: saved sealed, catalogue offers PACS-AI, test signs in and searches", async () => {
  await seedHospital();
  const rec = await H.RECORD.latest(T, CONNECTOR_TYPE, "dicom");
  assert.equal(rec.provider, "pacsai");
  assert.ok(rec.secretsEnc.password && !rec.secretsEnc.password.includes(PASSWORD), "password stored sealed");
  const list = await as(ADMIN, `/ward/connectors?orgId=${ORG_ID}`);
  const dicom = list.catalogue.find((k) => k.kind === "dicom");
  assert.ok(dicom.providers.some((p) => p.id === "pacsai" && p.testable), "PACS-AI is a testable imaging provider");
  assert.ok(!list.__text.includes(PASSWORD));
  const fake = fakePacsAi();
  const tested = await withFetch(fake.fetchImpl, () => as(ADMIN, "/ward/connector-test", "POST", { orgId: ORG_ID, id: "dicom" }));
  assert.equal(tested.__status, 200, tested.__text);
  assert.equal(tested.test.passed, true, tested.__text);
  assert.match(tested.test.detail, /Signed in to PACS-AI/);
  assert.match(tested.test.detail, /AI results route answered too/);
  assert.equal(fake.logins(), 1);
});

test("test connection says the policy sentence when PACS-AI answers 428", async () => {
  await seedHospital();
  const fake = fakePacsAi({ policy428: true });
  const tested = await withFetch(fake.fetchImpl, () => as(ADMIN, "/ward/connector-test", "POST", { orgId: ORG_ID, id: "dicom" }));
  assert.equal(tested.test.passed, false);
  assert.match(tested.test.detail, /policies have not been accepted/);
  assert.match(tested.test.detail, /never accepts a policy/);
});

test("scans open through the proxy, and a dead session signs in again once", async () => {
  await seedHospital();
  const fake = fakePacsAi({ expireFirst: true });
  const r = await withFetch(fake.fetchImpl, () => as(DOCTOR, `/ward/imaging-series?orgId=${ORG_ID}&studyId=study-pacsai-1`));
  assert.equal(r.__status, 200, r.__text);
  assert.equal(r.series.length, 1);
  assert.equal(r.series[0].instances.length, 1);
  assert.ok(fake.logins() >= 2, "the 401 caused exactly a fresh sign-in");
  assert.ok(fake.calls.every((c) => !c.url.includes(PASSWORD)), "the password never rides a URL");
});

test("AI results read live as a labelled draft, audited, with the model's own numbers", async () => {
  await seedHospital();
  const fake = fakePacsAi();
  const r = await withFetch(fake.fetchImpl, () => as(DOCTOR, `/ward/imaging-ai-results?orgId=${ORG_ID}&studyId=study-pacsai-1`));
  assert.equal(r.__status, 200, r.__text);
  assert.match(r.disclaimer, /AI draft/);
  assert.equal(r.results[0].modelName, "CathEF-CLIP");
  assert.ok(r.results[0].lines.some((l) => l.label === "predictions.LVEF.value" && l.value === "42"));
  assert.ok(r.results[0].lines.some((l) => l.label === "model recommendation"));
  assert.ok(!r.__text.includes(PASSWORD) && !r.__text.includes("session-token"), "no credential or session in the answer");
  assert.equal(H.RECORD.audit.filter((a) => a.action === "imaging.ai.open").length, 1);
  const anon = await as(null, `/ward/imaging-ai-results?orgId=${ORG_ID}&studyId=study-pacsai-1`);
  assert.ok([401, 403].includes(anon.__status), `anon: ${anon.__status}`);
  for (const who of [HR, OTHER_ADMIN]) {
    const denied = await as(who, `/ward/imaging-ai-results?orgId=${ORG_ID}&studyId=study-pacsai-1`);
    assert.equal(denied.__status, 403, `${who}: ${denied.__text}`);
  }
});

test("filing writes a preliminary AI draft with no impression, once; a human report is never overwritten", async () => {
  const { orderId } = await seedHospital();
  const fake = fakePacsAi();
  const filed = await withFetch(fake.fetchImpl, () => as(RADIOLOGIST, "/ward/imaging-ai-report", "POST", { orgId: ORG_ID, studyId: "study-pacsai-1", serviceRequestId: orderId }));
  assert.equal(filed.__status, 200, filed.__text);
  assert.equal(filed.status, "preliminary");
  assert.equal(filed.aiDraft, true);
  assert.equal(filed.impression, null, "the impression is never composed");
  assert.match(filed.findings, /AI DRAFT from PACS-AI/);
  assert.match(filed.findings, /CathEF-CLIP/);
  const report = await H.RECORD.latest(T, "DiagnosticReport", filed.reportId);
  assert.equal(report.aiSource.provider, "pacs-ai");
  assert.deepEqual(report.aiSource.jobIds, ["job-1"]);

  const again = await withFetch(fake.fetchImpl, () => as(RADIOLOGIST, "/ward/imaging-ai-report", "POST", { orgId: ORG_ID, studyId: "study-pacsai-1", serviceRequestId: orderId }));
  assert.equal(again.unchanged, true, "the same model runs filed twice change nothing");

  const nurse = await as(NURSE, "/ward/imaging-ai-report", "POST", { orgId: ORG_ID, studyId: "study-pacsai-1", serviceRequestId: orderId });
  assert.equal(nurse.__status, 403, "filing is the reporter's act");
});

test("refusals: wrong order, no completed result, and PACS-AI answering for another study", async () => {
  const { orderId } = await seedHospital();
  const fake = fakePacsAi();
  const wrongOrder = await withFetch(fake.fetchImpl, () => as(RADIOLOGIST, "/ward/imaging-ai-report", "POST", { orgId: ORG_ID, studyId: "study-pacsai-1", serviceRequestId: "wsq-sr-other" }));
  assert.ok([404, 422].includes(wrongOrder.__status), wrongOrder.__text);

  const none = fakePacsAi({ noResults: true });
  const noResults = await withFetch(none.fetchImpl, () => as(RADIOLOGIST, "/ward/imaging-ai-report", "POST", { orgId: ORG_ID, studyId: "study-pacsai-1", serviceRequestId: orderId }));
  assert.equal(noResults.__status, 409);
  assert.equal(noResults.error, "no_ai_results");

  P.resetPacsAiSessions();
  const wrong = fakePacsAi({ wrongStudy: true });
  const wrongStudy = await withFetch(wrong.fetchImpl, () => as(DOCTOR, `/ward/imaging-ai-results?orgId=${ORG_ID}&studyId=study-pacsai-1`));
  assert.equal(wrongStudy.__status, 502);
  assert.match(wrongStudy.detail, /different study/);
});

test("a human preliminary report standing on the order blocks the AI filing", async () => {
  const { orderId } = await seedHospital();
  const human = await as(RADIOLOGIST, "/ward/report-imaging", "POST", { orgId: ORG_ID, serviceRequestId: orderId, modality: "XA", status: "preliminary", findings: "Left main patent on first look." });
  assert.equal(human.__status, 200, human.__text);
  const fake = fakePacsAi();
  const filed = await withFetch(fake.fetchImpl, () => as(RADIOLOGIST, "/ward/imaging-ai-report", "POST", { orgId: ORG_ID, studyId: "study-pacsai-1", serviceRequestId: orderId }));
  assert.equal(filed.__status, 409);
  assert.equal(filed.error, "report_exists");
  const report = await H.RECORD.latest(T, "DiagnosticReport", human.reportId);
  assert.match(report.findings, /Left main patent/, "the human reading stands untouched");
});
