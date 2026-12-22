// Owner-run, once: gives the owner accounts the `owner: true` custom claim that functions/_adminauth.js ownerOK accepts,
// so the addresses can later come out of the source. Needs the Firebase service account JSON, which never goes in the repo.
//   FIREBASE_SERVICE_ACCOUNT="$(cat /path/to/service-account.json)" node scripts/set-owner-claims.mjs you@example.com ...
// Prints what it would do; add --apply to write. Existing claims (Pro, verified) are kept.
import { lookupUidByEmail, getUserClaims, mergeUserClaims } from "../functions/_fbadmin.js";

const apply = process.argv.includes("--apply");
const emails = process.argv.slice(2).filter((a) => a.includes("@"));
const env = { FIREBASE_SERVICE_ACCOUNT: process.env.FIREBASE_SERVICE_ACCOUNT };
if (!env.FIREBASE_SERVICE_ACCOUNT || !emails.length) {
  console.error("Set FIREBASE_SERVICE_ACCOUNT and name at least one owner email. See the top of this file.");
  process.exit(1);
}
for (const email of emails) {
  const user = await lookupUidByEmail(env, email);
  if (!user || !user.uid) { console.log(email + ": no account, skipped"); continue; }
  const before = (await getUserClaims(env, user.uid)) || {};
  if (before.owner === true) { console.log(email + ": already has the owner claim"); continue; }
  if (!apply) { console.log(email + ": would add owner claim (dry run)"); continue; }
  await mergeUserClaims(env, user.uid, { owner: true });
  console.log(email + ": owner claim added; sign out and in again on the phone");
}
