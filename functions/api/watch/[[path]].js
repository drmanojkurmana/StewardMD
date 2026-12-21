/* StewardMD — Watch-Lab API (A2, consent-gated background lab alerts).
 *
 *   GET  /api/watch/status   (Bearer Firebase idToken) -> { consented, watching:[...] }
 *   POST /api/watch/enable   (Bearer) body={ ghisUserId, ghisPassword, patient, consent:true }
 *   POST /api/watch/add      (Bearer) body={ patient }         (must already be consented)
 *   POST /api/watch/remove   (Bearer) body={ patientId }
 *   POST /api/watch/forget   (Bearer)                          (delete creds + all watches)
 *   POST /api/watch/run      (X-Admin-Token; cron only)        -> polls GHIS, pushes new labs
 *
 * Per-user endpoints require a VERIFIED Firebase ID token — the owning account is derived
 * from it, never from the client — so a doctor can only touch their own watch state and can
 * only ever receive their own patients' alerts.
 */
import { identify } from "../../_fbauth.js";
import { ownerOK } from "../../_adminauth.js";
import { requirePro, needsProBody } from "../../_entitlement.js";
import {
  watchConfigured, saveCred, getCred, getList, addWatch, removeWatch, forget,
  getSeen, setSeen, listWatchUids,
} from "../../_watch.js";
import { sendNativeToAll } from "../../_nativepush.js";
import { watchSetTaskStatus, watchAppendTimeline, watchPostInstruction } from "../../_icuwrite.js";
import { notifyNewInstruction } from "../../_taskpush.js";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const ACK_TTL_S = 90 * 24 * 3600;
async function sha256Hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
function bodyStr(v) {
  return (typeof v === "string" || typeof v === "number") ? String(v) : "";
}
function writeStatus(r) {
  if (r && r.ok) return 200;
  if (!r) return 502;
  if (r.error === "forbidden") return 403;
  if (r.error === "not-found") return 404;
  if (r.error === "operation-conflict") return 409;
  if (r.error === "write-failed") return 502;
  return 400;
}
function adminOK(request, env) {
  const want = env.UPDATES_ADMIN_TOKEN || ""; if (!want) return null;
  const got = request.headers.get("X-Admin-Token") || "";
  if (got.length !== want.length) return false;
  let d = 0; for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return d === 0;
}

// Poll GHIS for one doctor's watched patients and push on any new/changed lab.
async function runForUid(env, origin, uid) {
  const list = await getList(env, uid);
  if (!list.length) return { pushed: 0 };
  const cred = await getCred(env, uid);
  if (!cred) return { pushed: 0, noCred: true };

  // Mint a fresh GHIS session from the stored creds (the session token is NEVER stored).
  let token = null;
  try {
    const lr = await fetch(origin + "/api/ghis/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: cred.userId, password: cred.password }),
    });
    const lj = await lr.json().catch(() => ({}));
    token = lj && lj.token;
  } catch (e) { /* login failed (network / bad creds) — skip this cycle */ }
  if (!token) return { pushed: 0, loginFailed: true };

  let pushed = 0, delivered = 0, tokenTotal = 0;
  const ORD_RID = (o) => String((o && (o.renderId || o.orderId)) || "");

  // Fetch the doctor's IP worklist ONCE this cycle → map patientId → bed/ward. Bed + ward are
  // LOCATION (reassigned constantly), not a direct patient identifier, so — unlike the name — they
  // are safe to show on the lock screen and are what the clinician actually needs to act.
  const locMap = {};
  try {
    const pr = await fetch(origin + "/api/ghis/patients", { headers: { "Authorization": "Bearer " + token } });
    if (pr.ok) {
      const pj = await pr.json().catch(() => (null));
      const rows = Array.isArray(pj) ? pj : ((pj && pj.patients) || []);
      for (const w of rows) {
        const wid = String((w && w.patientId) || "");
        if (wid) locMap[wid] = { bed: String((w && w.bedName) || "").trim().slice(0, 24), ward: String((w && w.deptDescription) || "").trim().slice(0, 40) };
      }
    }
  } catch (e) { /* worklist unavailable → push without bed/ward */ }
  // Does this order have RESULT VALUES yet? GHIS shows "No values recorded" for an order that has
  // only been PLACED / is processing — the value lives in the per-order DETAIL, not the order list.
  // So we alert on actual results, never on a freshly-ordered (empty) test. (This is what the client
  // does too: it fetches lab-detail and shows "No values recorded" when tests[] is empty.)
  async function orderHasValues(o) {
    try {
      const dr = await fetch(origin + "/api/ghis/lab-detail?renderId=" + encodeURIComponent(o.renderId || "") + "&episodeId=" + encodeURIComponent(o.episodeId || ""),
        { headers: { "Authorization": "Bearer " + token } });
      if (!dr.ok) return false;
      const dj = await dr.json().catch(() => ({}));
      return ((dj && dj.tests) || []).some((t) => t && String(t.result == null ? "" : t.result).trim() !== "");
    } catch (e) { return false; }
  }
  const CAP = 20;   // max detail fetches per patient per cycle — bounds the one-time baseline cost
  for (const p of list) {
    try {
      const r = await fetch(origin + "/api/ghis/lab?patientId=" + encodeURIComponent(p.patientId),
        { headers: { "Authorization": "Bearer " + token } });
      if (!r.ok) continue;
      const j = await r.json().catch(() => ({}));
      const orders = (j && j.orders) || [];
      // `valued` = the set of order ids ALREADY counted as reported (have values). Persisted as JSON.
      // First sight (or a legacy string signature) → baseline: classify silently, never alert.
      let baseline = false, valued;
      try { const s = await getSeen(env, uid, p.patientId); const pj = s ? JSON.parse(s) : null; if (pj && pj.v === 2 && Array.isArray(pj.valued)) valued = new Set(pj.valued); } catch (e) {}
      if (!valued) { baseline = true; valued = new Set(); }
      // Only orders NOT already known-reported need a value check (steady state = just the new/pending ones).
      const pend = orders.filter((o) => ORD_RID(o) && !valued.has(ORD_RID(o)));
      let newly = 0; const newNames = [];
      for (let i = 0; i < pend.length; i++) {
        if (i >= CAP) { valued.add(ORD_RID(pend[i])); continue; }        // beyond cap → mark handled (no alert); rare
        if (await orderHasValues(pend[i])) {
          valued.add(ORD_RID(pend[i]));
          if (!baseline) {
            newly++;
            const nm = String((pend[i] && pend[i].serviceName) || "").trim().slice(0, 48);   // report/test name (NOT the result value)
            if (nm && newNames.indexOf(nm) === -1) newNames.push(nm);
          }
        }
        // no values yet → leave UNvalued so a later cycle alerts once results are actually reported
      }
      await setSeen(env, uid, p.patientId, JSON.stringify({ v: 2, valued: Array.from(valued).slice(-500) }));
      if (!baseline && newly > 0) {
        // Only fires when a watched order actually GAINED values — not on a freshly-placed order.
        // Show bed + ward + which report is ready — location + test name only, NEVER the patient
        // name/MRN or any result value (those transit APNs/FCM relays + the lock screen).
        //
        // The deep link must not carry the real patientId either, for the same reason: it also
        // transits those relays. It carries p.ref instead — a random per-patient token, meaningless
        // outside an authenticated GET /api/watch/status for this uid. The client resolves
        // ref -> patientId itself after the doctor is signed in (ghis-ward.js, native-push.js).
        // setList() guarantees every entry has a ref, so this never falls back to the raw id.
        const loc = locMap[String(p.patientId)] || {};
        const locLabel = [loc.bed ? ("Bed " + loc.bed) : "", loc.ward || ""].filter(Boolean).join(" · ");
        const reports = newNames.slice(0, 3).join(", ") + (newNames.length > 3 ? (" +" + (newNames.length - 3) + " more") : "");
        const title = (locLabel ? ("New lab · " + locLabel) : "StewardMD · new lab result").slice(0, 90);
        const body = ((reports || "A new lab report") + " available — open StewardMD to review.").slice(0, 160);
        const linkParam = p.ref ? ("?ghisRef=" + encodeURIComponent(p.ref)) : "";
        const d = (await sendNativeToAll(env, {
          title: title,
          body: body,
          url: "/" + linkParam,
          tag: "lab-" + (p.ref || "watch"),
        }, { uid })) || {};
        pushed++;
        delivered += (d.sent || 0);                       // pushes APNs/FCM accepted for this account
        tokenTotal = Math.max(tokenTotal, d.total || 0);  // # of registered devices scoped to this account
      }
    } catch (e) { /* skip this patient this cycle */ }
  }
  return { pushed, delivered, hasDevice: tokenTotal > 0 };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const seg = Array.isArray(params.path) ? params.path.join("/") : (params.path || "");
  const method = request.method;
  const origin = new URL(request.url).origin;

  // ── Apple Watch: acknowledge a critical result ──────────────────────────────
  // Placed before the Lab-Watch config guard so acks work without Lab-Watch configured.
  // One KV key per (verified uid, ackId) avoids read-modify-write races across acks.
  if (method === "POST" && seg === "ack") {
    const auid = await identify(request, env);
    if (!auid) return json({ error: "auth-required" }, 401);
    const store = env.CASES_KV || env.GHIS_KV || null;
    if (!store) return json({ error: "no-store" }, 501);
    let b = {}; try { b = await request.json(); } catch (e) {}
    if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
    const ackId = bodyStr(b.id).trim().slice(0, 120);
    if (!ackId) return json({ error: "missing-id" }, 400);
    const uidHash = await sha256Hex(auid);
    const ackHash = await sha256Hex(ackId);
    const opKey = "watchack:v2:" + uidHash + ":" + ackHash;
    const existing = await store.get(opKey, "json");
    if (existing != null) return json({ ok: true, idempotent: true });
    // Read-only check keeps pre-migration acks idempotent without writing to the shared array.
    try {
      const legacy = await store.get("watchack:" + auid, "json");
      if (Array.isArray(legacy) && legacy.some((a) => a && a.id === ackId)) {
        return json({ ok: true, idempotent: true });
      }
    } catch (e) {}
    const labId = bodyStr(b.labId).trim().slice(0, 120);
    const rawAckedAt = Number(b.ackedAt);
    const ackedAt = Number.isFinite(rawAckedAt) && rawAckedAt > 0
      ? Math.floor(rawAckedAt)
      : Math.floor(Date.now() / 1000);
    const rec = {
      v: 2,
      idHash: ackHash,
      labIdHash: labId ? await sha256Hex(labId) : null,
      ackedAt,
      at: Date.now(),
    };
    await store.put(opKey, JSON.stringify(rec), { expirationTtl: ACK_TTL_S });
    return json({ ok: true });
  }

  // ── Apple Watch: write an ICU action straight to Firestore (task status +
  // timeline) — the direct-API path, independent of the phone relay. The caller's
  // uid comes from the verified token; every write is gated on unit membership.
  if (method === "POST" && seg === "task") {
    const wuid = await identify(request, env);
    if (!wuid) return json({ error: "auth-required" }, 401);
    let b = {}; try { b = await request.json(); } catch (e) {}
    if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
    const r = await watchSetTaskStatus(
      env, wuid, bodyStr(b.gid), bodyStr(b.pid), bodyStr(b.taskId), bodyStr(b.status),
      b.operationId !== undefined ? { operationId: b.operationId } : undefined
    );
    return json(r, writeStatus(r));
  }
  if (method === "POST" && seg === "timeline") {
    const wuid = await identify(request, env);
    if (!wuid) return json({ error: "auth-required" }, 401);
    let b = {}; try { b = await request.json(); } catch (e) {}
    if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
    const r = await watchAppendTimeline(env, wuid, bodyStr(b.gid), bodyStr(b.pid), {
      type: b.type,
      title: typeof b.title === "string" ? b.title.slice(0, 180) : "",
      detail: typeof b.detail === "string" ? b.detail.slice(0, 500) : "",
      operationId: b.operationId,
    });
    return json(r, writeStatus(r));
  }

  // Instruction dictated on the watch (e.g. after a critical-value ack) → write it as a pending
  // instruction + audit event, then fan the new-instruction push out to the whole unit.
  if (method === "POST" && seg === "instruction") {
    const wuid = await identify(request, env);
    if (!wuid) return json({ error: "auth-required" }, 401);
    let b = {}; try { b = await request.json(); } catch (e) {}
    if (!b || typeof b.text !== "string") return json({ error: "bad-args" }, 400);
    const gid = bodyStr(b.gid), pid = bodyStr(b.pid);
    const r = await watchPostInstruction(env, wuid, gid, pid, b.text, b.priority, b.operationId);
    if (r.ok && !r.idempotent) {
      try { await notifyNewInstruction(env, gid, pid, wuid, { text: r.text, priority: r.priority, count: 1 }); } catch (e) {}
    }
    return json(r, writeStatus(r));
  }
  // Code Blue started on the watch → push a guaranteed alert to the clinician's own
  // iPhone (shows even when the app is force-quit; local notifications can't). Tapping
  // it (url "codeblue") opens the app → Command Center. iOS phone only, not the watch.
  if (method === "POST" && seg === "codeblue") {
    const wuid = await identify(request, env);
    if (!wuid) return json({ error: "auth-required" }, 401);
    let b = {}; try { b = await request.json(); } catch (e) {}
    if (String(b.event || "start") !== "start") return json({ ok: true });   // only "start" alerts
    const r = await sendNativeToAll(env, {
      title: "CODE BLUE",
      body: "A code is active — tap to open the Command Center.",
      url: "codeblue", tag: "codeblue",
    }, { uid: wuid, platform: "ios" });
    return json({ ok: true, pushed: (r && r.sent) || 0 });
  }

  if (!watchConfigured(env)) return json({ error: "watch-not-configured" }, 503);

  // ── cron / admin ──
  if (method === "POST" && seg === "run") {
    if (!(await ownerOK(request, env))) return json({ error: "unauthorised" }, 401);
    const uids = await listWatchUids(env);
    let pushed = 0, users = 0, delivered = 0, undeliveredAccounts = 0;
    for (const uid of uids) {
      const r = await runForUid(env, origin, uid);
      pushed += (r.pushed || 0);
      delivered += (r.delivered || 0);
      if (r.pushed) { users++; if (!r.hasDevice) undeliveredAccounts++; }   // new lab detected but this account has NO registered device → alert can't land (usually a multi-account mismatch)
    }
    // pushed = new-lab detections; delivered = pushes the store accepted; undeliveredAccounts makes a
    // silent scoped-push drop VISIBLE instead of guessing.
    return json({ ok: true, users: uids.length, notifiedUsers: users, pushed, delivered, undeliveredAccounts });
  }

  // ── per-user (verified Firebase token) ──
  const uid = await identify(request, env);
  if (!uid) return json({ error: "auth-required" }, 401);

  if (seg === "status") {
    const [cred, list] = [await getCred(env, uid), await getList(env, uid)];
    return json({ consented: !!cred, watching: list });
  }
  if (method === "POST" && seg === "enable") {
    const _pg = await requirePro(env, request);
    if (!_pg.ok) return json(needsProBody(_pg, { feature: "lab-watch" }), 402);   // Lab Watch is Pro
    let b = {}; try { b = await request.json(); } catch (e) {}
    if (b.consent !== true) return json({ error: "consent-required" }, 400);
    if (!b.ghisUserId || !b.ghisPassword) return json({ error: "missing-credentials" }, 400);
    if (!b.patient || !b.patient.patientId) return json({ error: "missing-patient" }, 400);
    await saveCred(env, uid, { userId: String(b.ghisUserId), password: String(b.ghisPassword) });
    const list = await addWatch(env, uid, b.patient);
    return json({ ok: true, consented: true, watching: list });
  }
  if (method === "POST" && seg === "add") {
    const _pg = await requirePro(env, request);
    if (!_pg.ok) return json(needsProBody(_pg, { feature: "lab-watch" }), 402);   // Lab Watch is Pro
    if (!(await getCred(env, uid))) return json({ error: "not-consented" }, 403);
    let b = {}; try { b = await request.json(); } catch (e) {}
    if (!b.patient || !b.patient.patientId) return json({ error: "missing-patient" }, 400);
    const list = await addWatch(env, uid, b.patient);
    return json({ ok: true, watching: list });
  }
  if (method === "POST" && seg === "remove") {
    let b = {}; try { b = await request.json(); } catch (e) {}
    let list = await removeWatch(env, uid, b.patientId);
    if (!list.length) { await forget(env, uid); list = []; }   // nothing watched → drop stored creds too
    return json({ ok: true, watching: list });
  }
  if (method === "POST" && (seg === "forget" || seg === "disable")) {
    await forget(env, uid);
    return json({ ok: true, consented: false, watching: [] });
  }
  return json({ error: "not-found", seg }, 404);
}
