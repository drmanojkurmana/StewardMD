/* StewardMD — RadioAnatome validation reviewers (shared).
 * Owner-managed email allowlist, stored server-side in the same KV as the sign-off
 * record (key radioanatome:reviewers). No tokens to share: a reviewer signs in with
 * Google/Firebase on /validation and the verified email must be on this list.
 * Until the owner edits the list in Admin Console, the seed below (plus any legacy
 * VALIDATION_REVIEWERS env emails) applies; once edited, the stored list is
 * authoritative, so removals — including of the seed — stick. */
const KEY = "radioanatome:reviewers";
const SEED = ["trulymanoj97@gmail.com"];

export function validationKv(env) {
  return env.VALID_KV || env.CASES_KV || env.GHIS_KV || env.MAIK_KV || env.UPDATES_KV || null;
}
export function normEmail(s) { return String(s || "").trim().toLowerCase(); }
export function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail(s)) && normEmail(s).length <= 254; }
function clean(list) {
  return Array.from(new Set((Array.isArray(list) ? list : []).map(normEmail).filter(validEmail))).sort();
}
export async function getReviewers(env) {
  const store = validationKv(env);
  if (store) {
    try {
      const raw = await store.get(KEY);
      if (raw != null) return clean(JSON.parse(raw));
    } catch (e) {}
  }
  const fromEnv = String(env.VALIDATION_REVIEWERS || "").split(",");
  return clean(SEED.concat(fromEnv));
}
export async function setReviewers(env, list) {
  const store = validationKv(env);
  if (!store) return null;
  const reviewers = clean(list);
  await store.put(KEY, JSON.stringify(reviewers));
  return reviewers;
}
