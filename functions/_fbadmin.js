/* StewardMD — Firebase Admin (service-account) helpers (shared).
 * Mints an OAuth2 access token from FIREBASE_SERVICE_ACCOUNT via Web Crypto and sets
 * Firebase custom claims through the Identity Toolkit REST API. Used by
 * functions/api/verify-doctor.js and functions/api/verifications to grant verified:true.
 */
const FB_PROJECT_DEFAULT = "stewardmd-498ec";

const b64ToBytes    = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const bytesToB64Url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const strToB64Url   = (s) => bytesToB64Url(new TextEncoder().encode(s));

/* One cached token PER SCOPE (owner screenshot, 2026-10-10: User control "fs_get 403" and "Failed: fs_commit
 * (403) Request had insufficient authentication scopes"). The cache used to be a single slot, so whichever
 * scope was minted first in an isolate (identitytoolkit, e.g. the account lookup) was handed back to the
 * next caller asking for `datastore`, and every Firestore read and write after it was refused. */
const _saToks = new Map();
export async function serviceAccountToken(env, scope) {
  const now = Math.floor(Date.now() / 1000);
  scope = scope || "https://www.googleapis.com/auth/identitytoolkit";
  const hit = _saToks.get(scope);
  if (hit && hit.token && now < hit.exp - 60) return hit.token;
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: sa.client_email,
    scope: scope,
    aud: sa.token_uri || "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600,
  };
  const signingInput = `${strToB64Url(JSON.stringify(header))}.${strToB64Url(JSON.stringify(claims))}`;
  const pkcs8 = b64ToBytes(sa.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, ""));
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput)));
  const assertion = `${signingInput}.${bytesToB64Url(sig)}`;
  const res = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${assertion}`,
  });
  const data = await res.json();
  if (!data.access_token) throw new Error("sa_token_failed");
  _saToks.set(scope, { token: data.access_token, exp: now + (data.expires_in || 3600) });
  return data.access_token;
}

// Set custom claims for a user (REPLACES the whole claim object — pass everything you want kept).
export async function setUserClaims(env, uid, claimsObj) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:update`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify(claimsObj) }),
  });
  if (!res.ok) throw new Error("set_claim_failed: " + (await res.text()));
}

// Set a user's password (admin). Used by the forgot-password flow (OTP reset + temp password).
export async function setUserPassword(env, uid, password) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:update`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ localId: uid, password: password }),
  });
  if (!res.ok) throw new Error("set_password_failed: " + (await res.text()));
}

// Read a user's current custom claims ({} if none / on error).
export async function getUserClaims(env, uid) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ localId: [uid] }),
  });
  if (!res.ok) return {};
  const d = await res.json();
  const u = (d.users || [])[0];
  if (!u || !u.customAttributes) return {};
  try { return JSON.parse(u.customAttributes) || {}; } catch (e) { return {}; }
}

// Resolve a Firebase uid from an email (for the admin "grant Pro by email" control). null if none.
// Pure: map a raw identitytoolkit user record to the fields the admin console shows (claims live in the
// customAttributes JSON string). Exported so the status mapping is unit-testable without the network.
export function summarizeUser(u) {
  if (!u) return null;
  var claims = {}; try { claims = u.customAttributes ? (JSON.parse(u.customAttributes) || {}) : {}; } catch (e) {}
  return {
    uid: u.localId || "",
    email: (u.email || "").toLowerCase(),
    name: u.displayName || "",
    disabled: !!u.disabled,
    pro: claims.pro === true,
    verified: claims.verified === true,
    traineeVerified: claims.traineeVerified === true,
    lastLoginAt: Number(u.lastLoginAt) || null,
    createdAt: Number(u.createdAt) || null,
  };
}

// Full user record (status + claims) by uid, for the admin user-management console.
export async function getUserRecord(env, uid) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
    method: "POST", headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ localId: [String(uid || "").trim()] }),
  });
  if (!res.ok) return null;
  const d = await res.json();
  return summarizeUser((d.users || [])[0]);
}

// One page of accounts with their parsed custom claims (Identity Toolkit "download accounts",
// projects.accounts.batchGet). Owner-gated callers only (the Ultimate migration dry run).
export async function listUsersPage(env, pageToken, maxResults) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const q = "maxResults=" + Math.min(1000, Math.max(1, +maxResults || 500)) + (pageToken ? "&nextPageToken=" + encodeURIComponent(pageToken) : "");
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:batchGet?` + q, {
    headers: { "Authorization": `Bearer ${saToken}` },
  });
  if (!res.ok) throw new Error("list_users_failed: " + res.status);
  const d = await res.json();
  const users = (d.users || []).map(function (u) {
    var claims = {}; try { claims = u.customAttributes ? (JSON.parse(u.customAttributes) || {}) : {}; } catch (e) {}
    return { uid: u.localId || "", email: (u.email || "").toLowerCase(), claims: claims };
  });
  return { users: users, nextPageToken: d.nextPageToken || null };
}

// Enable/disable a user's sign-in (Firebase Admin accounts:update disableUser). Returns true on success.
export async function setUserDisabled(env, uid, disabled) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:update`, {
    method: "POST", headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ localId: String(uid || "").trim(), disableUser: !!disabled }),
  });
  return res.ok;
}

/* Permanently delete a user (Identity Toolkit accounts:delete). IRREVERSIBLE: the account, its
 * custom claims and its sign-in identities are gone, and anything keyed on the uid (saved cases,
 * ICU membership, the doctorDirectory entry) is orphaned. Nothing calls this unless the owner sets
 * UNVERIFIED_PURGE_HARD_DELETE; the unverified sweep DISABLES by default, which is reversible. */
export async function deleteUser(env, uid) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:delete`, {
    method: "POST", headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ localId: String(uid || "").trim() }),
  });
  return res.ok;
}

export async function lookupUidByEmail(env, email) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const norm = String(email || "").trim().toLowerCase();
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email: [norm] }),
  });
  if (!res.ok) { try { console.warn("[lookupEmail] http", res.status, (await res.text()).slice(0, 200)); } catch (e) {} return null; }
  const d = await res.json();
  const u = (d.users || [])[0];
  if (!u) { try { console.warn("[lookupEmail] no-match for", norm, "· users:", (d.users || []).length); } catch (e) {} }
  return u ? { uid: u.localId, email: (u.email || norm).toLowerCase(), name: u.displayName || "" } : null;
}

// Resolve a user's email/displayName from their uid (accounts:lookup by localId — the SAME query
// getUserClaims uses, which is known-good). Lets the admin grant by uid and still email the user.
export async function lookupUserByUid(env, uid) {
  const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
  const saToken = await serviceAccountToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ localId: [String(uid || "").trim()] }),
  });
  if (!res.ok) { try { console.warn("[lookupUid] http", res.status); } catch (e) {} return null; }
  const d = await res.json();
  const u = (d.users || [])[0];
  return u ? { uid: u.localId, email: (u.email || "").toLowerCase(), name: u.displayName || "" } : null;
}

// Pure merge core: patch over current claims, pruning keys set to null/undefined (delete
// semantics). Exported so the clobber-safe behaviour is unit-testable without the network.
/* Every address an account signs in with (its own and each linked provider's), lowercased. null when the
 * lookup fails, so a caller never mistakes "could not ask" for "has none". */
export async function accountEmails(env, uid) {
  try {
    const project = env.FIREBASE_PROJECT_ID || FB_PROJECT_DEFAULT;
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${await serviceAccountToken(env)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ localId: [String(uid)] }),
    });
    if (!res.ok) return null;
    const u = ((await res.json()).users || [])[0];
    if (!u) return { all: [], linked: [] };
    const low = (e) => String(e || "").trim().toLowerCase();
    // google.com / apple.com only: those providers prove the address. "password" is whatever was typed.
    const linked = (u.providerUserInfo || []).filter((p) => p.providerId === "google.com" || p.providerId === "apple.com").map((p) => low(p.email)).filter(Boolean);
    return { all: [low(u.email), ...linked].filter(Boolean), linked };
  } catch (e) { return null; }
}

export function mergeClaims(cur, patch) {
  const next = Object.assign({}, cur || {}, patch || {});
  Object.keys(next).forEach((k) => { if (next[k] == null) delete next[k]; });
  return next;
}

// CLOBBER-SAFE: merge a patch into the user's existing claims (so granting `pro` never wipes
// `verified`, and vice-versa). Set a patch key to null to delete it.
export async function mergeUserClaims(env, uid, patch) {
  const next = mergeClaims(await getUserClaims(env, uid), patch);
  await setUserClaims(env, uid, next);
  return next;
}
