/* The ICD diagnosis search opens for signed-in hospital staff (owner 2026-12-25: "signed-in ward staff only"). On wardsynq.com a nurse
 * has a staff session and no App Check token, so since 2026-12-21 every search there answered "unavailable".
 * node --test --import ./test/_appcheck-standin.mjs --experimental-test-module-mocks --experimental-sqlite test/wardsynq-icd-signin.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ENV, seedHospital, as, staffToken, ORG, ADMIN } from "./_wardsynq-alert-harness.mjs";
const { onRequest } = await import("../functions/api/icd/[[path]].js");

// true when the search reached the code list; the answer is always "unavailable" here because the list is a stub.
async function reaches(headers, env) {
  let asked = false;
  const e = { ...ENV, ICD_DB: { prepare() { asked = true; throw new Error("stub"); } }, ...env };
  const res = await onRequest({ request: new Request("https://stewardmd.in/api/icd/search?q=diabetes", { headers: { Origin: "https://wardsynq.com", ...headers } }), env: e, params: { path: ["search"] } });
  assert.equal((await res.json()).error, "unavailable");
  return asked;
}
const nurse = async (at) => ({ "X-Staff-Token": await staffToken(ORG, "nurse1", at) });

test("a signed-in nurse searches; nobody, a made-up token and a stranger to the hospital do not", async () => {
  seedHospital();
  assert.equal(await reaches(await nurse()), true, "nurse");
  assert.equal(await reaches({}), false, "not signed in");
  assert.equal(await reaches({ "X-Staff-Token": "x.y.z" }), false, "made-up token");
  assert.equal(await reaches({ "X-Staff-Token": await staffToken(ORG, "nobody-here") }), false, "not a member");
  assert.equal(await reaches(await nurse(), { QUEUE_STAFF_ENABLED: "" }), false, "staff sign-in is switched off");
});

test("a reset sign-in and a disabled member are out at once", async () => {
  seedHospital();
  const old = await nurse(Date.now() - 60000);
  assert.equal(await reaches(old), true);
  assert.equal((await as(ADMIN, "/member/reset", "POST", { orgId: ORG, identity: "nurse1" })).__status, 200);
  assert.equal(await reaches(old), false, "session from before the reset");
  seedHospital();
  assert.equal((await as(ADMIN, "/member/disable", "POST", { orgId: ORG, identity: "nurse1" })).__status, 200);
  assert.equal(await reaches(await nurse(Date.now() + 5)), false, "disabled, even with a newer session");
});
