/* Printed receipts: numbered in the payment's own commit, a reprint is a DUPLICATE, a refund shows on the reprint.
 * node --test --experimental-test-module-mocks test/clinic-billing-receipt.test.mjs */
import "./helpers/trust-cf-access-header.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "./helpers/opd-router-harness.mjs";
const { docs, api, staffToken, NURSE_A, CASHIER_A } = H;
const BILL = await import("../functions/_clinic_billing_store.js");
const put = (path, fields) => docs.set(path, { fields, updateTime: "t1" });
const bill = (id, over) => {
  put("q_orders/ord-" + id, { orgId: "org-a", patientId: "pat-1", name: "CBC <b>", kind: "investigation", status: "billed", unitPrice: 26000, qty: 1 });
  put("q_invoices/" + id, { orgId: "org-a", patientId: "pat-1", lines: JSON.stringify([{ orderId: "ord-" + id, name: "CBC <b>", qty: 1, unitPrice: 26000, amount: 26000 }]), subtotal: 26000, total: 26000, status: "open", paidMethod: "", createdAt: 1, paidAt: 0, ...over });
};
const seed = () => { H.seed(); H.ENV.CLINIC_BILLING_ENABLED = "1"; };
const series = () => [...docs.entries()].filter(([p]) => p.startsWith("q_receipt_seq/"));
const receipt = (who, invoiceId, print, orgId = "org-a") => api("/bill/receipt", "POST", { orgId, invoiceId, print }, who);

test("receipt numbers run in order and paying twice keeps the first number", async () => {
  seed(); bill("i1"); bill("i2");
  const a = await BILL.payInvoice(H.ENV, "org-a", "i1", "cash", "c1");
  const b = await BILL.payInvoice(H.ENV, "org-a", "i2", "upi", "c1");
  assert.match(a.receiptNo, /^RCP\/\d{4}\/000001$/);
  assert.match(b.receiptNo, /^RCP\/\d{4}\/000002$/);
  const again = await BILL.payInvoice(H.ENV, "org-a", "i1", "card", "c2");
  assert.deepEqual([again.already, again.receiptNo], [true, a.receiptNo]);
  assert.equal(docs.get("q_invoices/i1").fields.paidMethod, "cash");
  assert.equal(series()[0][1].fields.n, 2);
});

test("cashiers paying at the same moment: one payment per bill, no number shared or skipped", async () => {
  seed(); const ids = ["a", "b", "c", "d"]; ids.forEach((i) => bill(i));
  const r = await Promise.all([...ids, "a"].map((i) => BILL.payInvoice(H.ENV, "org-a", i, "cash", "c-" + i)));
  assert.equal(r.filter((x) => x.already).length, 1, "the second payment of the same bill is told it is already paid");
  assert.deepEqual(ids.map((i) => docs.get("q_invoices/" + i).fields.receiptNo.slice(-1)).sort(), ["1", "2", "3", "4"]);
  assert.equal(series()[0][1].fields.n, 4);
});

test("a refused split uses up no number", async () => {
  seed(); bill("s1");
  assert.equal((await BILL.payInvoice(H.ENV, "org-a", "s1", "split", "c1", { cash: 1, upi: 1 })).error, "split_mismatch");
  assert.equal(series().length, 0);
});

test("a preview is not a print; the second print is a DUPLICATE; a refund shows on it", async () => {
  seed(); bill("i1"); await BILL.payInvoice(H.ENV, "org-a", "i1", "split", "c1", { cash: 6000, upi: 20000 });
  const c = await staffToken("org-a", CASHIER_A, "cashier");
  await receipt(c, "i1", false);
  assert.equal((await receipt(c, "i1", false)).receipt.duplicate, false);
  const first = (await receipt(c, "i1", true)).receipt;
  assert.equal(first.duplicate, false);
  assert.deepEqual([first.total, first.split, first.refunded], [26000, { cash: 6000, upi: 20000 }, 0]);
  assert.ok(first.clinic.name);
  assert.equal((await api("/bill/refund", "POST", { orgId: "org-a", orderId: "ord-i1", reason: "not done" }, c)).ok, true);
  const second = (await receipt(c, "i1", true)).receipt;
  assert.deepEqual([second.duplicate, second.refunded, second.lines[0].refunded], [true, 26000, 26000]);
  const list = await api("/bill/receipts?orgId=org-a&patientId=pat-1", "GET", null, c);
  assert.deepEqual(list.receipts.map((x) => x.receiptNo), [first.receiptNo]);
});

test("an unpaid bill, a nurse, a stranger and another hospital's bill get no receipt", async () => {
  seed(); bill("i1"); bill("i9", { orgId: "org-b", status: "paid" });
  const c = await staffToken("org-a", CASHIER_A, "cashier"), n = await staffToken("org-a", NURSE_A, "nurse");
  assert.equal((await receipt(c, "i1", true)).error, "not_paid");
  assert.equal((await receipt(n, "i1", true)).__status, 403);
  assert.ok([401, 403].includes((await receipt(null, "i1", true)).__status));
  assert.equal((await receipt(c, "i9", true)).__status, 404);
  assert.equal((await receipt(c, "i9", true, "org-b")).__status, 403);
  assert.equal(docs.get("q_invoices/i9").fields.receiptPrints, undefined);
});
