/* Clinic expenses over the hospital's own books: refunds and split payments reach them, and income against expenses adds up.
 * node --test --experimental-test-module-mocks test/clinic-expenses.test.mjs */
import "./helpers/trust-cf-access-header.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "./helpers/opd-router-harness.mjs";
const { docs, api, staffToken, CASHIER_A, OWNER_A } = H;
const BILL = await import("../functions/_clinic_billing_store.js");
const ACC = await import("../functions/_accounts_store.js");
const put = (path, fields) => docs.set(path, { fields, updateTime: "t1" });
const day = () => new Date().toISOString().slice(0, 10);
const seed = () => { H.seed(); H.ENV.CLINIC_BILLING_ENABLED = "1"; };
const order = (id, price) => put("q_orders/" + id, { orgId: "org-a", patientId: "pat-1", name: "Consultation", kind: "consultation", status: "ordered", unitPrice: price, qty: 1, invoiceId: "" });
const bal = async (code) => (await ACC.trialBalanceAt(H.ENV, "org-a", day())).accounts.find((a) => a.code === code).balance;
const sheet = (who, orgId = "org-a") => api("/accounts/income-expense?orgId=" + orgId + "&from=" + day().slice(0, 8) + "01&to=" + day(), "GET", null, who);
const post = (who, code, paise) => api("/accounts/entry", "POST", { orgId: "org-a", date: day(), memo: "Rent", lines: [{ account: code, debit: paise }, { account: "1000", credit: paise }] }, who);

test("a split payment puts its cash in the drawer and its UPI in the bank", async () => {
  seed(); order("o1", 26000);
  const inv = await BILL.createInvoice(H.ENV, "org-a", "pat-1", "c1");
  assert.equal((await BILL.payInvoice(H.ENV, "org-a", inv.id, "split", "c1", { cash: 6000, upi: 20000 })).ok, true);
  assert.deepEqual([await bal("1000"), await bal("1010"), await bal("1100"), await bal("4000")], [6000, 20000, 0, 26000]);
});

test("a refund takes back the cash and the income, once", async () => {
  seed(); order("o1", 50000);
  const inv = await BILL.createInvoice(H.ENV, "org-a", "pat-1", "c1");
  await BILL.payInvoice(H.ENV, "org-a", inv.id, "cash", "c1");
  await BILL.refundOrder(H.ENV, "org-a", "o1", "not done", "c1");
  await BILL.refundOrder(H.ENV, "org-a", "o1", "again", "c1");
  assert.deepEqual([await bal("1000"), await bal("1100"), await bal("4000")], [0, 0, 0]);
});

test("income less expenses; a reversed expense no longer counts and is still listed", async () => {
  seed(); order("o1", 100000);
  await BILL.createInvoice(H.ENV, "org-a", "pat-1", "c1");
  const e = await post(OWNER_A, "5300", 30000);
  assert.equal(e.ok, true, JSON.stringify(e));
  let s = await sheet(OWNER_A);
  assert.deepEqual([s.totalIncome, s.totalExpenses, s.net], [100000, 30000, 70000]);
  assert.deepEqual([s.entered[0].account, s.entered[0].amount, s.entered[0].reversed], ["Rent", 30000, false]);
  assert.equal((await api("/accounts/reverse", "POST", { orgId: "org-a", entryId: e.entry.id, date: day(), reason: "typed twice" }, OWNER_A)).ok, true);
  s = await sheet(OWNER_A);
  assert.deepEqual([s.totalExpenses, s.entered.length, s.entered[0].reversed], [0, 1, true]);
});

test("a cashier cannot see or enter expenses, nor another hospital's owner", async () => {
  seed(); const c = await staffToken("org-a", CASHIER_A, "cashier");
  assert.equal((await sheet(c)).__status, 403);
  assert.equal((await post(c, "5300", 100)).__status, 403);
  assert.equal((await sheet(OWNER_A, "org-b")).__status, 403);
  assert.equal((await api("/accounts/income-expense?orgId=org-a&from=2026-01-01&to=2020-01-01", "GET", null, OWNER_A)).__status, 422);
});

test("an expense of a closed month is corrected from an open one, and its own month then shows it as reversed", async () => {
  seed();
  const past = "2026-05-20", month = "&from=2026-05-01&to=2026-05-31";
  const e = await api("/accounts/entry", "POST", { orgId: "org-a", date: past, memo: "Rent", lines: [{ account: "5300", debit: 100 }, { account: "1000", credit: 100 }] }, OWNER_A);
  assert.equal((await api("/accounts/close-period", "POST", { orgId: "org-a", period: "2026-05" }, OWNER_A)).ok, true);
  const rev = (date) => api("/accounts/reverse", "POST", { orgId: "org-a", entryId: e.entry.id, date, reason: "typed twice" }, OWNER_A);
  assert.equal((await rev("2026-05-31")).error, "period_closed");
  assert.equal((await rev(day())).ok, true);
  const s = await api("/accounts/income-expense?orgId=org-a" + month, "GET", null, OWNER_A);
  assert.deepEqual([s.totalExpenses, s.entered[0].reversed], [100, true]);
});
