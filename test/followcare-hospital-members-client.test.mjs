// FollowCare hospital doctors (secfc-ui) — client messages. A refused hospital bind must say, in
// plain words, that the hospital is already set up and the FollowCare owner has to add the doctor;
// raw error codes never reach the screen. Loads the real followcare.js in node (vm, like the smoke
// test) and calls the exported pure mappers.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); } };
globalThis.location = { search: "" };
vm.runInThisContext(fs.readFileSync(path.join(ROOT, "followcare.js"), "utf8"), { filename: "followcare.js" });
const FC = globalThis.FollowCare;
const SRC = fs.readFileSync(path.join(ROOT, "followcare.js"), "utf8");

test("403 on setting a hospital shows the plain already-set-up message", () => {
  assert.equal(
    FC.hospitalSetErrorText(403, { error: "hospital_forbidden" }),
    "This hospital is already set up in FollowCare. Ask its FollowCare owner to add you."
  );
  assert.equal(FC.hospitalSetErrorText(403, {}), "This hospital is already set up in FollowCare. Ask its FollowCare owner to add you.");
});

test("other refusals stay plain and never show a raw code", () => {
  assert.equal(FC.hospitalSetErrorText(400, { error: "invalid_hospitalId" }), "Could not save hospital.");
  assert.equal(FC.hospitalSetErrorText(400, { error: "invalid_hospitalId" }).includes("invalid_hospitalId"), false);
  assert.equal(FC.memberErrorText(403, { error: "hospital_forbidden" }), "Only the hospital owner or an admin can manage doctors.");
  assert.equal(FC.memberErrorText(403, { error: "hospital_forbidden" }).includes("hospital_forbidden"), false);
});

test("unknown email and owner protection read as plain sentences", () => {
  assert.equal(FC.memberErrorText(404, { error: "no_account_with_that_email" }), "No StewardMD account with that email.");
  assert.equal(FC.memberErrorText(409, { error: "owner_protected" }), "The hospital owner cannot be removed or changed.");
  assert.equal(FC.memberErrorText(400, { error: "invalid_email" }), "Enter a valid email address.");
});

test("the Doctors section adds by email, lets only the owner pick admin, and hides on a non-200", () => {
  assert.match(SRC, /memberEmail: em/);                       // add posts the typed sign-in email
  assert.match(SRC, /yourRole === "owner"/);                  // role select (admin) is owner-only
  assert.match(SRC, /r\.status !== 200/);                     // 403 renders nothing: members see no new UI
  assert.match(SRC, /Tap again to remove/);                   // remove needs a second tap
  assert.match(SRC, /m\.role !== "owner" && m\.active/);      // owner row gets no remove button
});
