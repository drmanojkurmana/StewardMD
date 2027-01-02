/* B: GET/POST /org/free-review-settings (staff.admin, audited, read back). A whole number 0 to 60,
 * 0 means off, anything else is a 422. It works for native and wardsynq orgs, /org/update cannot wipe
 * or bypass it, and the saved value is the one bill/order uses: a follow-up inside the window costs 0.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/opd-free-review-settings.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as H from "./helpers/opd-router-harness.mjs";
const { docs, api, OWNER_A, NURSE_A, HR_B } = H;

const DAY = 86400000;
function seedFollowup() {
  H.seed(); H.ENV.CLINIC_BILLING_ENABLED = "1";
  docs.set("q_tariff/t-cons", { fields: { orgId: "org-a", kind: "consultation", name: "Consultation - Dr A", code: "CONS-DRA", price: 50000, followupPrice: 30000, active: true }, updateTime: "t1" });
  docs.set("q_tickets/tk-1", { fields: { sessionId: "s1", hospitalId: "org-a", status: "waiting", visitType: "followup", patientId: "pat-1" }, updateTime: "t1" });
  docs.set("q_orders/o-prev", { fields: { orgId: "org-a", patientId: "pat-1", kind: "consultation", status: "paid", unitPrice: 50000, qty: 1, paidAt: Date.now() - 3 * DAY, updatedAt: Date.now() - 3 * DAY }, updateTime: "t1" });
}

test("permission: 401 unauthenticated, 403 for a nurse and for another hospital's admin", async () => {
  H.seed();
  const body = { orgId: "org-a", settings: { freeReviewDays: 7 } };
  const anon = await api("/org/free-review-settings", "POST", body);
  assert.ok(anon.__status === 401 || anon.__status === 403, JSON.stringify(anon));
  assert.equal((await api("/org/free-review-settings", "POST", body, NURSE_A)).__status, 403);
  const other = await api("/org/free-review-settings", "POST", { orgId: "org-a", settings: { freeReviewDays: 7 } }, HR_B);
  assert.ok(other.__status === 403 || other.__status === 404, JSON.stringify(other));
  assert.equal((await api("/org/free-review-settings?orgId=org-a", "GET", null, NURSE_A)).__status, 403);
});

test("validation: only a whole number 0 to 60 is saved; the rest is a 422 and saves nothing", async () => {
  H.seed();
  for (const bad of [61, -1, 1.5, "7", null]) {
    const r = await api("/org/free-review-settings", "POST", { orgId: "org-a", settings: { freeReviewDays: bad } }, OWNER_A);
    assert.equal(r.__status, 422, JSON.stringify({ bad, r }));
    assert.match(r.message, /Nothing was saved/);
  }
  assert.equal((await api("/org/free-review-settings?orgId=org-a", "GET", null, OWNER_A)).settings.freeReviewDays, 0, "still off");
  for (const good of [0, 7, 60]) {
    const r = await api("/org/free-review-settings", "POST", { orgId: "org-a", settings: { freeReviewDays: good } }, OWNER_A);
    assert.equal(r.__status, 200, JSON.stringify(r));
    assert.equal(r.settings.freeReviewDays, good, "read back as sent");
    assert.equal((docs.get("q_orgs/org-a").fields.wardsynq || {}).freeReviewDays || 0, good, "stored (absent reads as 0, which is off)");
  }
});

test("wardsynq orgs too, and /org/update can neither bypass nor wipe it", async () => {
  H.seed();
  docs.get("q_orgs/org-b").fields.mode = "wardsynq";
  const wsq = await api("/org/free-review-settings", "POST", { orgId: "org-b", settings: { freeReviewDays: 14 } }, HR_B);
  assert.equal(wsq.__status, 200, JSON.stringify(wsq));
  assert.equal(wsq.settings.freeReviewDays, 14);

  await api("/org/free-review-settings", "POST", { orgId: "org-a", settings: { freeReviewDays: 7 } }, OWNER_A);
  const bypass = await api("/org/update", "POST", { orgId: "org-a", wardsynq: { freeReviewDays: 30 } }, OWNER_A);
  assert.equal(bypass.__status, 422, JSON.stringify(bypass));
  assert.equal(bypass.error, "use_free_review_settings_route");
  const renamed = await api("/org/update", "POST", { orgId: "org-a", name: "Renamed Clinic" }, OWNER_A);
  assert.equal(renamed.__status, 200, JSON.stringify(renamed));
  assert.equal((await api("/org/free-review-settings?orgId=org-a", "GET", null, OWNER_A)).settings.freeReviewDays, 7, "an unrelated update does not wipe it");
});

test("the saved value is used: a follow-up inside the window costs 0, outside it the follow-up price", async () => {
  seedFollowup();
  await api("/org/free-review-settings", "POST", { orgId: "org-a", settings: { freeReviewDays: 7 } }, OWNER_A);
  const order = () => api("/bill/order", "POST", { orgId: "org-a", patientId: "pat-1", ticketId: "tk-1", tariffId: "t-cons", qty: 1 }, OWNER_A);
  const inside = await order();
  assert.equal(inside.ok, true, JSON.stringify(inside));
  assert.equal(docs.get("q_orders/" + inside.id).fields.unitPrice, 0, "paid 3 days ago, window 7: free");
  await api("/org/free-review-settings", "POST", { orgId: "org-a", settings: { freeReviewDays: 2 } }, OWNER_A);
  const outside = await order();
  assert.equal(docs.get("q_orders/" + outside.id).fields.unitPrice, 30000, "paid 3 days ago, window 2: follow-up price");
});

test("the price list screen carries the field with its plain label", () => {
  const h = readFileSync(new URL("../opd.html", import.meta.url), "utf8");
  assert.match(h, /<label for="freeReviewDays">Free review within \(days\)<\/label>/);
  assert.match(h, /api\("org\/free-review-settings\?orgId=" \+ encodeURIComponent\(st\.orgId\)\)/);
  assert.match(h, /api\("org\/free-review-settings", \{ method: "POST", body: \{ orgId: st\.orgId, settings: \{ freeReviewDays: val \} \} \}\)/);
});
