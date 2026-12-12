/* StewardMD — signed verification action links (shared signer + verifier).
 * ---------------------------------------------------------------------------
 * The owner gets approve/reject links by email from verify-doctor.js; the
 * handler in api/verifications/[[path]].js verifies them. Signing and
 * verifying MUST use the identical payload, so both live here, not in two
 * copies that can drift (the old format signed only uid|action, which let
 * anyone holding a link swap the unsigned reg number, and never expired).
 *
 * Payload: uid|action|reg|exp, HMAC-SHA256 hex with VERIFY_ADMIN_TOKEN.
 *   action  "approve" | "reject"
 *   reg     the registration number the link was minted for ("" allowed)
 *   exp     expiry, epoch ms; links live ACTION_TTL_MS (7 days)
 * Anything missing, altered or past exp fails closed.
 * ---------------------------------------------------------------------------
 */
export const ACTION_TTL_MS = 7 * 86400000;

export function actionPayload(uid, action, reg, exp) {
  return [String(uid || ""), String(action || ""), String(reg || ""), String(exp || "")].join("|");
}

export async function signAction(secret, uid, action, reg, exp) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(secret || "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const raw = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(actionPayload(uid, action, reg, exp))));
  return Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join("");
}

// True only when exp is a future timestamp and sig matches the payload.
// `now` is injectable for tests.
export async function actionSigOK(secret, uid, action, reg, exp, sig, now) {
  const want = String(secret || "");
  if (!want || !sig) return false;
  const expN = Number(exp);
  if (!Number.isFinite(expN) || expN <= 0) return false;
  if ((now == null ? Date.now() : now) > expN) return false;
  const expect = await signAction(want, uid, action, reg, exp);
  if (expect.length !== String(sig).length) return false;
  let d = 0;
  for (let i = 0; i < expect.length; i++) d |= expect.charCodeAt(i) ^ String(sig).charCodeAt(i);
  return d === 0;
}
