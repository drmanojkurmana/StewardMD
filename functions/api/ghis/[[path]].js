/* StewardMD — GHIS API (Cloudflare Pages Function) — per-doctor login
 * ---------------------------------------------------------------------------
 * DEPLOY PATH:   functions/api/ghis/[[path]].js   ->  https://stewardmd.in/api/ghis/*
 *
 * Each doctor logs in with their OWN GHIS id + password (proper audit trail).
 * The login password is NEVER stored: it opens a GHIS session for that request only.
 * The token maps to a short-lived session (cookie jar) in KV; when GHIS times out the
 * doctor logs in again. EXCEPTION: doctors who explicitly enabled Lab Watch 24/7 have
 * their creds stored ENCRYPTED (with consent) so the background poll works — for them,
 * /api/ghis/refresh silently re-mints a session from those same creds (no re-prompt).
 *
 * REQUIRED Cloudflare Pages settings:
 *   KV namespace binding:  GHIS_KV        (stores short-lived sessions only)
 *   (GHIS_ENC_KEY is no longer used for credential storage; GHIS_USER/GHIS_PASS
 *    are not needed. Purge any legacy "cred:" keys from GHIS_KV after deploy.)
 *
 * Endpoints:
 *   POST /api/ghis/login    {userId,password,remember}     -> {token, userId}
 *   POST /api/ghis/logout   (Authorization: Bearer <token>)-> {ok:true}
 *   GET  /api/ghis/status | patients | lab | lab-detail | radiology | radiology-report | medications
 *        (all require  Authorization: Bearer <token>)
 * ---------------------------------------------------------------------------
 */

import { identify } from '../../_fbauth.js';
import { getCred } from '../../_watch.js';
import { ownerOK } from '../../_adminauth.js';

const GHIS = 'https://ghis.gitam.edu';
const SSO  = 'https://gimsrlogin.gitam.edu';
const SESSION_TTL_MS = 15 * 60 * 1000;     // refresh within GHIS's ~20-min idle window
const SESS_KV_TTL = 1800;                  // 30 min in KV

// EMR write-back master gate (P2/P3/P4). Writes into a LIVE hospital EMR, so every POST route is INERT
// (returns 501, nothing reaches GHIS) unless the owner sets QUEUE_EMR_WRITE=1 server-side AFTER verifying
// the reverse-engineered payloads against a real captured request. This is one of TWO independent gates
// (the other is the client flag smd_opd_emr_write) plus an explicit user confirm() — all three required.
function emrWriteEnabled(env) { return env && env.QUEUE_EMR_WRITE === '1'; }

// ── crypto (encrypt stored credentials) ──────────────────────────────────────
const b64ToBytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const bytesToB64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
async function aesKey(env) { return crypto.subtle.importKey('raw', b64ToBytes(env.GHIS_ENC_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function encryptJson(env, obj) {
  const key = await aesKey(env); const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return bytesToB64(iv) + '.' + bytesToB64(new Uint8Array(ct));
}
async function decryptJson(env, s) {
  const [ivB, ctB] = s.split('.'); const key = await aesKey(env);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(ivB) }, key, b64ToBytes(ctB));
  return JSON.parse(new TextDecoder().decode(pt));
}
const randToken = () => { const u = crypto.getRandomValues(new Uint8Array(24)); return Array.from(u, b => b.toString(16).padStart(2, '0')).join(''); };

// ── cookie jar + fetch helpers ───────────────────────────────────────────────
function jarSet(jar, host, res) {
  const all = res.headers.getSetCookie ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  for (const c of all) { const p = c.split(';')[0]; const i = p.indexOf('='); if (i < 0) continue; (jar[host] = jar[host] || {})[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
}
const jarHeader = (jar, host) => Object.entries(jar[host] || {}).map(([k, v]) => `${k}=${v}`).join('; ');
async function raw(jar, method, url, body, extra = {}) {
  const u = new URL(url);
  const headers = { 'User-Agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/120 Safari/537.36', 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9', 'Cookie': jarHeader(jar, u.hostname), ...extra };
  if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=utf-8';
  const res = await fetch(url, { method, body: body || undefined, headers, redirect: 'manual' });
  jarSet(jar, u.hostname, res);
  return { status: res.status, location: res.headers.get('location'), body: await res.text(), url };
}
async function follow(jar, r, max = 10) { let n = 0; while (r.status >= 300 && r.status < 400 && r.location && n < max) { r = await raw(jar, 'GET', new URL(r.location, r.url).href); n++; } return r; }
const parseGhis = (b) => { if (!b) return []; try { let v = JSON.parse(b); return typeof v === 'string' ? JSON.parse(v) : v; } catch { return []; } };
/* NUMERIC ENTITIES MATTER HERE, and their absence was a live bug. GHIS returns every newline in a
 * textarea as &#xA; and a middot as &#xB7;, so a value read back never string-matched the text we
 * had just written. appendText's "already present -> unchanged" guard therefore never fired, and a
 * double-tap or a retry appended a SECOND copy of a surgical note into the patient's management
 * plan (observed on a live chart, 2026-08-26: two copies, 1372 chars). Decode &#NN; and &#xNN;
 * alongside the named entities so a round-trip is faithful and the dedupe guard works. */
function decodeEntities(s){ return String(s)
  .replace(/&#x([0-9a-f]+);/gi, function(_, h){ try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return _; } })
  .replace(/&#(\d+);/g, function(_, d){ try { return String.fromCodePoint(parseInt(d, 10)); } catch (e) { return _; } })
  .replace(/&nbsp;/gi,' ').replace(/&ndash;/gi,'–').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
  .replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/&amp;/gi,'&'); }
function htmlToText(s){ if(!s) return ''; return decodeEntities(String(s).replace(/<\s*(br|\/p|\/div|\/tr|\/h[1-6])\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'')).replace(/\n{3,}/g,'\n\n').replace(/[ \t]{2,}/g,' ').trim(); }

// ── GHIS login (one doctor's credentials) ────────────────────────────────────
// Best-effort scrape of the logged-in doctor's display name from GHIS home HTML (falls back to '' -> the
// client shows "Dr <userId>"). GHIS shows an all-caps name in the top bar (e.g. "CHANDU GOPALA KRISHNA").
function parseDoctorName(html) {
  html = String(html || '');
  var m = html.match(/(?:Welcome[,\s]+|Dr\.?\s+)([A-Z][A-Z][A-Z .]{4,44}[A-Z])/) ||
          html.match(/(?:data-user-name|data-username|title)="([A-Z][A-Z][A-Z .]{5,44})"/) ||
          html.match(/>\s*([A-Z]{2,}(?:\s+[A-Z]{2,}){1,3})\s*<\/(?:span|b|strong|div|a)>/);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}
async function loginGhis(userId, password) {
  const jar = {};
  const lp = await raw(jar, 'GET', SSO + '/');
  const token = (lp.body.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || [])[1] || '';
  const form = `USER_ID=${encodeURIComponent(userId)}&PASSWORD=${encodeURIComponent(password)}&__RequestVerificationToken=${encodeURIComponent(token)}&X-Requested-With=XMLHttpRequest`;
  const li = await raw(jar, 'POST', SSO + '/Index', form, { 'X-Requested-With': 'XMLHttpRequest', 'Referer': SSO + '/' });
  let ok = false; try { ok = (JSON.parse(li.body).param1 == 200); } catch {}
  if (!ok) { const e = new Error('bad_credentials'); e.code = 'bad_credentials'; throw e; }
  // SSO -> GHIS launch handoff (THE fix for empty worklists). The SSO /apps launcher links each module to
  // /route?id=<encrypted>. The "Doctor" module's route 302s SSO /route -> GHIS /Login/?id=<token> -> /Doctor/Home,
  // and ONLY that establishes a DATA-capable ghis.gitam.edu session. Hitting /Doctor/Home directly (as before)
  // yields a session that loads page shells but returns EMPTY worklists (IPD "No data", OPD 0 rows). Parse the
  // Doctor route from /apps; fall back to the known module id if the label markup ever changes.
  const apps = await raw(jar, 'GET', SSO + '/apps');
  const rm = (apps.body || '').match(/href="(route\?id=[^"]+)"[\s\S]{0,400}?<h4>\s*Doctor\s*<\/h4>/i) || (apps.body || '').match(/href="(route\?id=[^"]+)"/i);
  const routePath = ((rm && rm[1]) || 'route?id=k/9J1c3NUFVni8P5uxUR6Q==').replace(/&amp;/g, '&');
  const homeResp = await follow(jar, await raw(jar, 'GET', SSO + '/' + routePath));   // -> GHIS/Login -> /Doctor/Home
  const cookie = jarHeader(jar, 'ghis.gitam.edu');
  if (!/AspNetCore\.Session/.test(cookie)) throw new Error('session_not_established');
  const wl = await raw({ 'ghis.gitam.edu': Object.fromEntries(cookie.split('; ').map(p => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; })) }, 'GET', GHIS + '/Doctor/Home/Nurseipwlnew/?id=');
  const csrf = (wl.body.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || [])[1] || '';
  const doctorName = parseDoctorName((homeResp && homeResp.body) || '') || parseDoctorName(wl.body || '');
  return { cookie, csrf, doctorName };
}

// ── per-token session (token-only; passwords are NEVER stored) ───────────────
// The token maps to a short-lived GHIS session (cookie jar) in KV. When the GHIS
// session expires, the doctor simply logs in again — we do not persist credentials
// and cannot silently re-login. This removes stored-password risk entirely.

// ── pentest H-1 (2026-12-21): GHIS session cookies/CSRF encrypted at rest in KV ──
// AES-GCM with env.GHIS_SESS_KEY (Pages secret; any passphrase, SHA-256 derived).
// Stored form: "enc1:<iv b64>:<ciphertext b64>". Legacy plaintext JSON still reads
// (and is rewritten encrypted on next use) so live sessions survive the deploy.
// If neither GHIS_SESS_KEY nor GHIS_ENC_KEY is set, writes stay plaintext.
async function sessKey(env) {
  const secret = env && (env.GHIS_SESS_KEY || env.GHIS_ENC_KEY);
  if (!secret) return null;
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ghis-sess:' + secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
async function sessPut(env, token, sess) {
  const key = await sessKey(env);
  if (!key) {
    await env.GHIS_KV.put('sess:' + token, JSON.stringify(sess), { expirationTtl: SESS_KV_TTL });
    return;
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(sess)));
  await env.GHIS_KV.put('sess:' + token, 'enc1:' + b64(iv) + ':' + b64(ct), { expirationTtl: SESS_KV_TTL });
}

// M-3: GHIS login audit logging + 15-minute volume alerting (never stores passwords or tokens).
const GHIS_AUDIT_TTL = 30 * 24 * 3600;
async function ghisLoginAudit(env, request, route, userId, ok, reason) {
  if (!env || !env.GHIS_KV) return;
  try {
    const now = Date.now();
    const ip = (request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '').split(',')[0].trim();
    const ipHash = ip ? b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ghis-ip:' + ip))).slice(0, 12) : 'none';
    const uid = String(userId || '').slice(0, 64);
    const idSuffix = randToken().slice(0, 8);
    const entry = { ts: now, route, userId: uid, ok: !!ok, reason: String(reason || ''), ipHash, ua: String(request.headers.get('user-agent') || '').slice(0, 80) };
    await env.GHIS_KV.put('audit:login:' + now + ':' + idSuffix, JSON.stringify(entry), { expirationTtl: GHIS_AUDIT_TTL });

    const bucket = Math.floor(now / (15 * 60 * 1000));
    const totKey = 'audit:login:vol:' + bucket;
    const failKey = 'audit:login:fail:' + bucket;
    const tot = (Number(await env.GHIS_KV.get(totKey)) || 0) + 1;
    await env.GHIS_KV.put(totKey, String(tot), { expirationTtl: 3600 });
    let fails = Number(await env.GHIS_KV.get(failKey)) || 0;
    if (!ok) {
      fails += 1;
      await env.GHIS_KV.put(failKey, String(fails), { expirationTtl: 3600 });
    }
    if ((fails >= 15 || tot >= 40) && env.ALERT_WEBHOOK_URL) {
      const alertKey = 'audit:login:alerted:' + bucket;
      if (!(await env.GHIS_KV.get(alertKey))) {
        await env.GHIS_KV.put(alertKey, '1', { expirationTtl: 3600 });
        await fetch(env.ALERT_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'ghis_login_volume_spike', route, window15mTotal: tot, window15mFails: fails, ts: new Date(now).toISOString() }),
        }).catch(() => {});
      }
    }
  } catch (e) {}
}
async function sessGet(env, token) {
  const raw = await env.GHIS_KV.get('sess:' + token);
  if (!raw) return null;
  if (raw.startsWith('enc1:')) {
    const key = await sessKey(env); if (!key) return null;
    try {
      const [, iv, ct] = raw.split(':');
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { return null; }
  }
  try { return JSON.parse(raw); } catch (e) { return null; }
}
async function getSession(env, token) {
  if (!token || !env.GHIS_KV) return null;
  const sess = await sessGet(env, token);
  if (!sess) return null;                     // GHIS validates freshness; a stale cookie → unauth → re-login
  // SLIDING expiry: on use, extend the KV TTL to 30 min from NOW so an ACTIVE session never times out
  // mid-work (it only lapses after 30 min of inactivity). Throttled to ~once per 5 min to avoid a KV write
  // on every request; GHIS's own server session is likewise kept alive because we hit it on each call.
  try {
    if (Date.now() - (sess.ts || 0) > 5 * 60 * 1000) {
      sess.ts = Date.now();
      await sessPut(env, token, sess);
    }
  } catch (e) {}
  return { token, ...sess };
}
async function ghisReq(env, token, method, path, body, extra = {}) {
  let s = await getSession(env, token);
  if (!s) return { unauth: true };
  const doFetch = (sess) => {
    const headers = { 'User-Agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/120 Safari/537.36', 'Accept': '*/*', 'Referer': GHIS + '/Doctor/Home', 'Cookie': sess.cookie, ...extra };
    if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=utf-8';
    return fetch(GHIS + path, { method, body: body || undefined, headers, redirect: 'manual' });
  };
  let res = await doFetch(s);
  // A 302 = GHIS session expired. Stored-credential auto-refresh was intentionally removed (no stored
  // passwords), so surface unauth and let the client re-login — never call the removed refreshFromCreds()
  // (that dangling reference threw a ReferenceError on every session expiry).
  if (res.status === 302) return { unauth: true };
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  return { status: res.status, body: await res.text(), csrf: s.csrf, setCookie: setCookie };
}
// Overlay any Set-Cookie values onto a cookie string (last-write-wins), so a POST can carry the
// fresh .AspNetCore.Antiforgery cookie GHIS handed back on the preceding form GET.
function mergeCookies(base, setCookieArr) {
  const jar = {};
  String(base || '').split(/;\s*/).forEach(p => { const i = p.indexOf('='); if (i > 0) jar[p.slice(0, i).trim()] = p.slice(i + 1); });
  (setCookieArr || []).forEach(c => { const p = String(c).split(';')[0]; const i = p.indexOf('='); if (i > 0) jar[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  return Object.keys(jar).map(k => k + '=' + jar[k]).join('; ');
}

// ── data endpoints ───────────────────────────────────────────────────────────
async function getPatients(env, token) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  const p = new URLSearchParams({ NursingStationId:'', PatientId:'', FloorId:'', Emp_ID:'', Dept_ID:'', Type:'IPWorkList', __RequestVerificationToken: s.csrf });
  const r = await ghisReq(env, token, 'GET', '/Doctor/Home/GetIPWL?' + p.toString(), null, { 'X-Requested-With': 'XMLHttpRequest' });
  return r.unauth ? r : parseGhis(r.body);
}
// OPD (out-patient) worklist — the Smart OPD Queue's live source. GITAM endpoint captured 2026-08-07:
//   GET /Doctor/Home/DashboardUnit?type=docopdlist&sdate=<DD-MON-YYYY>&checkbox=0
// (No CSRF in the query, unlike GetIPWL.) Normalise the DataTables-ish body to a plain rows array.
// GHIS's OPD day is IST (Asia/Kolkata, UTC+5:30). Cloudflare runs in UTC, so shift +5:30 before reading the
// date, else near/after local midnight we query the wrong day and the Out-patients list comes back empty.
function ghisDay(offMs) { const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; const d = new Date(Date.now() + 19800000 + (offMs || 0)); return ('0' + d.getUTCDate()).slice(-2) + '-' + M[d.getUTCMonth()] + '-' + d.getUTCFullYear(); }
function ghisToday() { return ghisDay(0); }
function ghisYesterday() { return ghisDay(-86400000); }
// DashboardUnit returns text/html (a DataTable fragment), NOT JSON. Parse it by HEADER LABEL so the mapping
// survives column reordering: <th> texts -> field, then each <tbody> <tr>'s <td>s map to those fields.
// The docopdlist worklist mixes visit types (OPD / EMERGENCY / IP). The browser's "Out patients" tab
// keeps only Visit type == OPD; match it exactly so the app never imports Emergency/IP patients into the
// OPD queue. Column 9 of the worklist ("Visit type") holds the value; OPD rows read "OPD".
export const isOpdVisit = (r) => { const vt = String((r && r.visitType) || '').trim().toUpperCase(); return vt === 'OPD' || vt === 'OP' || vt.indexOf('OUT') === 0; };
export function parseOpdHtml(html) {
  html = String(html || ''); if (html.indexOf('<') < 0) return [];
  const strip = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  const fieldFor = (label) => { const t = strip(label).toLowerCase().replace(/[^a-z]/g, '');
    if (/doctor|consultant|physician|practitioner/.test(t)) return 'doctor';   // BEFORE 'name' so "Doctor name" != patient
    if (/patientid|^mrno|mrnumber|uhid|^mrn/.test(t)) return 'patientId';
    if (/visitid|opno|visitno|episode/.test(t)) return 'visitId';
    if (/patientname|patientfullname|^name$|^pname/.test(t)) return 'patientName';
    if (/department|dept/.test(t)) return 'department';
    if (/^age/.test(t)) return 'age';
    if (/gender|^sex/.test(t)) return 'gender';
    if (/visittype|optype/.test(t)) return 'visitType';
    if (/queuestatus/.test(t)) return 'queueStatus';
    if (/mobile|contact|phone/.test(t)) return 'mobile';
    return ''; };
  const head = (html.match(/<th[\s\S]*?<\/th>/gi) || []).map(fieldFor);
  /* The EPISODE, captured separately. `visitId` above matches opno|visitno|episode and the row builder
   * is first-column-wins, so on a table listing "OP No" before "Episode" the OP number takes visitId
   * and the episode is DISCARDED. Activation needs recordNo = "<MR>-<episode>" and will not accept an
   * OP number, which is why Save to GHIS refused with the two values resolving identically. Additive:
   * visitId keeps exactly its old meaning for every existing caller. */
  const headEpi = (html.match(/<th[\s\S]*?<\/th>/gi) || []).map((l) =>
    /episode/.test(strip(l).toLowerCase().replace(/[^a-z]/g, '')) ? 'episodeId' : '');
  const rows = [];
  // Parse EVERY <tr> with data cells (works with or without <tbody>). First column mapping to a field wins,
  // so a later "Doctor name" can't overwrite the patient name. Keep only real OPD rows (a patient id present).
  (html.match(/<tr[\s\S]*?<\/tr>/gi) || []).forEach((tr) => {
    const tds = tr.match(/<td[\s\S]*?<\/td>/gi); if (!tds || tds.length < 4) return;
    const o = {}; tds.forEach((td, i) => {
      const f = head[i]; if (f && !o[f]) o[f] = strip(td);
      if (headEpi[i] && !o.episodeId) o.episodeId = strip(td);
    });
    if (o.patientId && /[A-Za-z0-9]/.test(o.patientId) && (o.patientName || o.visitId)) rows.push(o);
  });
  return rows;
}
export async function getOpdPatients(env, token, sdate, debug, cb) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  // Prime the OPD dashboard context. Login fetches the IPD nurse worklist (Nurseipwlnew) for its CSRF token,
  // which leaves the GHIS session in in-patient context -> the OPD list (docopdlist) then returns an empty
  // shell. Hitting /Doctor/Home (the Out-patients dashboard the browser fires docopdlist from) resets it.
  let home = null; try { home = await ghisReq(env, token, 'GET', '/Doctor/Home', null, {}); } catch (e) {}
  const pull = async (day, cbVal) => {
    const p = new URLSearchParams({ type: 'docopdlist', sdate: day, checkbox: String(cbVal) });
    const r = await ghisReq(env, token, 'GET', '/Doctor/Home/DashboardUnit?' + p.toString(), null, { 'X-Requested-With': 'XMLHttpRequest' });
    if (r.unauth) return { unauth: true };
    const j = parseGhis(r.body);                             // fallback: some GHIS actions return JSON
    const parsed = parseOpdHtml(r.body).filter(isOpdVisit);  // OPD visit-type only == browser "Out patients" tab
    const rows = (Array.isArray(j) && j.length) ? j : (j && Array.isArray(j.data) && j.data.length) ? j.data : parsed;
    return { r: r, rows: rows, day: day, cb: cbVal };
  };
  // Match the browser's "Out patients" tab exactly: TODAY only, checkbox=0 (the doctor's own patients).
  // No yesterday fallback (it would import stale rows) and no widen-to-All-patients (it would break the
  // per-doctor scoping the owner requires). An explicit ?cb/?sdate pins the query (diagnostics).
  const days = sdate ? [sdate] : [ghisToday()];
  const cbs = (cb == null || cb === '') ? ['0'] : [String(cb)];
  let res = null;
  for (let di = 0; di < days.length && (!res || !res.rows || !res.rows.length); di++) {
    for (let ci = 0; ci < cbs.length; ci++) {
      const rr = await pull(days[di], cbs[ci]);
      if (rr.unauth) return rr;
      if (!res) res = rr;
      if (rr.rows && rr.rows.length) { res = rr; break; }
    }
  }
  // ?raw=1 diagnostic: surface the actual DashboardUnit response + row counts so the parser/account can be verified.
  if (debug) {
    const rb = String(res.r.body || '');
    return { _debug: true, sdate: res.day, cb: (cb == null || cb === '') ? '0' : String(cb), homeLen: (home && home.body || '').length,
      rawLen: rb.length, tdCount: (rb.match(/<td\b/gi) || []).length, parsed: res.rows.length, raw: rb.slice(0, 2500) };
  }
  return res.rows;                                            // DashboardUnit = text/html table (parseOpdHtml)
}
// ── patient demographics → primary contact number (for FollowCare enrollment) ───────────
// GHIS exposes the patient's phone on the Initial-Assessment form (GetInitialAssessmentnew?id=<MR>), NOT on
// the doctor worklist. We fetch that ONE form for a given MR and extract ONLY the primary contact number —
// nothing else is returned (minimise PHI). Used lazily when a doctor enrolls a discharged patient.
async function getDemographics(env, token, patientId, recordNo) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  if (!recordNo) return { phone: '' };   // recordNo = "<MR>-<IPMR episode>"; needed to load the patient page
  // Rebuild a cookie JAR from the stored session so cookies set during the flow propagate across calls.
  const jar = { 'ghis.gitam.edu': {} };
  String(s.cookie || '').split('; ').forEach(function (p) { const i = p.indexOf('='); if (i > 0) jar['ghis.gitam.edu'][p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  const extra = { 'X-Requested-With': 'XMLHttpRequest', 'Referer': GHIS + '/Doctor/home' };
  // POST Searchnew returns the patient's full details page (the "More.." demographics) — it CONTAINS the
  // primary contact number directly, so we extract from THIS response (GetInitialAssessmentnew 302s to SSO
  // for a server session and is not needed).
  const sr = await raw(jar, 'POST', GHIS + '/Doctor/Home/Searchnew',
    '__RequestVerificationToken=' + encodeURIComponent(s.csrf || '') + '&recordNo=' + encodeURIComponent(recordNo), extra);
  if (sr.status >= 300 && sr.status < 400) return { unauth: true };
  // `region` = a short PATIENT-address snippet (state/district/city). We anchor on the patient's address
  // labels so we don't accidentally pick up the HOSPITAL's city elsewhere on the page — the client runs the
  // deterministic language detector over it. Best-effort: "" if the labels aren't found (falls back to en).
  return { phone: extractPrimaryContact(sr.body || ''), region: extractRegion(sr.body || '') };
}
// Find the primary-contact mobile: locate a contact label, then the nearest 10-digit Indian mobile (6-9 start)
// within a window. Prefers "Primary contact number"; falls back to secondary/mobile/contact labels. Returns "".
function extractPrimaryContact(body) {
  const labels = ['Primary contact number', 'primaryContactNumber', 'PrimaryContactNumber', 'Primary Contact', 'Secondary contact number', 'Mobile No', 'MobileNo', 'mobileNo', 'Mobile', 'Contact number', 'contactNumber'];
  for (let i = 0; i < labels.length; i++) {
    const idx = body.indexOf(labels[i]); if (idx < 0) continue;
    const m = body.slice(idx, idx + 1500).match(/[^0-9]([6-9]\d{9})(?!\d)/);
    if (m) return m[1];
  }
  return '';
}
// Best-effort patient-address snippet for language detection. Anchors on address/state/district/city labels
// (case-insensitive), captures a short window after each, strips HTML tags/entities, and concatenates. Never
// throws; returns "" when nothing address-like is found. NO phone/name/PHI beyond locality text is returned.
function extractRegion(body) {
  const labels = ['Permanent Address', 'Present Address', 'PermanentAddress', 'PresentAddress', 'Address', 'State', 'District', 'City', 'Town', 'Mandal', 'Taluk', 'Village', 'Locality', 'Area'];
  const out = [];
  for (let i = 0; i < labels.length; i++) {
    let from = 0, idx;
    const needle = labels[i].toLowerCase(), low = body.toLowerCase();
    while ((idx = low.indexOf(needle, from)) !== -1 && out.length < 12) {
      const win = body.slice(idx + labels[i].length, idx + labels[i].length + 140)
        .replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[^A-Za-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (win) out.push(win);
      from = idx + labels[i].length;
    }
  }
  return out.join(' ').slice(0, 400);
}
async function getLabOrders(env, token, patientId) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  const r = await ghisReq(env, token, 'POST', '/Lab/Home/GetSearchPatientId', `__RequestVerificationToken=${encodeURIComponent(s.csrf)}&patient_id=${encodeURIComponent(patientId)}&DeptID=&FDate=&EDate=`, { 'X-Requested-With': 'XMLHttpRequest' });
  if (r.unauth) return r;
  return { orders: parseGhis(r.body).map(o => ({ serviceName:o.parameter_long_desc, orderDate:o.OrderDate, department:o.Department_desc, status:o.pstatus, renderId:o.ServiceRenderId, episodeId:o.episode_id, orderId:o.order_id, valueType:o.ValueType })) };
}
// ── medication list (authorized session) ────────────────────────────────────
// Verified against a live GHIS session (2026-07): the Doctor-module "Medications"
// view (left-menu loadView('4')) fires GET /Doctor/Home/GetMedicines/?id={MR}
// where {MR} is the patient MR number (the same id the Lab endpoints use — NOT the
// IPMR episode id). No form body / CSRF token is needed for this read call. It
// returns an HTML table, 12 <td> per data row, in this column order:
//   0 Prod.Code | 1 Drug Name | 2 Route | 3 Dosage | 4 Qty | 5 Freq |
//   6 Duration  | 7 Total qty | 8 Admin Instr | 9 Remarks | 10 Date & Time | 11 gen by
async function getMedications(env, token, patientId) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  const r = await ghisReq(env, token, 'GET',
    '/Doctor/Home/GetMedicines/?id=' + encodeURIComponent(patientId || ''),
    null, { 'X-Requested-With': 'XMLHttpRequest' });
  if (r.unauth) return r;
  // Strip <script>/<style> so the page's own row-building JS template
  // (literal `" + item.description + "`) is never scraped as a med row.
  const body = (r.body || '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const rows = [];
  for (const tr of (body.match(/<tr[\s\S]*?<\/tr>/gi) || [])) {
    // Entry-form rows carry form controls, not data — their <select> option
    // lists otherwise flatten into blobs like "ORALTOPICALOTIC…". Skip them.
    if (/<(select|option|input|textarea|button)\b/i.test(tr)) continue;
    const tds = (tr.match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || []).map(td => htmlToText(td));
    if (tds.length < 7) continue;                                 // header (<th>) / non-data rows
    const drugText = (tds[1] || '').trim();
    if (!drugText || /^drug\s*name$/i.test(drugText)) continue;   // skip a stray header-in-<td>
    if (/\bitem\.\w+|["']\s*\+\s*"/.test(drugText)) continue;     // leftover JS-template junk
    // PHI-strip: keep ONLY medication fields — never the "gen by" staff name (tds[11]),
    // patient identity, or billing/balance figures elsewhere on the page.
    rows.push({
      productCode: (tds[0] || '').trim(),
      drugText:    drugText,
      route:       (tds[2] || '').trim(),
      dosage:      (tds[3] || '').trim(),
      frequency:   (tds[5] || '').trim(),
      duration:    (tds[6] || '').trim(),
      instructions: (tds[8] || '').trim(),
      remarks:     (tds[9] || '').trim(),
      dept:        '',
      dateTime:    (tds[10] || '').trim(),
    });
  }
  return { rows };
}
async function getLabDetail(env, token, renderId, episodeId) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  const r = await ghisReq(env, token, 'POST', '/Lab/Home/GetPrintLabResultDetailsAuth', `__RequestVerificationToken=${encodeURIComponent(s.csrf)}&Render_ID=${encodeURIComponent(renderId)}&Episode_Id=${encodeURIComponent(episodeId)}&Result_Type=a`, { 'X-Requested-With': 'XMLHttpRequest' });
  if (r.unauth) return r;
  const rows = parseGhis(r.body); const h = rows[0] || {};
  return { group: h.GroupTestName || h.parameter_long_desc || '', department: h.Department || '', sampleType: h.SampleType, collected: h.date_of_collection, reported: h.ReportTime,
    tests: rows.map(x => ({ test:x.TestName, result:x.Result, units:x.Units, low:x.LowValue, high:x.HighValue, range:(x.LowValue||x.HighValue)?`${x.LowValue||''} - ${x.HighValue||''}`:'', critical:x.CriticalValue, method:x.methodologyName, valueType:x.ValueType, antibiogram:x.AntiOrgansData||x.DynamicLoadOrganstList||'' })) };
}
async function getRadiologyOrders(env, token, patientId) {
  const r = await ghisReq(env, token, 'GET', `/Radio/Home?recordNo=${encodeURIComponent(patientId)}`, null, { 'X-Requested-With': 'XMLHttpRequest' });
  if (r.unauth) return r;
  const orders = []; for (const tr of (r.body.match(/<tr[\s\S]*?<\/tr>/gi) || [])) {
    if (!/Radiology(Manual|Automated)?print|Radiologyprint/i.test(tr)) continue;
    const tds = (tr.match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || []).map(td => td.replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').trim());
    const fn = tr.match(/(RadiologyManualprint|RadiologyAutomatedprint|Radiologyprint)\(\s*['"]?(\d+)/i) || [];
    const resultid = fn[2] || tds[0]; if (!resultid) continue;
    orders.push({ resultid, visitId:tds[1]||'', date:tds[2]||'', description:tds[3]||tds[0]||'Radiology', printType: /manual/i.test(fn[1]||'')?'manual':'automated' });
  }
  return { orders };
}
async function getRadiologyReport(env, token, resultid, type) {
  const path = type === 'automated' ? `/Radio/Home/GetRadiologyAutomatedResultPrint?resultid=${encodeURIComponent(resultid)}` : `/Radiology/Home/GetRadiologyResultPrint?resultid=${encodeURIComponent(resultid)}`;
  const r = await ghisReq(env, token, 'GET', path, null, { 'X-Requested-With': 'XMLHttpRequest' });
  if (r.unauth) return r;
  let data; try { data = JSON.parse(r.body); } catch { return { error: 'parse' }; }
  const x = Array.isArray(data) ? (data[0]||{}) : data;
  return { testName:x.testdesc||x.test_desc||'', report:htmlToText(x.result||x.final_rad_result||''), orderDate:x.order_date||x.reg_date||'', reported:x.result_enteredtime||x.entered_time||'', doctor:x.doctor_name||x.consultingdoc||'', enteredBy:x.generated_by_name||x.generated_name||'' };
}

// OPD patient-profile bundle (READ ONLY, flag smd_opd_emr on the client). Merges the existing read calls
// in parallel; each is caught so one failing scrape doesn't kill the bundle. Returns {unauth:true} up front
// when the session is gone (mirrors every data fn) so the route can 401. No new scraping.
export async function getOpdProfile(env, token, patientId, recordNo) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  const safe = (p) => Promise.resolve(p).then(r => (r && r.unauth) ? null : r).catch(() => null);
  const [labs, radiology, meds, demo] = await Promise.all([
    safe(getLabOrders(env, token, patientId)),
    safe(getRadiologyOrders(env, token, patientId)),
    safe(getMedications(env, token, patientId)),
    recordNo ? safe(getDemographics(env, token, patientId, recordNo)) : Promise.resolve(null)
  ]);
  return {
    labs: (labs && labs.orders) || [],
    radiology: (radiology && radiology.orders) || [],
    medications: (meds && meds.rows) || [],
    phone: (demo && demo.phone) || ''
  };
}

// ── OPD write-back: search (safe GETs), assessment read, and INERT write plumbing (P2/P3/P4) ─────────
// PURE, exported for unit tests. GHIS autocomplete (FilterServices / FilterDrugs) returns an array of items
// whose id/label key names vary; map each tolerantly to {id,name} and drop rows missing either. No I/O.
export function parseSearchRows(data) {
  let arr = data;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch (e) { arr = []; } }
  if (arr && !Array.isArray(arr) && Array.isArray(arr.data)) arr = arr.data;
  if (!Array.isArray(arr)) return [];
  // Real GHIS shape (verified 2026-08-07, FilterServices + FilterDrugs are identical): id=material_service_sp_id
  // (e.g. LAB1118 / P0110), name=material_desc, generic/composition=basic_material_desc. Guessed keys kept as fallback.
  const idKeys = ['material_service_sp_id', 'Id', 'id', 'value', 'Value', 'ServiceId', 'Code'];
  const nameKeys = ['material_desc', 'Text', 'text', 'label', 'Label', 'name', 'Name', 'DisplayText'];
  const subKeys = ['basic_material_desc', 'generic', 'composition'];
  const pick = (o, keys) => { for (let i = 0; i < keys.length; i++) { const v = o[keys[i]]; if (v != null && String(v).trim() !== '') return String(v).trim(); } return ''; };
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i]; if (!o || typeof o !== 'object') continue;
    const id = pick(o, idKeys), name = pick(o, nameKeys), sub = pick(o, subKeys);
    if (id && name) out.push(sub ? { id: id, name: name, sub: sub } : { id: id, name: name });
  }
  return out;
}
async function getInvSearch(env, token, q) {
  const r = await ghisReq(env, token, 'GET', '/Doctor/Home/FilterServices?searchText=' + encodeURIComponent(q || ''), null, { 'X-Requested-With': 'XMLHttpRequest' });
  return r.unauth ? r : { rows: parseSearchRows(parseGhis(r.body)) };
}
async function getDrugSearch(env, token, q) {
  const r = await ghisReq(env, token, 'GET', '/Doctor/Home/FilterDrugs?searchText=' + encodeURIComponent(q || '') + '&chemoflag=0', null, { 'X-Requested-With': 'XMLHttpRequest' });
  return r.unauth ? r : { rows: parseSearchRows(parseGhis(r.body)) };
}
// Human-readable label from a form field name (txtChiefComplaint / chief_complaint -> "Chief Complaint").
function labelize(name) {
  const s = String(name || '').replace(/^(txt|ddl|chk|rdo|hdn|sel|input)/i, '').replace(/[_\-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
  return s ? s.replace(/\b\w/g, (c) => c.toUpperCase()) : String(name || '');
}
// Tolerant extraction of editable form fields (text inputs + textareas) so the assessment can round-trip.
// Skips hidden/submit/checkbox/etc + the antiforgery token; caps at 60 fields.
function parseAssessmentFields(html) {
  html = String(html || '');
  const out = [], seen = {};
  const add = (name, value, kind) => { if (!name || seen[name] || /verificationtoken/i.test(name)) return; seen[name] = 1; out.push({ name: name, label: labelize(name), value: value || '', kind: kind }); };
  let m;
  const inputRe = /<input\b[^>]*>/gi;
  while ((m = inputRe.exec(html)) && out.length < 60) {
    const tag = m[0], type = ((tag.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1] || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'image', 'reset', 'file', 'checkbox', 'radio', 'password'].indexOf(type) >= 0) continue;
    add((tag.match(/\bname\s*=\s*["']([^"']+)["']/i) || [])[1], (tag.match(/\bvalue\s*=\s*["']([^"']*)["']/i) || [])[1] || '', 'input');
  }
  const taRe = /<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi;
  while ((m = taRe.exec(html)) && out.length < 60) add((m[1].match(/\bname\s*=\s*["']([^"']+)["']/i) || [])[1], htmlToText(m[2]), 'textarea');
  return out;
}
// GET the Initial Assessment form (same page getDemographics reads for phone). May 302 to SSO -> unauth.
/* Activation needs recordNo = "<MR>-<episode>". When the caller has no episode — a queue ticket
 * created without ghisEpisodeId/visitId, a patient opened from a route that never carried one — the
 * Searchnew below is SKIPPED, the assessment form comes back blank (doc_id 0), and the save is then
 * correctly refused as an orphan write. From the doctor's side that is simply "Save to GHIS stopped
 * working", with nothing they can do about it.
 *
 * GHIS itself knows the answer: today's OPD list carries one row per visit with both the MR and the
 * visit id. So when the episode is missing, look it up rather than giving up. Best-effort and only on
 * the missing path — a patient genuinely not on today's OPD list still falls through to the guard,
 * which is the right outcome (there is no visit to attach an assessment to). */
/* `deps.listOpd` / `deps.listWard` are injectable ONLY so this is testable without a GHIS session.
 * Production passes nothing.
 *
 * BOTH rosters are searched, because an admitted patient's assessment is just as real as an
 * out-patient's. Looking only in the OPD list meant a ward patient resolved to no episode, the
 * prefill came back blank, and everything downstream concluded "no active assessment" - the
 * assessment existed, we were looking in the wrong list. OPD first (the common case and the
 * cheaper call), ward second. */
export async function resolveEpisode(env, token, mr, episodeId, deps) {
  const epi = String(episodeId || '');
  if (epi || !mr) return epi;
  const listOpd = (deps && deps.listOpd) || getOpdPatients;
  const listWard = (deps && deps.listWard) || getPatients;
  const want = String(mr).trim().toUpperCase();
  try {
    const rows = await listOpd(env, token, '', false, '');
    if (Array.isArray(rows)) {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i] || {};
        // Prefer the real episode column; fall back to visitId (which on many tables IS the episode).
        if (String(r.patientId || '').trim().toUpperCase() === want) {
          const v = String(r.episodeId || r.visitId || '');
          if (v) return v;
        }
      }
    }
  } catch (e) { /* best-effort: try the ward next */ }
  try {
    const wrows = await listWard(env, token);
    const row = findWardRow(Array.isArray(wrows) ? wrows : [], mr);
    const cands = ipEpisodeCandidates(row);
    if (cands.length) return cands[0][1];
  } catch (e) { /* best-effort: fall through to the doc_id guard */ }
  return '';
}

async function getAssessmentForm(env, token, patientId, episodeId, dbg) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  const mrId = String(patientId || '');
  // Activate the patient's visit first (same Searchnew as save) so the form loads the EXISTING assessment
  // instead of a blank one — the doctor edits rather than retypes. Same activate-then-CHECK as the save:
  // the caller's episodeId may be a visit number rather than the episode, which activates nothing. A
  // blank prefill is not cosmetic — it also leaves the client with no doc_id to send back on save.
  // Carry the activation cookie into the read — see saveAssessment: Searchnew's Set-Cookie IS the
  // active-visit context, and dropping it is what returned a blank form.
  let cookie = s.cookie;
  const load = async (epi) => {
    if (mrId && epi) {
      try {
        const a = await ghisReq(env, token, 'POST', '/Doctor/Home/Searchnew', '__RequestVerificationToken=' + encodeURIComponent(s.csrf || '') + '&recordNo=' + encodeURIComponent(mrId + '-' + epi), { 'X-Requested-With': 'XMLHttpRequest', 'Referer': GHIS + '/Doctor/home', 'Cookie': cookie });
        if (a && a.setCookie && a.setCookie.length) cookie = mergeCookies(cookie, a.setCookie);
      } catch (e) {}
    }
    const rr = await ghisReq(env, token, 'GET', '/Doctor/Home/GetInitialAssessmentnew/?id=' + encodeURIComponent(mrId), null, { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': cookie });
    if (rr.unauth) return rr;
    const doc = extractAssessmentForm(rr.body || '')['assessment.Initial_Assessment_doc_id'];
    return { r: rr, live: !(doc == null || String(doc) === '' || String(doc) === '0') };
  };
  let got = await load(String(episodeId || ''));
  if (got.unauth) return got;
  if (!got.live) {
    const looked = await resolveEpisode(env, token, mrId, '');
    if (looked && looked !== String(episodeId || '')) {
      const retry = await load(looked);
      if (retry.unauth) return retry;
      if (retry.live) got = retry;
    }
  }
  const r = got.r;
  const html = r.body || '';
  // Key by the schema's field name: strip ONLY the assessment. prefix. The val.* fields KEEP their
  // prefix (that's their real GHIS name + how ASSESS_SCHEMA/buildAssessVals look them up). Stripping
  // val. too made the whole "Pre-admission investigation/treatment" section miss on prefill and get
  // blanked+overwritten on every Save.
  const all = extractAssessmentForm(html), fields = [];
  Object.keys(all).forEach(function (k) { if (/verificationtoken/i.test(k)) return; fields.push({ name: k.replace(/^assessment\./, ''), value: all[k] }); });
  /* dbg=auth: return the RAW HTML around the form's action buttons. GHIS's Initial Assessment ends
   * with "Update" and "Authorize" — Authorize is what promotes the note into Clinical notes — and the
   * plain-text `raw` below is both tag-stripped and truncated at 8000 chars, so the buttons and their
   * targets never survive. This exposes just those fragments so the authorise call can be wired to
   * what the form actually does rather than a guessed endpoint. No PHI: only markup around the
   * buttons and form tags. */
  const dbgAuth = [];
  if (dbg) {
    const hay = String(html);
    // ?dbg=auth gives the button/form markup; ?dbg=<anything else> searches for that literal, which is
    // how the Authorize button's handler (signOff1) gets traced to the URL it actually posts to.
    const kws = String(dbg) === 'auth'
      ? ['uthoriz', 'uthoris', 'type="submit"', '<form', 'formaction', 'asp-action']
      : [String(dbg)];
    kws.forEach(function (kw) {
      let from = 0, n = 0;
      while (n < 4) {
        const i = hay.toLowerCase().indexOf(kw.toLowerCase(), from);
        if (i < 0) break;
        dbgAuth.push(kw + ' @' + i + ' :: ' + hay.slice(Math.max(0, i - 220), i + 260).replace(/\s+/g, ' '));
        from = i + kw.length; n++;
      }
    });
  }
  /* Is this record already AUTHORISED (GHIS: signed off)? Once it is, GHIS locks the form — the fields
   * render read-only — so the app must stop offering Save for it, or the doctor edits a record that
   * cannot be written and hits a failure with no explanation. GHIS stamps the page with
   * "Authorized on 25-Aug-2026/ 11:36 PM by Dr. CHANDU GOPALA KRISHNA"; matched on the tag-stripped
   * text so markup changes don't break it. */
  const flat = htmlToText(html);
  const am = flat.match(/Authori[sz]ed\s+on\s+([^\n]{0,48}?)\s+by\s+([^\n]{0,64})/i);
  const authorized = am ? { on: am[1].trim(), by: am[2].trim() } : null;
  return { fields: fields, authorized: authorized, raw: flat.slice(0, 8000), htmlLen: html.length, dbgAuth: dbgAuth };
}
// READ a patient's OP visit "opcard" — the clinical note the GHIS History tab shows (the doctor's
// footprint for that visit). Activates the visit first (Searchnew, same as the assessment read — without
// it Getopcard returns []), then reads Getopcard (note) + Getconsultant (doctor). One entry per visit;
// the client passes the visit(s) it knows (visitId = the OPMR number, episodeId for activation). Read-only
// — no GHIS write, so it needs no write gate. Powers the GHIS patient Timeline (crawl, not stored).
function opcardText(o) { if (!o || typeof o !== 'object') return String(o || ''); const p = []; Object.keys(o).forEach(function (k) { const v = o[k]; if (typeof v === 'string' && v.trim() && v.length > 2 && !/^[\d\-\/:. ]+$/.test(v)) p.push(v.trim()); }); return p.join('\n'); }
function parseGhisCard(body, vid, by) {
  const raw = String(body || '').trim();
  if (!raw || raw === '[]') return [];
  if (raw[0] === '[' || raw[0] === '{') {
    try { const j = JSON.parse(raw); const arr = Array.isArray(j) ? j : [j]; return arr.map(function (o) { return { visitId: vid, by: by, text: opcardText(o).slice(0, 6000) }; }).filter(function (e) { return e.text; }); } catch (e) {}
  }
  const t = htmlToText(raw).replace(/\n{3,}/g, '\n\n').trim();
  return t ? [{ visitId: vid, by: by, text: t.slice(0, 6000) }] : [];
}
function ghisConsultantName(body) {
  const raw = String(body || '').trim();
  if (raw[0] === '[' || raw[0] === '{') { try { const j = JSON.parse(raw); const o = Array.isArray(j) ? j[0] : j; if (o) return String(o.consultant || o.doctor || o.DoctorName || o.doctor_name || o.consultant_name || o.EnteredBy || o.entered_by || '').slice(0, 80); } catch (e) {} }
  return htmlToText(raw).replace(/\s+/g, ' ').trim().slice(0, 80);
}
async function getOpdHistory(env, token, patientId, visitId, episodeId, dbg) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  const mr = String(patientId || ''), vid = String(visitId || ''), epi = String(episodeId || '');
  if (!mr || !vid) return { entries: [] };
  if (epi) { try { await ghisReq(env, token, 'POST', '/Doctor/Home/Searchnew', '__RequestVerificationToken=' + encodeURIComponent(s.csrf || '') + '&recordNo=' + encodeURIComponent(mr + '-' + epi), { 'X-Requested-With': 'XMLHttpRequest', 'Referer': GHIS + '/Doctor/home' }); } catch (e) {} }
  const card = await ghisReq(env, token, 'GET', '/Doctor/Home/Getopcard?id=' + encodeURIComponent(vid) + '&patid=' + encodeURIComponent(mr), null, { 'X-Requested-With': 'XMLHttpRequest' });
  if (card.unauth) return card;
  let by = '';
  try { const c = await ghisReq(env, token, 'GET', '/Doctor/Home/Getconsultant?id=' + encodeURIComponent(vid) + '&patid=' + encodeURIComponent(mr), null, { 'X-Requested-With': 'XMLHttpRequest' }); by = ghisConsultantName(c.body || ''); } catch (e) {}
  const entries = parseGhisCard(card.body || '', vid, by);
  const out = { entries: entries };
  if (dbg) out._raw = String(card.body || '').slice(0, 600);   // dbg only: a short opcard sample to finalize the field mapping (it's PHI — never returned without dbg=1)
  return out;
}
// WRITE helper: after a service is picked, GHIS needs its pack-rate id + price, which FilterServices does NOT
// return. The `addservices?Id=<id>` GET carries them. Its response shape is UNVERIFIED (not captured) — parsed
// tolerantly; the client can also pass packRateId/price through to skip this lookup.
async function getServiceDetail(env, token, id, cookie) {
  const r = await ghisReq(env, token, 'GET', '/Doctor/Home/addservices?Id=' + encodeURIComponent(id || ''), null, cookie ? { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': cookie } : { 'X-Requested-With': 'XMLHttpRequest' });
  if (r.unauth) return r;
  let d = parseGhis(r.body); if (Array.isArray(d)) d = d[0] || {}; d = d || {};
  const pk = (ks) => { for (let i = 0; i < ks.length; i++) { const v = d[ks[i]]; if (v != null && String(v).trim() !== '') return String(v).trim(); } return ''; };
  return {
    packRateId: pk(['servicePackRateId', 'serv_pack_rate_id', 'ServicePackRateId']),
    price: pk(['price', 'service_price', 'Price']),
    deptId: pk(['dept_id', 'mat_dept_id']), groupId: pk(['material_group_sp_id', 'mat_grp_sp_id']),
    desc: pk(['material_desc', 'Service_desc']), serviceType: pk(['Service_type']) || 'In house'
  };
}
/* Does this GHIS page name this patient? The MR must stand as a whole token: "MR2609736" must not
 * match inside "MR26097363", which is somebody else. Case and stray spaces in the caller's MR are
 * ignored. This is the ONLY evidence that Searchnew opened the visit (a 200 proves nothing). */
export function pageNamesPatient(body, mr) {
  const id = String(mr || '').trim();
  if (id.length < 3) return false;                     // "1" would be found on any page
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^A-Za-z0-9])' + esc + '(?![A-Za-z0-9])', 'i').test(String(body || ''));
}
/* Open one patient's visit in the GHIS session and CONFIRM it. GHIS files a write against whatever
 * visit its own session has open, so nothing may be posted unless this returned ok. */
async function openVisit(env, token, s, mr, epi, cookie) {
  if (!mr || !epi) return { ok: false, cookie };
  let a;
  try {
    a = await ghisReq(env, token, 'POST', '/Doctor/Home/Searchnew', '__RequestVerificationToken=' + encodeURIComponent(s.csrf || '') + '&recordNo=' + encodeURIComponent(mr + '-' + epi), { 'X-Requested-With': 'XMLHttpRequest', 'Referer': GHIS + '/Doctor/home', 'Cookie': cookie });
  } catch (e) { return { ok: false, cookie }; }
  if (a.unauth) return { unauth: true, ok: false, cookie };
  if (a.setCookie && a.setCookie.length) cookie = mergeCookies(cookie, a.setCookie);
  return { ok: a.status >= 200 && a.status < 300 && pageNamesPatient(a.body, mr), cookie };
}
/* Did GHIS SAY the order went in? Its answers to a write are plain sentences at HTTP 200 (the
 * assessment: "Successfully submitted" / "Unable to process your request !"), so a 2xx is not an
 * answer, and neither is an HTML page. The exact CreateServices sentence has NOT been captured:
 * anything that is not a short plain success sentence counts as not confirmed. */
export function orderAccepted(body) {
  let t = String(body == null ? '' : body).trim();
  try { const j = JSON.parse(t); if (typeof j === 'string') t = j.trim(); } catch (e) {}
  if (!t || t.length > 200 || /[<{]/.test(t)) return false;
  if (/\b(not|un\w*|fail\w*|error\w*|invalid|denied|cannot|already|exists?)\b/i.test(t)) return false;
  return /\bsuccess(ful|fully)?\b/i.test(t);
}
// WRITE: order an investigation. Field names VERIFIED from a live CreateServices capture (2026-08-07). serviceId,
// deptId, groupId, desc come from the search row; pack-rate id + price (absent from search) are fetched via
// getServiceDetail (addservices) unless the body supplies them. `antibiotics` is GHIS's (odd) name for the
// typed indication field. Never fabricates values we don't have.
/* WHO THE ORDER IS FOR. CreateServices carries no patient: GHIS files it against the visit its session
 * has open, which may be the last patient this doctor looked at on any screen. So the caller must name
 * the patient AND the visit, that visit is opened here, the page GHIS returns must name that patient,
 * and only then is the order posted. The visit is opened a second time right before the post, because
 * the service lookup in between is long enough for another screen of the same doctor to move it.
 *
 * THREE OUTCOMES. ok:true - GHIS said so. `unconfirmed` - the order was sent and GHIS's answer does not
 * say what happened; the doctor checks GHIS, and nothing here retries, because a second post is a
 * second order. Anything else - nothing was sent. App versions that send no patient land in the last. */
export async function orderInvestigation(env, token, body) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  body = body || {};
  const id = String(body.serviceId || '');
  if (!id) return { ok: false, status: 400, error: 'missing serviceId' };
  const mr = String(body.patientId || '').trim();
  const epi = String(body.episodeId || body.visitId || '').trim();
  if (!mr || !epi) return { ok: false, status: 409, error: 'visit_required', resp: 'Order not sent. Update the app, reopen the patient, then order again.' };
  const notOpen = { ok: false, status: 409, error: 'visit_not_open', resp: 'Order not sent. This visit did not open. Reopen the patient and try again.' };
  let v = await openVisit(env, token, s, mr, epi, s.cookie);
  if (v.unauth) return { unauth: true };
  if (!v.ok) return notOpen;
  let det = {};
  try { const d = await getServiceDetail(env, token, id, v.cookie); if (d && !d.unauth) det = d; } catch (e) {}
  const p = new URLSearchParams();
  p.set('__RequestVerificationToken', s.csrf || '');
  p.set('mat_dept_id', String(body.deptId || det.deptId || ''));
  p.set('mat_grp_sp_id', String(body.groupId || det.groupId || ''));
  p.set('mat_serv_sp_id', id);
  p.set('Service_id', id);
  p.set('serv_pack_rate_id', String(body.packRateId || det.packRateId || ''));
  p.set('serv_alias', String(body.alias || ''));
  p.set('serv_code', String(body.code || ''));
  p.set('Service_desc', String(body.desc || det.desc || ''));
  p.set('Remarks', String(body.remarks || ''));
  p.set('service_price', String(body.price || det.price || ''));
  p.set('Service_type', String(body.serviceType || det.serviceType || 'In house'));
  p.set('antibiotics', String(body.indication || body.antibiotics || ''));  // captured: carries the typed indication
  p.set('collection', String(body.collection || ''));
  p.set('specimen', String(body.specimen || ''));
  p.set('X-Requested-With', 'XMLHttpRequest');
  v = await openVisit(env, token, s, mr, epi, v.cookie);
  if (v.unauth) return { unauth: true };
  if (!v.ok) return notOpen;
  const unconfirmed = (status) => ({ ok: false, unconfirmed: true, status: status || 0, error: 'order_not_confirmed', resp: 'Order not confirmed. Check GHIS before you order it again.' });
  let r;
  try { r = await ghisReq(env, token, 'POST', '/Doctor/Home/CreateServices', p.toString(), { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': v.cookie }); }
  catch (e) { return unconfirmed(0); }                 // the connection dropped AFTER sending: it may be in
  if (r.unauth || r.status < 200 || r.status >= 300 || !orderAccepted(r.body)) return unconfirmed(r.status);
  return { ok: true, status: r.status };
}
// WRITE: prescribe a medication (Medication_form, ~14 fields). Only `frequency` + CSRF are captured names;
// the rest are UNVERIFIED guesses built tolerantly from the body. Fix against a real capture before enabling.
async function prescribe(env, token, body) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  body = body || {};
  const p = new URLSearchParams();
  p.set('__RequestVerificationToken', s.csrf || '');
  if (body.drugId != null) p.set('drugId', String(body.drugId));         // UNVERIFIED: drug id field name
  p.set('route', String(body.route || ''));                              // UNVERIFIED: route field name
  p.set('form', String(body.form || ''));                                // UNVERIFIED: form field name
  p.set('qty', String(body.qty || ''));                                  // UNVERIFIED: quantity field name
  p.set('frequency', String(body.frequency || ''));                      // captured field name
  p.set('duration', String(body.duration || ''));                        // UNVERIFIED: duration field name
  p.set('remarks', String(body.remarks || ''));                          // UNVERIFIED: remarks field name
  const r = await ghisReq(env, token, 'POST', '/Doctor/Home/CreateDrugs', p.toString(), { 'X-Requested-With': 'XMLHttpRequest' });
  return r.unauth ? r : { ok: r.status >= 200 && r.status < 300, status: r.status };
}
// WRITE: save the Initial Assessment. Endpoint + `assessment.` field convention VERIFIED from a live capture
// (2026-08-07, POST /Doctor/Home/CreateinitialAssessmentnew — note the lowercase 'i'). GHIS posts the WHOLE
// form at once, so the client reads the form (getAssessmentForm), overlays the doctor's edits, and sends the
// full name->value map in body.fields; we normalise to the assessment. namespace + attach ids + CSRF. New = docId 0.
// Extract EVERY posted field from the live GHIS form HTML (hidden incl. the pre-allocated
// Initial_Assessment_doc_id + __RequestVerificationToken, text/number inputs, the CHECKED radio of each
// group, textareas, and the SELECTED option of each select). This is the whole model GHIS binds — a
// partial post (or doc_id 0) is silently not persisted.
function extractAssessmentForm(html) {
  html = String(html || '');
  const out = {}; let m;
  const inputRe = /<input\b[^>]*>/gi;
  while ((m = inputRe.exec(html))) {
    const tag = m[0];
    const name = (tag.match(/\bname\s*=\s*["']([^"']+)["']/i) || [])[1]; if (!name) continue;
    const type = ((tag.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1] || 'text').toLowerCase();
    if (['submit', 'button', 'image', 'reset', 'file'].indexOf(type) >= 0) continue;
    const val = (tag.match(/\bvalue\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
    if (type === 'radio' || type === 'checkbox') { if (/\bchecked\b/i.test(tag)) out[name] = val; continue; }
    // ASP.NET renders each checkbox as <input checkbox value=true> + a trailing <input hidden value=false>
    // of the SAME name. Never let that hidden 'false' clobber a checked box we already recorded as 'true'.
    if (type === 'hidden' && out[name] !== undefined) continue;
    out[name] = val;
  }
  let ta; const taRe = /<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi;
  while ((ta = taRe.exec(html))) { const n = (ta[1].match(/\bname\s*=\s*["']([^"']+)["']/i) || [])[1]; if (n) out[n] = htmlToText(ta[2]); }
  let se; const selRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
  while ((se = selRe.exec(html))) {
    const n = (se[1].match(/\bname\s*=\s*["']([^"']+)["']/i) || [])[1]; if (!n) continue;
    let om, sel = ''; const optRe = /<option\b([^>]*)>[\s\S]*?<\/option>/gi;
    while ((om = optRe.exec(se[2]))) { if (/\bselected\b/i.test(om[1])) { sel = (om[1].match(/\bvalue\s*=\s*["']([^"']*)["']/i) || [])[1] || ''; break; } }
    out[n] = sel;
  }
  return out;
}
/* Append `add` to the existing field value `cur` instead of replacing it.
 * Exported and pure so the rule can be tested directly - this is the one function standing between
 * a surgical note and a doctor's overwritten management plan.
 *  - empty `add`      -> leave the field exactly as it was (never blank a field by "appending" nothing)
 *  - empty `cur`      -> the note becomes the value
 *  - already present  -> unchanged, so a double-tap or a retry cannot write the note twice
 * Separated by a blank line so the note reads as its own block in the GHIS textarea. */
export function appendText(cur, add) {
  const a = add == null ? '' : String(add);
  const c = cur == null ? '' : String(cur);
  if (!a) return c;
  if (c.indexOf(a) !== -1) return c;
  return c ? (c.replace(/\s+$/, '') + '\n\n' + a) : a;
}

/* ── ward (in-patient) episode resolution ─────────────────────────────────────
 *
 * An ADMITTED patient has an Initial assessment exactly like an out-patient does — the ward
 * worklist row (Visit ID IPMR…) opens the same Chief complaints / Present history / Past history
 * form (owner screen recording, 2026-08-26, General surgery ward2). saveAssessment's recovery path
 * only ever consulted the OPD list, so an in-patient was never found and the write died at
 * doc_id 0, which reads as "this patient has no assessment" when in fact we simply never looked
 * where theirs lives.
 *
 * These two are PURE and exported so the field-name tolerance is tested without a GHIS session:
 * the IP and OPD tables come straight from GHIS's own JSON and do not agree on casing, so nothing
 * here may assume a single spelling. */
const WARD_MR_KEYS = ['patientId', 'PatientId', 'PatientID', 'MRNo', 'MRNumber', 'PatientMRNo', 'UHID', 'uhid', 'mrn'];
const WARD_EPI_KEYS = ['episodeId', 'episode_id', 'EpisodeId', 'Episode_Id', 'VisitId', 'visitId', 'VisitID', 'VisitNo', 'IPNo', 'ip_no', 'AdmissionNo', 'encounterId'];
const wardPick = (o, keys) => { for (const k of keys) { const v = o && o[k]; if (v != null && String(v).trim() !== '') return String(v).trim(); } return ''; };

export function findWardRow(rows, mr) {
  const want = String(mr || '').trim().toUpperCase();
  if (!want || !Array.isArray(rows)) return null;
  return rows.filter((r) => wardPick(r, WARD_MR_KEYS).toUpperCase() === want)[0] || null;
}

/* Every DISTINCT identifier on the row, most-likely first. One of them is the recordNo the
 * activation wants; finding out which is not worth another deploy, and each is one cheap request
 * on a path that has already failed. */
export function ipEpisodeCandidates(row) {
  const out = [], seen = new Set();
  for (const k of WARD_EPI_KEYS) {
    const v = wardPick(row, [k]);
    if (v && !seen.has(v)) { seen.add(v); out.push(['ip:' + k, v]); }
  }
  return out;
}

export async function saveAssessment(env, token, body) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  body = body || {};
  const mr = String(body.patientId || '');
  /* Activate, then CHECK — do not assume. The caller's episodeId is not trustworthy: the queue sets
   * `episodeId = ghisEpisodeId || visitId`, so a ticket missing the real episode substitutes a visit
   * number that recordNo does not accept. Activation then silently no-ops and the form comes back
   * blank, which is indistinguishable from "no episode at all" — and a resolveEpisode that only fires
   * when the episode is EMPTY never gets a chance to correct it.
   *
   * So: try the caller's value, look at the doc_id we actually got back, and if it is blank try again
   * with the visit GHIS itself reports for this MR. Each attempt is recorded so a failure can say what
   * was tried instead of just "not activated". */
  const attempts = [];
  /* THE COOKIE IS THE WHOLE THING. Searchnew marks the active visit in GHIS's SERVER-SIDE session and
   * hands the context back as a Set-Cookie. ghisReq always sends the STORED login cookie and merely
   * RETURNS setCookie for the caller to merge — so throwing it away meant the very next GET arrived
   * with no active visit and GHIS answered with a blank doc_id-0 form. Every "wrong episode" theory was
   * wrong: MR-OPMR… is the correct recordNo (proved against the live server — Searchnew returns the
   * patient page for it), the activation simply never carried into the read. getDemographics works only
   * because it keeps its own jar across calls. */
  let cookie = s.cookie;
  /* SECOND UNTESTED HYPOTHESIS, checked in the same pass: GetInitialAssessmentnew/?id=<MR> may be the
   * wrong key. GHIS keys much of this flow by VISIT, so a valid MR can legitimately return a fresh
   * blank form. Rather than guess again and cost another deploy, try the MR and then the visit id, and
   * report everything observed — activation status, whether Searchnew set any cookie, the size of each
   * form returned, and which id produced a real doc_id. This is instrumentation I should have added
   * before the first fix, not after the fourth. */
  let epiUsed = '';                                     // the visit we actually activated against
  /* Did that activation actually SUCCEED for the visit we ended up using?
   *
   * This used to be irrelevant, because the POST carried assessment.patient_id and
   * assessment.episode_id and those ids targeted the write. They no longer do (see the payload note
   * below — the live capture shows GHIS's own UI posting both EMPTY), so the session's active visit
   * is now the ONLY thing deciding which chart a create lands in. An activation that quietly did
   * not take would mean writing into whichever visit happened to be active from a previous
   * request — a cross-patient write. So it is recorded, and required before a create. */
  let epiActivated = false;
  let confirmedEpi = '';                                // the FIRST visit GHIS confirmed: the caller's own, when it opens
  const activateAndLoad = async (epi, how) => {
    if (mr && epi) {
      epiUsed = epi;
      epiActivated = false;
      try {
        const a = await ghisReq(env, token, 'POST', '/Doctor/Home/Searchnew', '__RequestVerificationToken=' + encodeURIComponent(s.csrf || '') + '&recordNo=' + encodeURIComponent(mr + '-' + epi), { 'X-Requested-With': 'XMLHttpRequest', 'Referer': GHIS + '/Doctor/home', 'Cookie': cookie });
        const sc = (a && a.setCookie) || [];
        if (sc.length) cookie = mergeCookies(cookie, sc);
        /* HTTP 200 PROVES NOTHING. Measured against the live server on 2026-08-26: an
         * unauthenticated session and a working one BOTH answered 200 to this POST — the first
         * returning a redirect stub, the second the patient's page. Gating a create on the status
         * alone was therefore a guard that could not fail, which is worse than none now that the
         * posted ids no longer target the record.
         *
         * What DOES separate them is the body: a real activation returns that patient's page and
         * echoes their MR (13 occurrences for MR00000001-IPMR000000001, 0 in the failed case).
         * Cheap, already in hand, and it confirms the identity rather than the transport.
         * The body is never logged — only whether it referenced the MR we asked for. */
        const echoed = pageNamesPatient(a && a.body, mr);
        epiActivated = !!(a && a.status >= 200 && a.status < 300 && echoed);
        if (epiActivated && !confirmedEpi) confirmedEpi = epi;
        attempts.push(how + ':act' + ((a && a.status) || '?') + ':ck' + sc.length + (echoed ? ':mr-ok' : ':mr-absent'));
      } catch (e) { attempts.push(how + ':act-threw'); }
    } else { epiActivated = false; attempts.push(how + ':no-epi'); }
    let last = null;
    const ids = epi && epi !== mr ? [['mr', mr], ['visit', epi]] : [['mr', mr]];
    for (let i = 0; i < ids.length; i++) {
      const r = await ghisReq(env, token, 'GET', '/Doctor/Home/GetInitialAssessmentnew/?id=' + encodeURIComponent(ids[i][1]), null, { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': cookie });
      if (r.unauth) return { unauth: true };
      if (r.setCookie && r.setCookie.length) cookie = mergeCookies(cookie, r.setCookie);   // antiforgery for the POST
      const form = extractAssessmentForm(r.body || '');
      const doc = form['assessment.Initial_Assessment_doc_id'];
      const live = !(doc == null || String(doc) === '' || String(doc) === '0');
      attempts.push('id:' + ids[i][0] + '=' + (live ? 'ok' : 'blank') + ':len' + Math.round(String(r.body || '').length / 100));
      last = { form: form, live: live, gr: r };
      if (live) return last;
    }
    return last || { form: {}, live: false, gr: null };
  };

  let got = await activateAndLoad(String(body.episodeId || ''), 'caller');
  if (got.unauth) return got;
  if (!got.live) {
    /* Try EVERY identifier GHIS gives us for this patient's visit, not one guess. The OPD row carries
     * an episode AND an OP/visit number and only one of them is the episode recordNo wants — and which
     * is which varies with the table. Trying both costs one extra request on a path that is already
     * failing, and removes a whole round of guessing. */
    const tried = new Set([String(body.episodeId || '')]);
    const tryCands = async (cands) => {
      for (let i = 0; i < cands.length && !got.live; i++) {
        const v = String(cands[i][1] || '');
        if (!v || tried.has(v)) continue;                      // already tried, or nothing to try
        tried.add(v);
        const retry = await activateAndLoad(v, cands[i][0]);
        if (retry.unauth) return retry;
        if (retry.live) got = retry;
      }
      return null;
    };

    const cands = [];
    try {
      const rows = await getOpdPatients(env, token, '', false, '');
      if (Array.isArray(rows)) {
        const want = mr.trim().toUpperCase();
        const row = rows.filter((r) => String((r || {}).patientId || '').trim().toUpperCase() === want)[0];
        if (row) { cands.push(['epi', row.episodeId], ['visit', row.visitId]); }
        else attempts.push('opdlist:no-row(' + rows.length + ')');
      } else attempts.push('opdlist:unavailable');
    } catch (e) { attempts.push('opdlist:error'); }
    const uOpd = await tryCands(cands);
    if (uOpd) return uOpd;

    /* ADMITTED PATIENTS. Everything above only ever consulted the OPD list, so an IN-PATIENT was
     * never found and the write died at doc_id 0 — which read as "this patient has no assessment".
     * They do: the ward worklist row (Visit ID IPMR…) opens a full Initial assessment with Chief
     * complaints / Present history / Past history, exactly like an out-patient (owner screen
     * recording, 2026-08-26, General surgery ward2). GetIPWL is the same ward roster Ward Sync
     * already syncs, so this adds no new endpoint and no new auth.
     *
     * Field names come straight from GHIS's own JSON and differ in casing between the IP and OPD
     * tables, so both the MR and the episode are read tolerantly rather than assumed. */
    if (!got.live) {
      let ip = [];
      try {
        const rows = await getPatients(env, token);
        if (Array.isArray(rows)) {
          const row = findWardRow(rows, mr);
          if (row) {
            ip = ipEpisodeCandidates(row);
            if (!ip.length) attempts.push('iplist:row-no-episode');
          } else attempts.push('iplist:no-row(' + rows.length + ')');
        } else attempts.push('iplist:unavailable');
      } catch (e) { attempts.push('iplist:error'); }
      const uIp = await tryCands(ip);
      if (uIp) return uIp;
    }
  }
  const all = got.form || {};
  // SAFETY (GHIS keys the assessment form by DOCTOR token, not patient — a stale/interleaved request
  // can return a DIFFERENT patient's form, and a failed visit-activation returns a blank doc_id 0 form):
  //  (a) if the form carries a patient_id, it MUST match the one we're saving — else abort (never overlay
  //      one patient's edits onto another's chart);
  //  (b) refuse to POST a blank/unactivated record (doc_id 0 + no client fallback) — that silently
  //      creates a duplicate/blank instead of updating the real one, while the app shows "Saved".
  const formPid = all['assessment.patient_id'];
  if (formPid && mr && String(formPid) !== String(mr)) {
    return { ok: false, status: 409, resp: 'patient_mismatch: loaded form for ' + formPid + ', expected ' + mr + ' — save aborted' };
  }
  const formDoc = all['assessment.Initial_Assessment_doc_id'];
  const clientDoc = (body.docId != null && String(body.docId) !== '' && String(body.docId) !== '0') ? String(body.docId) : '';
  /* doc_id 0 means TWO different things, and conflating them is what broke Save to GHIS.
   *
   *   (a) "this visit has no assessment yet"  -> 0 is CORRECT. This file's own header says so:
   *       "New = docId 0". GHIS's own form creates the first assessment for a visit by posting the
   *       whole model with doc_id 0.
   *       CORRECTION (live capture, 2026-08-26 — docs/ghis/captured-initial-assessment-write.md):
   *       the real UI posts assessment.patient_id and assessment.episode_id EMPTY. This comment
   *       previously claimed the opposite ("with patient_id + episode_id set is exactly how GHIS's
   *       own form creates" one) and that was simply wrong. GHIS resolves the target from the
   *       ACTIVE VISIT in its server-side session — the thing clicking a patient sets, and the
   *       thing Searchnew is our stand-in for — not from the posted ids. We still send them (as a
   *       fallback only, when the form omitted them) because no evidence yet says GHIS rejects
   *       them, and changing a live-chart write on one capture is not worth the risk; but
   *       ACTIVATION, not the body, is what makes a write land on the right patient.
   *   (b) "the visit never activated"         -> 0 is an ORPHAN risk, which is what the guard is for.
   *
   * The guard refused BOTH since 2026-08-13, so the first-ever save for any visit was blocked — the
   * regression behind "it used to work". Told apart by whether we have a real patient AND visit to
   * attach the new record to: with both, this is a create, not an orphan. With neither, still refused.
   * A record id from the client does NOT stand in for an opened visit (it used to, and the form's "0"
   * was then posted anyway: a new record on whatever visit was open).
   *
   * Proven against the live server: the form comes back fully rendered (175KB, 113 fields) with
   * patient_id "" and doc_id 0, and Searchnew returns 200 setting no cookies — i.e. GHIS is handing us
   * a blank NEW assessment form, not a failed activation. */
  /* Every write needs a CONFIRMED visit now, not merely an episode we could name. The posted ids
   * no longer target the record (they are sent exactly as the form gave them, which for a new
   * assessment is empty, matching GHIS's own UI), so "we know the episode" is no longer evidence
   * that the write will land on it. Two things are: a Searchnew that answered with this patient's
   * page, or a saved record that itself names this patient. */
  const formEmpty = formDoc == null || String(formDoc) === '' || String(formDoc) === '0';
  /* The search above may have moved the session on to another candidate visit. A blank form belongs to
   * the visit that was confirmed first, so go back to it before writing. */
  if (formEmpty && confirmedEpi && (epiUsed !== confirmedEpi || !epiActivated)) {
    const v = await openVisit(env, token, s, mr, confirmedEpi, cookie);
    if (v.unauth) return { unauth: true };
    epiActivated = v.ok; epiUsed = confirmedEpi; cookie = v.cookie;
  }
  if (!(mr && epiUsed && epiActivated) && (formEmpty || !formPid)) {
    // Carry WHAT WAS TRIED. "not activated" alone cost two round-trips of guessing; this says whether
    // the caller's episode was absent or simply rejected, and whether GHIS's own OPD list had a row.
    return { ok: false, status: 409, resp: 'no_active_assessment: form doc_id is 0 (visit not activated) — refusing to write a blank/duplicate [tried ' + (attempts.join(' ') || 'none') + ']' };
  }
  /* The form is blank but the app loaded a saved record earlier: its current text is not in hand, so
   * appending here would replace that text with the note alone. */
  if (formEmpty && clientDoc && Object.keys(body.appendFields || {}).length) {
    return { ok: false, status: 409, resp: 'no_active_assessment: the saved assessment could not be read - refusing to append to it' };
  }
  const fields = body.fields || {};
  Object.keys(fields).forEach(function (k) {
    const name = /^(assessment|val)\./.test(k) ? k : ('assessment.' + k);
    all[name] = fields[k] == null ? '' : String(fields[k]);   // overlay the form's exact state, blanks included
                                                              // (a blank field is an intentional clear — supported by design)
  });
  /* APPEND (as opposed to the overlay above): add text to what is ALREADY in a field instead of
   * replacing it. Used by the SURGX surgical-note write, where replacing management_plan would
   * silently destroy whatever the treating doctor had written there — a plain overlay is safe for
   * OPD because that form IS the doctor's own editor and shows them the current value first, but a
   * note posted from another module never sees it. The current value comes from the same
   * authoritative GET above, so we append to the live record, not to a stale client copy.
   * Idempotence: if the exact block is already present we do not add it twice (double-tap, retry). */
  const appendFields = body.appendFields || {};
  Object.keys(appendFields).forEach(function (k) {
    const name = /^(assessment|val)\./.test(k) ? k : ('assessment.' + k);
    all[name] = appendText(all[name], appendFields[k]);
  });
  // The GET form is authoritative for the ids + antiforgery token — the doctor only edits clinical
  // fields. Use client-supplied ids ONLY as a fallback when the form omitted them: overriding the
  // form's real episode/doc id with a stale client value makes GHIS reject the post ("Unable to process").
  // GHIS writes "no record" as "0", which is truthy: treating it as an id is how a known record was
  // posted as new.
  if (formEmpty && clientDoc) all['assessment.Initial_Assessment_doc_id'] = clientDoc;
  /* PAYLOAD: send the ids exactly as the form gave them — which for a new assessment means EMPTY.
   *
   * This file used to fill assessment.patient_id and assessment.episode_id in whenever the form
   * omitted them, on the stated belief that "posting the full model with patient_id + episode_id
   * set is exactly how GHIS's own form creates the first assessment for a visit". A live capture
   * on 2026-08-26 (docs/ghis/captured-initial-assessment-write.md) shows that is not true: the real
   * UI posts
   *     assessment.Initial_Assessment_doc_id=0
   *     assessment.episode_id=
   *     assessment.patient_id=
   * and GHIS answers 200. It resolves the target from the ACTIVE VISIT in its server-side session —
   * the thing clicking a patient sets, and the thing Searchnew is our stand-in for.
   *
   * So every create we sent deviated from the one payload known to work. Matching it exactly
   * removes that whole class of doubt; what it costs is that the ids are no longer a backstop, so
   * the confirmed-visit requirement above is now load-bearing rather than
   * belt-and-braces. An UPDATE is unaffected: the form supplies the real ids and we pass them
   * through untouched, exactly as before. */
  if (!all['assessment.patient_id']) all['assessment.patient_id'] = '';
  if (!all['assessment.episode_id']) all['assessment.episode_id'] = '';
  if (!all['__RequestVerificationToken'] && s.csrf) all['__RequestVerificationToken'] = s.csrf;   // form token preferred; session as fallback
  const p = new URLSearchParams();
  Object.keys(all).forEach(function (name) { if (all[name] !== undefined) p.set(name, all[name]); });
  // The form's __RequestVerificationToken is paired with the .AspNetCore.Antiforgery cookie GHIS set on
  // THIS GET. Our login-time session cookie lacks it, so send the merged cookie on the POST — else GHIS
  // fails antiforgery and silently discards the save (200 "Unable to process").
  // `cookie` already carries the activation context AND the antiforgery cookie from the form GET.
  // (This read `gr.setCookie` after the activate-then-check refactor removed `gr` — a ReferenceError
  // waiting for the first save that got past the guard above.)
  const postCookie = cookie;
  const r = await ghisReq(env, token, 'POST', '/Doctor/Home/CreateinitialAssessmentnew', p.toString(), { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': postCookie });
  // GHIS returns a PLAIN STRING at HTTP 200: "Successfully submitted" / "Successfully updated" on
  // success, else "Unable to process your request !". Key on the success string (the old error-keyword
  // check let "Unable to process" pass as success, so the app falsely reported "saved").
  const rb = String(r.body || '');
  const ok = /successfully\s+(submitted|updated)/i.test(rb);
  // Say whether this CREATED the visit's first assessment or updated an existing one — the two were
  // indistinguishable, which is how a blocked create looked like a broken save.
  const mode = !formEmpty || clientDoc ? 'update' : 'create';
  return r.unauth ? r : { ok: ok, mode: mode, status: r.status, resp: rb.slice(0, 200) + (ok ? '' : ' [tried ' + attempts.join(' ') + ']') };
}

/* AUTHORISE (GHIS calls it "sign off"). The Initial Assessment form ends with Update and Authorize;
 * Authorize is what promotes the saved note into Clinical notes. Read straight off the live page
 * rather than guessed — the button is
 *     <button name="ButtonType" value="true" onclick="signOff1('20015')">Authorize</button>
 * and signOff1 posts:
 *     url: "./Home/signoffinitialAssessmentnew", data: { __RequestVerificationToken, id: <doc_id> }
 *     success when the body is "Successfully signed off"
 *
 * It acts on a SAVED record, so the doc id must be real: authorising doc_id 0 would sign off nothing.
 * The visit is activated first and the cookie threaded through, exactly as the save does, because the
 * form GET is where the matching antiforgery token comes from. */
export async function authorizeAssessment(env, token, body) {
  const s = await getSession(env, token); if (!s) return { unauth: true };
  body = body || {};
  const mr = String(body.patientId || ''), epi = String(body.episodeId || '');
  let cookie = s.cookie;
  if (mr && epi) {
    try {
      const a = await ghisReq(env, token, 'POST', '/Doctor/Home/Searchnew', '__RequestVerificationToken=' + encodeURIComponent(s.csrf || '') + '&recordNo=' + encodeURIComponent(mr + '-' + epi), { 'X-Requested-With': 'XMLHttpRequest', 'Referer': GHIS + '/Doctor/home', 'Cookie': cookie });
      if (a && a.setCookie && a.setCookie.length) cookie = mergeCookies(cookie, a.setCookie);
    } catch (e) {}
  }
  const gr = await ghisReq(env, token, 'GET', '/Doctor/Home/GetInitialAssessmentnew/?id=' + encodeURIComponent(mr), null, { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': cookie });
  if (gr.unauth) return gr;
  if (gr.setCookie && gr.setCookie.length) cookie = mergeCookies(cookie, gr.setCookie);
  const form = extractAssessmentForm(gr.body || '');
  const formPid = form['assessment.patient_id'];
  if (formPid && mr && String(formPid) !== String(mr)) {
    return { ok: false, status: 409, resp: 'patient_mismatch: loaded form for ' + formPid + ', expected ' + mr + ' — authorise aborted' };
  }
  const formDoc = form['assessment.Initial_Assessment_doc_id'];
  const docId = (formDoc && String(formDoc) !== '0') ? String(formDoc)
    : ((body.docId != null && String(body.docId) !== '' && String(body.docId) !== '0') ? String(body.docId) : '');
  if (!docId) return { ok: false, status: 409, resp: 'no_saved_assessment: save the assessment before authorising' };
  const csrf = form['__RequestVerificationToken'] || s.csrf || '';
  const r = await ghisReq(env, token, 'POST', '/Doctor/Home/signoffinitialAssessmentnew',
    '__RequestVerificationToken=' + encodeURIComponent(csrf) + '&id=' + encodeURIComponent(docId),
    { 'X-Requested-With': 'XMLHttpRequest', 'Referer': GHIS + '/Doctor/home', 'Cookie': cookie });
  if (r.unauth) return r;
  const rb = String(r.body || '');
  const ok = /successfully\s+signed\s*off/i.test(rb);
  return { ok: ok, docId: docId, status: r.status, resp: rb.slice(0, 200) };
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
// The GHIS session token grants live patient PHI — accept it ONLY from headers, never the ?token= query
// string (which would leak it into edge/proxy access logs, browser history, and Referer). The client always
// sends it as `Authorization: Bearer`, so dropping the query fallback changes no legitimate behaviour.
const bearer = (req /*, url */) => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('X-Ghis-Token') || '';

// ── entry ────────────────────────────────────────────────────────────────────
export async function onRequest(context) {
  const { request, env, params } = context;
  const seg = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');
  const url = new URL(request.url);
  const q = url.searchParams;
  const token = bearer(request, url);
  try {
    if (!env.GHIS_KV) return json({ error: 'internal_error' }, 500);

    // ---- login ----
    if (seg === 'login' && request.method === 'POST') {
      // NO PRO GATE (owner decision O1, 2026-09-14): Ward Sync is the doctor's hospital workplace, and the
      // hospital's own credentials checked below are the entitlement. Hospital staff never meet the
      // personal Pro paywall inside their hospital workplace, before or after the launch promo ends.
      const body = await request.json().catch(() => ({}));
      if (!body.userId || !body.password) return json({ error: 'missing_credentials' }, 400);
      let sess;
      try { sess = await loginGhis(String(body.userId), String(body.password)); }
      catch (e) {
        const code = e.code === 'bad_credentials' ? 'bad_credentials' : 'login_failed';
        await ghisLoginAudit(env, request, 'login', body.userId, false, code);
        return json({ error: code }, 401);
      }
      const t = randToken();
      await sessPut(env, t, { ...sess, userId: String(body.userId), ts: Date.now() });
      await ghisLoginAudit(env, request, 'login', body.userId, true, 'ok');
      // NOTE: we intentionally do NOT persist credentials (no "remember" store) — the
      // password never leaves this request. Sessions are token-only; on GHIS timeout the
      // doctor logs in again. `body.remember` is accepted but ignored for compatibility.
      return json({ token: t, userId: String(body.userId), doctorName: (sess && sess.doctorName) || '' });
    }

    // ---- STAFF login (OPD staff platform) : GHIS employee-id + password, NO StewardMD Pro required ----
    // Staff (nurse/reception/supervisor) operate the OPD queue from opd.stewardmd.in without a StewardMD
    // account. GHIS is the identity provider (their real hospital credentials); the queue router derives
    // their ROLE from the owner-managed q_staff mapping (least-privilege viewer if unmapped). Gated by
    // env QUEUE_STAFF_ENABLED so it is inert until the owner turns the platform on.
    if (seg === 'staff-login' && request.method === 'POST') {
      if (env.QUEUE_STAFF_ENABLED !== '1') return json({ error: 'staff_disabled' }, 404);
      const body = await request.json().catch(() => ({}));
      if (!body.userId || !body.password) return json({ error: 'missing_credentials' }, 400);
      let sess;
      try { sess = await loginGhis(String(body.userId), String(body.password)); }
      catch (e) {
        const code = e.code === 'bad_credentials' ? 'bad_credentials' : 'login_failed';
        await ghisLoginAudit(env, request, 'staff-login', body.userId, false, code);
        return json({ error: code }, 401);
      }
      const t = randToken();
      await sessPut(env, t, { ...sess, userId: String(body.userId), staff: true, ts: Date.now() });
      await ghisLoginAudit(env, request, 'staff-login', body.userId, true, 'ok');
      return json({ token: t, userId: String(body.userId), doctorName: (sess && sess.doctorName) || '' });
    }

    // ---- silent session refresh (Lab Watch 24/7 users only) ----
    // When the client's short-lived GHIS session times out, re-mint one WITHOUT re-prompting — but
    // ONLY from the encrypted creds the doctor already CONSENTED to store for 24/7 background alerts
    // (getCred, keyed by verified Firebase identity). No stored creds → 404 → the client shows login.
    if (seg === 'refresh' && request.method === 'POST') {
      const who = await identify(request, env);
      if (!who) return json({ error: 'auth_required' }, 401);
      let cred = null;
      try { cred = await getCred(env, who); } catch (e) { cred = null; }
      if (!cred || !cred.userId || !cred.password) return json({ error: 'no_stored_creds' }, 404);
      let sess;
      try { sess = await loginGhis(String(cred.userId), String(cred.password)); }
      catch (e) {
        const code = e.code === 'bad_credentials' ? 'bad_credentials' : 'login_failed';
        await ghisLoginAudit(env, request, 'refresh', cred.userId, false, code);
        return json({ error: code }, 401);
      }
      const t = randToken();
      await sessPut(env, t, { ...sess, userId: String(cred.userId), ts: Date.now() });
      await ghisLoginAudit(env, request, 'refresh', cred.userId, true, 'ok');
      return json({ token: t, userId: String(cred.userId), refreshed: true });
    }

    // ---- logout ----
    if (seg === 'logout' && request.method === 'POST') {
      if (!token) return json({ error: 'unauthorized' }, 401); /* pentest L: no unauthenticated ok */
      await env.GHIS_KV.delete('sess:' + token); await env.GHIS_KV.delete('cred:' + token);
      return json({ ok: true });
    }

    // ---- everything else needs a valid token ----
    const unauth = (r) => r && r.unauth;
    if (seg === 'status')          { if (!token) return json({ error: 'unauthorized' }, 401); const s = await getSession(env, token); if (!s) return json({ error: 'unauthorized' }, 401); return json({ connected: true, userId: s.userId }); }
    if (seg === 'patients')        { const r = await getPatients(env, token);        return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'opd-patients')    { const dbg = q.get('raw') === '1' && (await ownerOK(request, env)); const r = await getOpdPatients(env, token, q.get('sdate') || '', dbg, q.get('cb') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : (dbg ? json(r) : json({ rows: r })); }
    if (seg === 'demographics')    { const r = await getDemographics(env, token, q.get('patientId') || '', q.get('recordNo') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'lab')             { const r = await getLabOrders(env, token, q.get('patientId') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'lab-detail')      { const r = await getLabDetail(env, token, q.get('renderId') || '', q.get('episodeId') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'radiology')       { const r = await getRadiologyOrders(env, token, q.get('patientId') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'radiology-report'){ const r = await getRadiologyReport(env, token, q.get('resultid') || '', q.get('type') || 'manual'); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'medications')     { const r = await getMedications(env, token, q.get('patientId') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'profile')         { const r = await getOpdProfile(env, token, q.get('patientId') || '', q.get('recordNo') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }

    // ---- OPD write-back: safe search/read GETs (NOT gated) ----
    if (seg === 'inv-search')      { const r = await getInvSearch(env, token, q.get('q') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'drug-search')     { const r = await getDrugSearch(env, token, q.get('q') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'assessment')      { const r = await getAssessmentForm(env, token, q.get('patientId') || '', q.get('episodeId') || '', q.get('dbg') || ''); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }
    if (seg === 'history')         { const r = await getOpdHistory(env, token, q.get('patientId') || '', q.get('visitId') || '', q.get('episodeId') || '', q.get('dbg') === '1'); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r); }

    // ---- OPD write-back: WRITES (P2/P3/P4). Gate FIRST: inert (501, nothing hits GHIS) until QUEUE_EMR_WRITE=1 ----
    const writeGate = () => json({ error: 'feature_disabled' }, 501);
    if (seg === 'inv-order' && request.method === 'POST') {
      if (!emrWriteEnabled(env)) return writeGate();
      const r = await orderInvestigation(env, token, await request.json().catch(() => ({}))); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r);
    }
    if (seg === 'prescribe' && request.method === 'POST') {
      // SAFETY HARD-BLOCK: the CreateDrugs payload is NOT captured/verified, so prescribing stays inert even when
      // QUEUE_EMR_WRITE=1 (a wrong field could mis-prescribe a drug). Owner sets QUEUE_EMR_PRESCRIBE_OK=1 ONLY after
      // the real CreateDrugs request is captured and prescribe()'s field names are verified.
      if (env.QUEUE_EMR_PRESCRIBE_OK !== '1') return json({ error: 'feature_disabled' }, 501);
      if (!emrWriteEnabled(env)) return writeGate();
      const r = await prescribe(env, token, await request.json().catch(() => ({}))); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r);
    }
    // Authorise = GHIS "sign off": promotes the SAVED assessment into Clinical notes. Same write gate
    // as the save, since it is a clinical record action.
    if (seg === 'assessment-authorize' && request.method === 'POST') {
      if (!emrWriteEnabled(env)) return writeGate();
      const r = await authorizeAssessment(env, token, await request.json().catch(() => ({})));
      return unauth(r) ? json({ error: 'login_required' }, 401) : json(r);
    }
    if (seg === 'assessment-save' && request.method === 'POST') {
      if (!emrWriteEnabled(env)) return writeGate();
      const r = await saveAssessment(env, token, await request.json().catch(() => ({}))); return unauth(r) ? json({ error: 'login_required' }, 401) : json(r);
    }
    /* SURGX surgical note -> hospital record, over the SAME verified transport as the OPD write.
     *
     * GHIS has no separate operative-note form that we have captured, so rather than invent an
     * endpoint this APPENDS the note to the Initial Assessment's "Management plan"
     * (assessment.management_plan) - a real, captured, doctor-authored free-text field on the
     * patient's own visit. Everything that makes assessment-save safe applies unchanged, because
     * it IS assessment-save: visit activation, re-serialising the live form for the authoritative
     * doc_id, the patient_id mismatch abort, and the doc_id 0 refusal.
     *
     * APPEND, never overlay. The OPD form may legitimately overwrite management_plan because the
     * doctor is looking at its current contents; a note posted from SURGX is not, so replacing it
     * would silently destroy the treating doctor's plan. saveAssessment's appendFields adds to
     * the value read from the authoritative GET, and skips if the identical block is already
     * present so a double-tap or retry cannot duplicate it.
     *
     * Still behind QUEUE_EMR_WRITE like every other write into a live record. */
    if (seg === 'surgx-note' && request.method === 'POST') {
      if (!emrWriteEnabled(env)) return writeGate();
      const b = await request.json().catch(() => ({}));
      const text = String(b.text || '').trim();
      if (!text) return json({ error: 'empty_note' }, 400);
      if (!b.patientId) return json({ error: 'no_patient' }, 400);
      const r = await saveAssessment(env, token, {
        patientId: b.patientId,
        episodeId: b.episodeId || '',
        docId: b.docId,
        appendFields: { management_plan: text }
      });
      return unauth(r) ? json({ error: 'login_required' }, 401) : json(r);
    }
    return json({ error: 'not_found' }, 404);
  } catch (e) {
    return json({ error: 'internal_error' }, 500);
  }
}
