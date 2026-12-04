/* StewardMD — native device-token store + dispatcher (APNs iOS + FCM Android).
 * Lives alongside the web-push store (_webpush.js) in the same KV. Web push handles
 * PWA / desktop browsers; this handles the native Capacitor apps where Web Push is
 * unavailable (notably iOS, where Web Push does not work inside a WKWebView).
 *
 * Token record: { token, platform: "ios"|"android"|"watch", uid|null, ts }
 */
import { pushKv } from "./_webpush.js";
import { apnsConfigured, sendApns, apnsWatchBundleId, apnsDefaultEnvName } from "./_apns.js";
import { fcmConfigured, sendFcm } from "./_fcm.js";

const NAT_PREFIX = "push:native:";

export function nativePushEnabled(env) { return !!(pushKv(env) && (apnsConfigured(env) || fcmConfigured(env))); }

export async function tokenId(token) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function saveNativeToken(env, rec) {
  const store = pushKv(env);
  if (!store || !rec || !rec.token || !rec.platform) return false;
  const key = NAT_PREFIX + (await tokenId(rec.token));
  // Device identity, for identification only - it is never consulted when deciding who to send to.
  // Bounded and whitelisted rather than stored as given: this is client-supplied text landing in a
  // store an operator will read, so it is capped and confined to fields with a stated purpose.
  const str = (v, n) => (typeof v === "string" && v ? v.slice(0, n) : null);
  const d = rec.device && typeof rec.device === "object" ? rec.device : {};
  const device = {
    installId: str(d.installId, 64),   // survives app updates, NOT a reinstall - so it names an install
    label: str(d.label, 80),           // human-set name, if the owner ever gives one
    model: str(d.model, 80),           // best-effort from the user agent; iOS does not expose the real model
    osVersion: str(d.osVersion, 40),
    appVersion: str(d.appVersion, 40),
    firstSeen: null,                   // filled below, never overwritten
  };
  // Keep any APNs environment already LEARNED for this token. Re-registering on app launch must not
  // throw away the knowledge that this handset is a sandbox build, or every launch would re-run the
  // discovery and send one doomed push first.
  let apnsEnv = (rec.apnsEnv === "sandbox" || rec.apnsEnv === "production") ? rec.apnsEnv : null;
  let prev = null;
  try { prev = await store.get(key, "json"); } catch (e) {}
  if (!apnsEnv && prev && prev.apnsEnv) apnsEnv = prev.apnsEnv;
  // firstSeen is the registration this token was FIRST stored at, and is never rewritten. `ts` moves
  // on every launch, so on its own it says when the app last started rather than how old the
  // registration is - which is the question anybody deciding what to prune is actually asking.
  device.firstSeen = (prev && prev.device && prev.device.firstSeen) || new Date().toISOString();
  // A label the owner set once must survive a re-registration that does not carry one.
  if (!device.label && prev && prev.device && prev.device.label) device.label = prev.device.label;

  await store.put(key,
    JSON.stringify({ token: rec.token, platform: rec.platform, uid: rec.uid || null, workspaces: Array.isArray(rec.workspaces) ? rec.workspaces : [], apnsEnv, device, ts: Date.now() }));
  return true;
}
export async function deleteNativeToken(env, token) {
  const store = pushKv(env);
  if (!store || !token) return;
  await store.delete(NAT_PREFIX + (await tokenId(token)));
}
export async function listNativeTokens(env) {
  const store = pushKv(env);
  if (!store || !store.list) return [];
  const out = []; let cursor;
  do {
    const r = await store.list({ prefix: NAT_PREFIX, cursor });
    for (const k of r.keys) { const v = await store.get(k.name, "json"); if (v && v.token) out.push({ key: k.name, ...v }); }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out;
}

/* Sends to one APNs token in the environment that token actually belongs to.
 *
 * WHY THIS EXISTS. A device token is only valid against the environment its BUILD was signed for.
 * APNS_ENV picks one host for the whole deployment, which is correct for the shipped app and wrong
 * for any development or TestFlight-debug handset registered against the same deployment. Those got
 * BadDeviceToken and were PRUNED, so the device silently stopped receiving anything and the symptom
 * looked like a broken push system rather than a build-environment mismatch.
 *
 * The deployment default is UNCHANGED and is tried first, so nothing about production sending moves:
 * a normal App Store token succeeds on the first attempt exactly as before. Only a token Apple has
 * explicitly rejected as not-valid-here triggers one retry against the other host, and a token that
 * succeeds there has its environment REMEMBERED, so it costs one wasted push per device, once.
 *
 * A 410 Unregistered still prunes immediately: that means the app was uninstalled, which is true on
 * both hosts and is not an environment question. */
async function sendApnsResolvingEnv(env, store, t, msg, topic) {
  const preferred = t.apnsEnv || apnsDefaultEnvName(env);
  let r = await sendApns(env, t.token, msg, topic, preferred);
  if (r && r.ok) return r;
  if (!r || !r.wrongEnvironment) return r;   // a real failure, or already dead: leave it alone

  const other = preferred === "sandbox" ? "production" : "sandbox";
  const r2 = await sendApns(env, t.token, msg, topic, other);
  if (r2 && r2.ok) {
    // Learned. Persist it so this device never pays the wasted first attempt again.
    try { await store.put(t.key, JSON.stringify({ ...t, key: undefined, apnsEnv: other, ts: t.ts || Date.now() })); } catch (e) {}
    return r2;
  }
  // Rejected by BOTH hosts. Now, and only now, is the token genuinely dead.
  if (r2 && (r2.wrongEnvironment || r2.prune)) return { ...r2, prune: true };
  return r2 || r;
}

/* Fan a single alert out to every stored native token. Prunes dead tokens.
 * msg = { title, body, url, tag }. opts.uid targets one user's devices; opts.workspace
 * targets subscribers of that workspace (legacy tokens with no workspaces = all);
 * opts.platform restricts to one platform ("ios"|"watch"|"android"). */
export async function sendNativeToAll(env, msg, opts) {
  if (!nativePushEnabled(env)) return { sent: 0, total: 0, disabled: true };
  let toks = await listNativeTokens(env);
  if (opts && opts.uid) toks = toks.filter((t) => t.uid === opts.uid);
  if (opts && opts.workspace) toks = toks.filter((t) => !t.workspaces || !t.workspaces.length || t.workspaces.indexOf(opts.workspace) >= 0);
  if (opts && opts.platform) toks = toks.filter((t) => t.platform === opts.platform);
  if (opts && typeof opts.filter === "function") toks = toks.filter(opts.filter);   // e.g. the weekly updates cap
  return sendNativeToTokens(env, toks, msg);
}

/* The stored token records for these token ids, read one key each: no list, no scan. A token pruned
 * since it was bound is simply absent. Used by the WardSynQ device directory (S3 P0). */
export async function nativeTokensById(env, ids) {
  const store = pushKv(env);
  if (!store) return [];
  const out = [];
  for (const id of [...new Set(ids || [])]) {
    let v = null;
    try { v = await store.get(NAT_PREFIX + id, "json"); } catch (e) {}
    if (v && v.token) out.push({ key: NAT_PREFIX + id, ...v });
  }
  return out;
}

/* Sends one message to exactly these token records and prunes the dead ones. The body of
 * sendNativeToAll, split out unchanged so both the account fan-out and the hospital directory use
 * the same sender. */
export async function sendNativeToTokens(env, toks, msg) {
  if (!nativePushEnabled(env)) return { sent: 0, total: (toks || []).length, disabled: true };
  msg = msg || {};
  toks = toks || [];
  const store = pushKv(env);
  let sent = 0;
  await Promise.all(toks.map(async (t) => {
    try {
      let r;
      if (t.platform === "ios" || t.platform === "watch") {
        if (!apnsConfigured(env)) return;
        const topic = t.platform === "watch" ? apnsWatchBundleId(env) : undefined;
        r = await sendApnsResolvingEnv(env, store, t, msg, topic);
      }
      else if (t.platform === "android") { if (!fcmConfigured(env)) return; r = await sendFcm(env, t.token, msg); }
      else return;
      if (r && r.ok) sent++;
      else if (r && r.prune) await store.delete(t.key);
    } catch (e) { /* skip this token */ }
  }));
  return { sent, total: toks.length };
}
