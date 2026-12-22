import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const realAuth = await import("../functions/_fbauth.js");
let CLAIMS = null;
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth, verifiedClaimsFor: async () => CLAIMS } });
const { ownerOK } = await import("../functions/_adminauth.js");

test("owner access needs a proof that names the address", async () => {
  const req = new Request("https://x/"), email = "drmanojkurmana@gmail.com";
  CLAIMS = { email, emailVerified: true };
  assert.equal(await ownerOK(req, {}), false);
  CLAIMS = { email, emailVerified: true, emailVerifiedFor: email };
  assert.equal(await ownerOK(req, {}), true);
  CLAIMS = { email, email_verified: true };
  assert.equal(await ownerOK(req, {}), true);
});

test("an owner claim set by the service account is enough; its absence is not", async () => {
  const req = new Request("https://x/");
  CLAIMS = { email: "someone@example.com", email_verified: true, owner: true };
  assert.equal(await ownerOK(req, {}), true);
  CLAIMS = { email: "someone@example.com", email_verified: true, owner: "true" };
  assert.equal(await ownerOK(req, {}), false);
});

test("the drug API reflects only listed origins", () => {
  const src = readFileSync(new URL("../worker/src/index.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /DEV_ORIGIN_RE/);
  assert.match(src, /"https:\/\/localhost", "capacitor:\/\/localhost"/);
});
