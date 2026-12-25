/* functions/_wardsynq/pacs-ai.js - the PACS-AI bridge: one hospital's on-premise imaging-AI
 * platform (HeartWise-AI/pacs-ai-backend) plugged into WardSynQ as a provider of the dicom
 * connector kind (dicomweb.js declares it; connectors.js seals its password).
 *
 * WHY THIS FILE EXISTS. PACS-AI is not a plain DICOMweb archive. Its DICOMweb proxy
 * (/api/proxy/orthanc/dicom-web, tenant-scoped QIDO-RS/WADO-RS over Orthanc) and its AI
 * results API both sit behind a LOGIN SESSION: POST /v1/iam/login {tenantId, email, password}
 * answers {data:{sessionToken}}, and the session dies after about 15 idle minutes. WardSynQ's
 * generic DICOMweb connector holds one static bearer/basic credential, which would stop
 * working the first quiet quarter hour. So this adapter holds the service user's password
 * sealed (connectors.js), logs in itself, caches the session in memory only, and logs in
 * again when PACS-AI says 401. The password and the session token are never returned, logged
 * or written to the record.
 *
 * POLICY ACCEPTANCE IS A HUMAN ACT. PACS-AI blocks a user who has not accepted its current
 * policies. This bridge never accepts a policy on anybody's behalf: the hospital signs the
 * service user in once in PACS-AI, accepts, and the bridge then works. A 403 says so.
 * The same for an interactive login challenge (Turnstile): a service account that needs one
 * cannot be driven by a server, and the test connection says that in words.
 *
 * NETWORK. WardSynQ only calls public https addresses (webhooks.js checkDestination, before
 * every call, redirects never followed). PACS-AI's Orthanc is loopback-only with its own auth
 * off and must stay that way; the hospital exposes PACS-AI's nginx https boundary (the /api
 * base) and WardSynQ talks to that, never to Orthanc directly.
 *
 * AI OUTPUT IS A DRAFT. Results are read live and shown labelled as AI output for a doctor to
 * confirm (imaging-ai.js). Nothing here composes an impression, and the pseudonymised research
 * export is deliberately not used: it cannot be linked back to a patient, by design.
 *
 * NOT verified against a live PACS-AI; tested against a mocked transport that follows the
 * published routes and shapes of pacs-ai-backend v1.1.0.
 */

import { checkDestination } from "./webhooks.js";
import { viewerLaunch } from "./imaging-viewer.js";

const str = (v) => (v == null ? "" : String(v).trim());
const LOGIN_TIMEOUT_MS = 8000;
const CALL_TIMEOUT_MS = 15000;
/* PACS-AI sessions slide with activity and die after roughly 15 idle minutes. Cache for 10 so
 * a quiet ward never presents a token PACS-AI is about to refuse; a 401 still re-logins once. */
const SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_MODELS = 12;
const MAX_LINES = 80;

/** PURE. The API base: https://pacs.hospital.example/api (a bare host gets /api added). */
function baseOf(settings) {
  const raw = str(settings && settings.pacsAiUrl).replace(/\/+$/, "");
  if (!raw) return "";
  try {
    const u = new URL(raw);
    if (u.pathname === "" || u.pathname === "/") return raw + "/api";
  } catch { /* checkDestination refuses it later, in words */ }
  return raw;
}

/** PURE. Where the tenant-scoped DICOMweb proxy lives under the API base. */
function dicomwebBaseOf(settings) {
  const base = baseOf(settings);
  return base ? base + "/proxy/orthanc/dicom-web" : "";
}

/** PURE. A connector that could not work is refused at save, in words. present: { password?: true } */
function validatePacsAi(settings, present) {
  const s = settings || {};
  if (!str(s.tenantId)) return "PACS-AI needs the tenant ID of this hospital in PACS-AI.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(s.email))) return "PACS-AI needs the service user's email address.";
  if (!(present && present.password)) return "PACS-AI needs the service user's password. It is stored encrypted and used only to sign in.";
  if (str(s.viewerUrlTemplate)) {
    const probe = viewerLaunch({ urlTemplate: str(s.viewerUrlTemplate) }, { studyInstanceUid: "1.2.3", accessionNumber: "A1" });
    if (!probe.available) return `Viewer: ${probe.detail}`;
  }
  return null;
}

/* ---- the session ------------------------------------------------------------------------------- */

const sessions = new Map(); // base|tenant|email -> { token, expiresAt } | { promise }

/** Test seam: forget cached sessions (a test that changes the fake upstream must not reuse one). */
function resetPacsAiSessions() { sessions.clear(); }

async function timedFetch(deps, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await (deps.fetchImpl || fetch)(url, { ...init, redirect: "manual", signal: controller.signal });
    return { res };
  } catch {
    return { error: { ok: false, reason: controller.signal.aborted ? "timeout" : "unreachable",
      detail: controller.signal.aborted ? "PACS-AI did not answer in time." : "PACS-AI could not be reached." } };
  } finally { clearTimeout(timer); }
}

/**
 * Sign the service user in. deps: { settings, secrets, fetchImpl?, resolveHost? }
 * -> { ok:true, token } | { ok:false, reason, httpStatus?, detail }  The token never leaves the server.
 */
async function login(deps) {
  const base = baseOf(deps.settings);
  const dest = await checkDestination(`${base}/v1/iam/login`, deps);
  if (!dest.ok) return { ok: false, reason: dest.reason, detail: `Not contacted: ${dest.detail}.` };
  const r = await timedFetch(deps, dest.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "WardSynQ-PACS-AI/1" },
    body: JSON.stringify({ tenantId: str(deps.settings.tenantId), email: str(deps.settings.email), password: str(deps.secrets && deps.secrets.password) }),
  }, LOGIN_TIMEOUT_MS);
  if (r.error) return r.error;
  const code = Number(r.res.status) || 0;
  if (code >= 300 && code < 400) return { ok: false, reason: "redirect-not-followed", httpStatus: code, detail: `PACS-AI answered the sign-in with a redirect (${code}), which is not followed. Use the address it redirects to.` };
  let body = null;
  try { body = await r.res.json(); } catch { /* said below */ }
  const token = body && body.data && str(body.data.sessionToken);
  if (code >= 200 && code < 300 && body && body.success === true && token) return { ok: true, token };
  if (body && body.data && body.data.challengeRequired) {
    return { ok: false, reason: "login-challenge", httpStatus: code,
      detail: "PACS-AI wants an interactive sign-in challenge for this user, which a server cannot answer. Use a dedicated service user without a challenge, or sign it in once in PACS-AI and check its login settings." };
  }
  if (code === 429) return { ok: false, reason: "login-rate-limited", httpStatus: code, detail: "PACS-AI is rate-limiting sign-ins for this user (429). Wait a few minutes and test again; check nobody else is signing in as the service user in a loop." };
  if (code === 401 || code === 403) {
    return { ok: false, reason: "login-refused", httpStatus: code,
      detail: `PACS-AI refused the service user's sign-in (${code}). Check the tenant ID, email and password, and that the user is active in that tenant.` };
  }
  return { ok: false, reason: "login-failed", httpStatus: code || null,
    detail: `PACS-AI did not sign the service user in${code ? ` (${code})` : ""}. Check the API base URL: it ends in /api.` };
}

/** The cached session, signing in when there is none. Concurrent callers share one sign-in. */
async function sessionToken(deps, force) {
  const key = `${baseOf(deps.settings)}|${str(deps.settings.tenantId)}|${str(deps.settings.email).toLowerCase()}`;
  const hit = sessions.get(key);
  if (!force && hit && hit.token && hit.expiresAt > Date.now()) return { ok: true, token: hit.token };
  if (!force && hit && hit.promise) return hit.promise;
  const promise = login(deps).then((r) => {
    if (r.ok) sessions.set(key, { token: r.token, expiresAt: Date.now() + SESSION_TTL_MS });
    else if (sessions.get(key) && sessions.get(key).promise === promise) sessions.delete(key);
    return r;
  });
  sessions.set(key, { promise });
  return promise;
}

/**
 * One authenticated PACS-AI call, signing in again once if the session has died.
 * deps: { settings, secrets, fetchImpl?, resolveHost? }  init: { method?, headers?, body? }
 * -> { ok:true, res } | { ok:false, reason, httpStatus?, detail }
 */
async function pacsAiFetch(deps, url, init) {
  const timeoutMs = (init && init.timeoutMs) || CALL_TIMEOUT_MS;
  const dest = await checkDestination(url, deps);
  if (!dest.ok) return { ok: false, reason: dest.reason, detail: `Not contacted: ${dest.detail}.` };
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await sessionToken(deps, attempt > 0);
    if (!s.ok) return s;
    const r = await timedFetch(deps, dest.url, {
      method: (init && init.method) || "GET",
      headers: { Accept: "application/json", "User-Agent": "WardSynQ-PACS-AI/1", Authorization: `Bearer ${s.token}`, ...((init && init.headers) || {}) },
      ...(init && init.body != null ? { body: init.body } : {}),
    }, timeoutMs);
    if (r.error) return r.error;
    const code = Number(r.res.status) || 0;
    if (code === 401 && attempt === 0) continue; // the session died quietly: sign in again, once
    if (code === 401) return { ok: false, reason: "auth-refused", httpStatus: code, detail: "PACS-AI refused the service user's session even after signing in again. Check the user is active and allowed to use the models." };
    if (code === 428) return { ok: false, reason: "policy-not-accepted", httpStatus: code, detail: "PACS-AI's current policies have not been accepted for the service user. Sign that user in once in PACS-AI, accept the Terms and Privacy Policy, and this bridge will work. WardSynQ never accepts a policy on anybody's behalf." };
    if (code === 403) return { ok: false, reason: "forbidden", httpStatus: code, detail: "PACS-AI refused this user (403). Check the user is active in that tenant and allowed to use the models." };
    if (code >= 300 && code < 400) return { ok: false, reason: "redirect-not-followed", httpStatus: code, detail: `PACS-AI answered with a redirect (${code}), which is not followed.` };
    return { ok: true, res: r.res };
  }
  return { ok: false, reason: "auth-refused", detail: "PACS-AI refused the service user's session." };
}

/** Test connection: sign in, then one QIDO-RS study search through the DICOMweb proxy. Body never returned. */
async function pacsAiTest(deps) {
  const s = await sessionToken(deps, true);
  if (!s.ok) return { ok: false, reason: s.reason, httpStatus: s.httpStatus || null, detail: s.detail };
  const r = await pacsAiFetch(deps, `${dicomwebBaseOf(deps.settings)}/studies?limit=1`, { headers: { Accept: "application/dicom+json" } });
  if (!r.ok) return { ok: false, reason: r.reason, httpStatus: r.httpStatus || null, detail: `Signed in, but the imaging search failed. ${r.detail}` };
  const code = Number(r.res.status) || 0;
  if (code === 204) return { ok: true, reason: null, httpStatus: code, count: 0, detail: "Signed in to PACS-AI and the imaging search answered with no content (204)." };
  if (code < 200 || code >= 300) return { ok: false, reason: "http-error", httpStatus: code, detail: `Signed in, but the imaging search answered ${code}.` };
  let body;
  try { body = await r.res.json(); } catch { body = undefined; }
  if (!Array.isArray(body)) return { ok: false, reason: "not-dicom-json", httpStatus: code, detail: "Signed in, but the imaging search did not answer with a DICOM JSON array. Check the API base URL ends in /api." };
  /* Also prove the AI results route answers this user: a study that does not exist should
   * answer an empty list or 404, never a refusal. A refusal here means scans would open
   * but AI results would not, which is exactly what a test connection exists to catch. */
  const ai = await pacsAiFetch(deps, `${baseOf(deps.settings)}/v1/inference/worklist/studies/1.2.3.4.5.6.7.8.9/latest-results`);
  const aiCode = ai.ok ? Number(ai.res.status) || 0 : 0;
  const aiNote = ai.ok && (aiCode === 200 || aiCode === 404)
    ? " AI results route answered too."
    : ` But the AI results route did not answer cleanly${aiCode ? ` (${aiCode})` : ""}: ${ai.ok ? "check this user may read model results." : ai.detail}`;
  return { ok: ai.ok && (aiCode === 200 || aiCode === 404), reason: ai.ok && (aiCode === 200 || aiCode === 404) ? null : "ai-route-refused",
    httpStatus: code, count: body.length,
    detail: `Signed in to PACS-AI and the imaging search answered (${code}) with ${body.length} ${body.length === 1 ? "study" : "studies"}.${aiNote}` };
}

/* ---- AI results -------------------------------------------------------------------------------- */

/** PURE. Unwrap PACS-AI's { success, data } envelope; a bare object passes through. */
function unwrap(body) {
  if (body && typeof body === "object" && "data" in body && ("success" in body || "message" in body)) return body.data;
  return body;
}

const UID_LIKE = /^[0-9]+(\.[0-9]+){2,}$/;

/**
 * PURE. One model's stored result as plain lines a doctor can read. Only the predictions and
 * diagnosis PACS-AI itself keeps; identifiers (UID-shaped strings, keys ending in uid) are
 * dropped, nesting is flattened with its path, and the list is capped. Numbers are shown as
 * the model wrote them: nothing here rounds a probability into a verdict.
 */
function resultLines(result) {
  const root = result && typeof result === "object" ? result : {};
  const lines = [];
  const walk = (value, path, depth) => {
    if (lines.length >= MAX_LINES || depth > 4) return;
    if (value == null) return;
    if (typeof value === "number" || typeof value === "boolean") { lines.push({ label: path, value: String(value) }); return; }
    if (typeof value === "string") {
      const v = value.trim();
      if (!v || UID_LIKE.test(v)) return;
      lines.push({ label: path, value: v.slice(0, 500) });
      return;
    }
    if (Array.isArray(value)) {
      value.slice(0, 24).forEach((v, i) => walk(v, `${path}[${i + 1}]`, depth + 1));
      return;
    }
    if (typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        if (/uid$/i.test(k) || k === "studyInstanceUID") continue;
        walk(v, path ? `${path}.${k}` : k, depth + 1);
        if (lines.length >= MAX_LINES) return;
      }
    }
  };
  if (root.predictions != null) walk(root.predictions, "predictions", 0);
  if (root.diagnosis != null) walk(root.diagnosis, "diagnosis", 0);
  const rec = root.modelRecommendations;
  if (rec && typeof rec === "object" && rec.presentable !== false && str(rec.en)) {
    lines.push({ label: "model recommendation", value: str(rec.en).slice(0, 500) });
  }
  if (!lines.length && root.predictions == null && root.diagnosis == null) walk(root, "", 0);
  return lines;
}

/**
 * The latest completed AI results for one study, with each model's stored result read.
 * deps: { settings, secrets, fetchImpl?, resolveHost? }
 * -> { ok:true, results: [{ jobId, modelName, modelVersion, modality, status, completedAt, lines }] }
 *  | { ok:false, reason, httpStatus?, detail }
 * A model whose result cannot be read is listed with resultError, never silently dropped:
 * "no AI result" and "an AI result we could not read" are different sentences.
 */
async function latestAiResults(deps, studyUid) {
  const base = baseOf(deps.settings);
  const uid = encodeURIComponent(str(studyUid));
  const r = await pacsAiFetch(deps, `${base}/v1/inference/worklist/studies/${uid}/latest-results`);
  if (!r.ok) return r;
  const code = Number(r.res.status) || 0;
  if (code === 404) return { ok: true, results: [] };
  if (code < 200 || code >= 300) return { ok: false, reason: "http-error", httpStatus: code, detail: `PACS-AI answered the AI results request with ${code}.` };
  let body = null;
  try { body = await r.res.json(); } catch { /* said below */ }
  const data = unwrap(body);
  const rows = data && Array.isArray(data.results) ? data.results : null;
  if (!rows) return { ok: false, reason: "not-results-json", httpStatus: code, detail: "PACS-AI did not answer with its AI results shape." };
  if (str(data.studyInstanceUID) && str(data.studyInstanceUID) !== str(studyUid)) {
    return { ok: false, reason: "wrong-study", detail: "PACS-AI answered for a different study, so nothing was shown." };
  }
  const results = await Promise.all(rows.slice(0, MAX_MODELS).map(async (row) => {
    const item = {
      jobId: str(row.studyServiceJobId) || str(row.jobId) || null, modelName: str(row.modelName) || "AI model",
      modelVersion: str(row.modelVersion) || null, modality: str(row.modality) || null,
      /* latest-results lists the latest COMPLETED result per model; older shapes carried a status. */
      status: str(row.status) || (row.completedAt ? "completed" : null), completedAt: str(row.completedAt) || null, lines: [],
    };
    if (item.status === "completed" && item.jobId) {
      const jr = await pacsAiFetch(deps, `${base}/v1/inference/worklist/studies/${uid}/jobs/${encodeURIComponent(item.jobId)}/result`);
      const jcode = jr.ok ? Number(jr.res.status) || 0 : 0;
      if (jr.ok && jcode >= 200 && jcode < 300) {
        let jbody = null;
        try { jbody = await jr.res.json(); } catch { /* resultError below */ }
        const data = unwrap(jbody);
        const result = data && typeof data === "object" && data.result && typeof data.result === "object" ? data.result : data;
        if (result && typeof result === "object") item.lines = resultLines(result);
        else item.resultError = "The stored AI result could not be read.";
      } else {
        item.resultError = jr.ok ? `PACS-AI answered ${jcode} for this model's result.` : jr.detail;
      }
    }
    return item;
  }));
  return { ok: true, results };
}

/** PURE. The findings text an AI draft is filed under. The impression is never part of it. */
function aiFindingsText(results) {
  const done = (results || []).filter((r) => r.status === "completed");
  const out = ["AI DRAFT from PACS-AI. Not a radiologist's report. A doctor must confirm every line before acting on it."];
  for (const r of done) {
    out.push("");
    out.push(`Model: ${r.modelName}${r.modelVersion ? ` ${r.modelVersion}` : ""}${r.modality ? ` (${r.modality})` : ""}${r.completedAt ? `, completed ${r.completedAt}` : ""}.`);
    if (r.resultError) out.push(`Result could not be read: ${r.resultError}`);
    else if (!r.lines.length) out.push("The model stored no readable predictions for this study.");
    else for (const l of r.lines) out.push(`${l.label}: ${l.value}`);
  }
  return out.join("\n").slice(0, 12000);
}

export { baseOf, dicomwebBaseOf, validatePacsAi, pacsAiTest, pacsAiFetch, latestAiResults, resultLines, aiFindingsText, unwrap, resetPacsAiSessions };
