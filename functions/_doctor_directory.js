/* functions/_doctor_directory.js - the email half of the doctor directory, written by the server only.
 *
 * doctorDirectory/e_<hash> answers "which account is this email?" when a doctor adds a colleague to a
 * unit or refers a patient. The app used to write it, and firestore.rules cannot recompute the hash, so
 * any account could register a colleague's address before they joined and receive what was meant for
 * them. Now the rules refuse a new e_ entry from the app, and it is written here after proof. */
import { fsGet, fsCommit, wCreate, wUpdate } from "./_fbfirestore.js";

/** Same hash as steward-id.js emailHash (FNV-1a + djb2, base36): the app looks entries up by it. */
export function directoryEmailHash(email) {
  const s = String(email || "").trim().toLowerCase();
  let h1 = 0x811c9dc5, h2 = 5381;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c; h1 = (h1 + ((h1 << 1) + (h1 << 4) + (h1 << 7) + (h1 << 8) + (h1 << 24))) >>> 0;
    h2 = (((h2 << 5) + h2) + c) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

/** Point an email the caller has PROVED it owns at uid. The proof is the route's job.
 * opts.name, and opts.emailsOf(uid) -> the addresses an account signs in with (or null when unknown).
 * An entry another account holds stands, unless it predates this check (no `verified`) and that account
 * does not sign in with the address: then nobody ever proved it, and the owner of the address gets it. */
export async function registerDirectoryEmail(env, uid, email, opts) {
  opts = opts || {};
  const path = "doctorDirectory/e_" + directoryEmailHash(email);
  const cur = await fsGet(env, path), held = (cur && cur.fields) || {};
  if (cur && held.uid !== uid) {
    if (held.verified === true || !opts.emailsOf) return { ok: false, error: "email-taken", status: 409 };
    const theirs = await opts.emailsOf(held.uid);
    if (!theirs || theirs.indexOf(email) >= 0) return { ok: false, error: "email-taken", status: 409 };
  }
  const prof = await fsGet(env, "users/" + uid + "/profile/self"), p = (prof && prof.fields) || {};
  const row = { uid, name: String(p.name || opts.name || "").slice(0, 200), verified: true, at: Date.now() };
  // The profile is the user's own document, so its ID counts only when the directory says it is theirs.
  if (/^SMD-[A-Z0-9]{6}$/.test(String(p.smdId || ""))) {
    const own = await fsGet(env, "doctorDirectory/" + p.smdId);
    if (own && own.fields && own.fields.uid === uid) row.smdId = p.smdId;
  }
  if (cur && held.uid !== uid && !row.smdId) row.smdId = "";   // never leave the last holder's ID behind
  await fsCommit(env, [cur ? wUpdate(env, path, row, cur.updateTime ? { updateTime: cur.updateTime } : undefined) : wCreate(env, path, row)]);
  return { ok: true };
}
