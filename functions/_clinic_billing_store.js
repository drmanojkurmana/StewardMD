// Clinic BILLING - Firestore/PHI I/O (the impure half; pure logic is in _clinic_billing.js).
// Collections: q_patients (registry, PHI-encrypted), q_orders, q_tariff, q_invoices, q_patient_seq.
// Not node-testable (needs Firestore) - verify on-device. Additive + gated by CLINIC_BILLING_ENABLED.
import { fsGet, fsCommit, wCreate, wUpdate, fsQuery } from "./_fbfirestore.js";
import { PAGE_SIZE, readAll } from "./_fs_read_all.js";
import { encPHI, decPHI } from "./_queue.js";
import { qAudit, getSession, getTicket } from "./_queue_engine.js";
import { appendTimeline } from "./_queue_timeline.js";
import { postBillingEvent } from "./_accounts_store.js";
import { financialYearOf } from "./_region_in.js";

function sanitize(s) { return String(s == null ? "" : s).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 80); }

/* Billing -> the hospital's books. The invoice or payment is already recorded when this runs; a posting
 * that fails is audited as accounts:posting_failed so finance sees exactly which event is missing from the
 * books, instead of the books quietly disagreeing with billing. Re-posting the same event is refused by the
 * books themselves (write-once ids), so a retry can never double-count. */
async function toBooks(env, orgId, ev, actor) {
  let r;
  try { r = await postBillingEvent(env, orgId, ev, actor); } catch (e) { r = { ok: false, error: "exception", message: String((e && e.message) || e) }; }
  if (!r.ok) await qAudit(env, { hospitalId: orgId, ticketId: "", actor: actor || "system:billing", action: "accounts:posting_failed", meta: `${ev.kind} ${ev.id} ${r.error}` });
  return r;
}
const today = () => new Date().toISOString().slice(0, 10);
import { makeMrn, buildInvoice, canOrderTransition, validateOrder, validateTariff, isDispensable, consultFee } from "./_clinic_billing.js";

// Server enable gate (wrangler.toml var, like QUEUE_ENABLED). Billing is inert unless set.
export function billingEnabled(env) { return !!(env && env.CLINIC_BILLING_ENABLED === "1"); }

function uid(p, n) { return p + crypto.randomUUID().replace(/-/g, "").slice(0, n || 20); }

// ---- patient registry (portable MRN across stations) ----
async function nextSeq(env, orgId) {
  const path = "q_patient_seq/" + orgId;
  /* Compare-and-set, as _opd_patient_store.js's counter: a plain update let two desks read the same n
   * and hand out the same billing ID. A failed read throws rather than restarting the count at 1. */
  for (let i = 0; i < 20; i++) {
    const d = await fsGet(env, path);
    const n = (((d && d.fields && d.fields.n) || 0) | 0) + 1;
    try {
      await fsCommit(env, [d ? wUpdate(env, path, { n }, { updateTime: d.updateTime }) : wCreate(env, path, { n })]);
      return n;
    } catch (e) {
      if (e && e.code === "precondition") { await new Promise((r) => setTimeout(r, 3 + Math.floor(Math.random() * 10))); continue; }
      throw e;
    }
  }
  throw Object.assign(new Error("billing_id_contention"), { status: 503 });
}
export async function registerPatient(env, orgId, orgCode, p) {
  const seq = await nextSeq(env, orgId);
  const id = makeMrn(orgCode, seq);
  const fields = { orgId, encName: await encPHI(env, p.name || ""), encMobile: await encPHI(env, p.mobile || ""),
    sex: p.sex || "", ageYears: p.ageYears | 0, createdAt: Date.now(), createdBy: p.actor || "", updatedAt: Date.now() };
  await fsCommit(env, [wCreate(env, "q_patients/" + id, fields)]);
  await qAudit(env, { hospitalId: orgId, ticketId: id, actor: p.actor || "staff", action: "patient_register", meta: "" });
  return { ok: true, id, name: p.name || "" };
}
export async function getPatient(env, orgId, id) {
  if (!id) return null;
  const cleanId = sanitize(id);
  const cleanOrg = sanitize(orgId);

  // 1. Direct match in q_patients/
  let d = await fsGet(env, "q_patients/" + cleanId).catch(() => null);

  // 2. OPD patient record: q_patients/<orgId>__<mrn>
  if (!d || !d.fields) {
    d = await fsGet(env, "q_patients/" + sanitize(cleanOrg + "__" + cleanId)).catch(() => null);
  }

  // 3. Ticket lookup (if caller passed a ticketId)
  if (!d || !d.fields) {
    const t = await fsGet(env, "q_tickets/" + cleanId).catch(() => null);
    if (t && t.fields && String(t.fields.hospitalId || "") === String(orgId)) {
      const tf = t.fields;
      const tMrn = tf.mrn || tf.ghisPatientId || "";
      if (tMrn) {
        d = await fsGet(env, "q_patients/" + sanitize(cleanOrg + "__" + String(tMrn))).catch(() => null);
      }
      if (!d || !d.fields) {
        return {
          id: tMrn || cleanId,
          ticketId: cleanId,
          orgId,
          name: (tf.encName ? await decPHI(env, tf.encName) : "") || tf.name || "Patient",
          mobile: (tf.encMobile ? await decPHI(env, tf.encMobile) : "") || tf.mobile || "",
          sex: tf.gender || tf.sex || "",
          ageYears: tf.ageYears || 0
        };
      }
    }
  }

  // 4. Query q_patients by mrn in this org
  if (!d || !d.fields) {
    const qRes = await fsQuery(env, "q_patients", { where: [{ field: "orgId", value: orgId }, { field: "mrn", value: id }], limit: 1 }).catch(() => []);
    if (qRes && qRes.length) d = qRes[0];
  }

  if (!d || !d.fields || (d.fields.orgId && String(d.fields.orgId) !== String(orgId))) return null;
  const f = d.fields;
  const pName = f.encName ? await decPHI(env, f.encName) : (f.name || "");
  const pMobile = f.encMobile ? await decPHI(env, f.encMobile) : (f.mobile || "");
  return {
    id: f.mrn || id,
    orgId,
    name: pName || "Patient",
    mobile: pMobile || "",
    sex: f.gender || f.sex || "",
    ageYears: f.ageYears || 0
  };
}

// ---- orders (first-class; the station work item) ----
export async function createOrder(env, orgId, o, actor, opts) {
  /* The item and its price come from this clinic's own price list, never from the request: a price
   * in the body let anyone who could raise an order bill anything at zero. */
  const tariffId = String((o && o.tariffId) || "").trim();
  if (!tariffId) return { ok: false, error: "tariff_item_required" };
  const t = await fsGet(env, "q_tariff/" + tariffId);
  if (!t || !t.fields || t.fields.orgId !== orgId || t.fields.active === false) return { ok: false, error: "tariff_item_not_found" };
  // A per-day stay charge is billed from the stay itself, never ordered (and never ordered at a test's price).
  if (["bed", "nursing", "visit"].indexOf(t.fields.kind) >= 0) return { ok: false, error: "not_orderable" };
  /* OPD plan item 9: a CONSULTATION is priced by visit type (the tariff's followupPrice, falling back to its
   * price) and a follow-up inside the hospital's free-review window is waived - on the server, from the
   * ticket's own visit type and this patient's own last paid consultation, never from the request. */
  let unitPrice = t.fields.price, feeNote = "";
  if (t.fields.kind === "consultation") {
    const tk = o.ticketId ? await getTicket(env, String(o.ticketId)).catch(() => null) : null;
    let lastPaid = 0;
    if (tk && tk.visitType === "followup") {
      try {
        const paid = await ordersForPatient(env, orgId, String(o.patientId || ""), "paid");
        for (const x of (paid && paid.orders) || paid || []) if (x && x.kind === "consultation") lastPaid = Math.max(lastPaid, Number(x.paidAt || x.updatedAt || 0));
      } catch (e) { lastPaid = 0; }   // unreadable history charges the follow-up price; it never waives by accident
    }
    const fee = consultFee({ new: t.fields.price, followup: t.fields.followupPrice }, { visitType: tk && tk.visitType, freeReviewDays: (opts && opts.freeReviewDays) || 0, lastPaidConsultAt: lastPaid, nowMs: Date.now() });
    unitPrice = fee.paise; feeNote = fee.waived ? fee.reason : "";
  }
  const v = validateOrder({ patientId: o.patientId, qty: o.qty, name: t.fields.name + (feeNote ? " (free review)" : ""), code: t.fields.code, kind: t.fields.kind, unitPrice, ticketId: o.ticketId, sessionId: o.sessionId });
  if (!v.ok) return v;
  const id = uid("ord_");
  const fields = { orgId, patientId: v.order.patientId, encounterId: o.encounterId || "", kind: v.order.kind, code: v.order.code, name: v.order.name, qty: v.order.qty, unitPrice: v.order.unitPrice, tariffId, ticketId: v.order.ticketId, sessionId: v.order.sessionId, status: "ordered", orderedBy: actor || "", orderedAt: Date.now(), invoiceId: "", updatedAt: Date.now() };
  await fsCommit(env, [wCreate(env, "q_orders/" + id, fields)]);
  await qAudit(env, { hospitalId: orgId, ticketId: v.order.patientId, actor: actor || "doctor", action: "order_create", meta: v.order.kind });
  return { ok: true, id };
}
/* EVERY matching row (readAll, functions/_fs_read_all.js). Past maxRows the answer carries truncated:true and the caller
 * decides whether a partial answer can be shown (a station queue, flagged on screen) or must fail (the Price list). */
export { PAGE_SIZE, readAll };
export const QUEUE_CAP = 5000;
export const TARIFF_CAP = 20000;
const asOrders = (rows) => rows.map((r) => Object.assign({ id: r.id }, r.fields));

export async function ordersForPatient(env, orgId, patientId, status) {
  // A patient's whole history, not the first 200 orders: a regular patient's newest unbilled order was missed.
  const where = [{ field: "patientId", value: patientId }, ...(status ? [{ field: "status", value: status }] : [])];
  const { rows, truncated } = await readAll(env, "q_orders", where, QUEUE_CAP);
  if (truncated) throw Object.assign(new Error("orders_too_many"), { status: 507 });
  let list = asOrders(rows).filter((o) => o.orgId === orgId);
  if (status) list = list.filter((o) => o.status === status);
  if (!list.length && patientId) {
    const byTicket = await readAll(env, "q_orders", [{ field: "ticketId", value: patientId }, ...(status ? [{ field: "status", value: status }] : [])], 50).catch(() => ({ rows: [] }));
    if (byTicket.rows && byTicket.rows.length) {
      let tList = asOrders(byTicket.rows).filter((o) => o.orgId === orgId);
      if (status) tList = tList.filter((o) => o.status === status);
      if (tList.length) return tList;
    }
  }
  return list;
}
/* Billing station inbox: every 'ordered' order in the org, asked for by status (orgId AND status, both equality, so no
 * composite index) instead of the first 500 orders the org ever raised filtered afterwards. { orders, truncated }. */
export async function billingQueue(env, orgId) {
  const { rows, truncated } = await readAll(env, "q_orders", [{ field: "orgId", value: orgId }, { field: "status", value: "ordered" }], QUEUE_CAP);
  return { orders: asOrders(rows).filter((o) => o.orgId === orgId && o.status === "ordered"), truncated };
}

// ---- pharmacy station ----------------------------------------------------------------------
// What the pharmacy still owes patients: medication orders that are PAID but not yet handed over.
// Investigations and services never appear here - they have no dispensing step. { orders, truncated }.
export async function pharmacyQueue(env, orgId) {
  const { rows, truncated } = await readAll(env, "q_orders", [{ field: "orgId", value: orgId }, { field: "status", value: "paid" }, { field: "kind", value: "medication" }], QUEUE_CAP);
  return { orders: asOrders(rows).filter((o) => o.orgId === orgId && isDispensable(o)), truncated };
}
// Hand the medicines over. Guarded by the state machine rather than by the pharmacist remembering:
// only paid + medication can reach "dispensed", so an unpaid order cannot be released.
// The station names who the row is for (patientId): a row that names a different patient than
// the order is refused, so a stale screen can never dispense patient A's drugs to patient B.
// The handover is recorded as dispensedBy/dispensedAt - the pharmacy act, distinct from the
// bedside administeredBy/At the eMAR records when the dose is actually given (which this
// station never writes).
export async function dispenseOrder(env, orgId, orderId, actor, claim) {
  const d = await fsGet(env, "q_orders/" + orderId).catch(() => null);
  if (!d || !d.fields || d.fields.orgId !== orgId) return { ok: false, error: "not_found" };
  const o = d.fields;
  const claimedPatient = claim && claim.patientId ? String(claim.patientId).trim() : "";
  if (claimedPatient && o.patientId && claimedPatient !== String(o.patientId)) {
    return { ok: false, error: "patient_mismatch", message: "That order belongs to a different patient. Nothing was dispensed." };
  }
  if (o.status === "dispensed") return { ok: true, already: true };
  if (!isDispensable(Object.assign({ id: orderId }, o))) return { ok: false, error: "not_dispensable", status: o.status, kind: o.kind };
  const updates = [wUpdate(env, "q_orders/" + orderId, { status: "dispensed", dispensedAt: Date.now(), dispensedBy: actor || "", updatedAt: Date.now() })];
  if (o.tariffId) {
    try {
      const trf = await fsGet(env, "q_tariff/" + o.tariffId).catch(() => null);
      if (trf && trf.fields && typeof trf.fields.stock === "number") {
        const curStock = Number(trf.fields.stock) || 0;
        const decQty = Math.max(1, Number(o.qty) || 1);
        updates.push(wUpdate(env, "q_tariff/" + o.tariffId, { stock: Math.max(0, curStock - decQty), updatedAt: Date.now() }));
      }
    } catch (e) {}
  }
  await fsCommit(env, updates);
  await qAudit(env, { hospitalId: orgId, ticketId: o.patientId || "", actor: actor || "pharmacy", action: "order_dispense", meta: o.name || "" });
  return { ok: true };
}

/* OPD plan item 9: a refund. Money taken for something not delivered goes back - PAID orders only (the state
 * machine refuses anything else; a dispensed medicine is a return), always with a reason, written with the
 * read's updateTime as a precondition so two cashiers cannot refund one order twice, and audited. The
 * amount is the order's own, never typed. How GST applies to a refund is an accountant's sign-off
 * (docs/opd/OPD_PLAN_2026-09-24.md), so no tax line is invented here. */
export async function refundOrder(env, orgId, orderId, reason, actor) {
  const why = String(reason || "").trim();
  if (!why) return { ok: false, error: "reason_required", message: "Say why this is refunded." };
  const d = await fsGet(env, "q_orders/" + orderId).catch(() => null);
  if (!d || !d.fields || d.fields.orgId !== orgId) return { ok: false, error: "not_found" };
  const o = d.fields;
  if (o.status === "refunded") return { ok: true, already: true };
  if (!canOrderTransition(o.status, "refunded")) return { ok: false, error: "not_refundable", status: o.status, message: o.status === "dispensed" ? "This medicine was handed over. Record it as a return, not a refund." : "Only a paid order can be refunded." };
  const amount = Math.max(0, Math.round(Number(o.unitPrice) || 0)) * Math.max(1, Math.round(Number(o.qty) || 1));
  // How the bill was paid is read BEFORE anything is saved: a refund cannot be repeated to correct the books afterwards.
  let inv = null;
  try { inv = o.invoiceId ? await fsGet(env, "q_invoices/" + o.invoiceId) : null; }
  catch (e) { return { ok: false, error: "bill_unreadable", message: "The bill could not be read, so nothing was refunded. Try again." }; }
  try {
    await fsCommit(env, [wUpdate(env, "q_orders/" + orderId, { status: "refunded", refundAmount: amount, refundReason: why.slice(0, 200), refundedBy: actor || "", refundedAt: Date.now(), refundedUtcDay: utcDay(Date.now()), updatedAt: Date.now() }, { updateTime: d.updateTime })]);
  } catch (e) {
    if (e && e.code === "precondition") return { ok: false, error: "changed", message: "This order changed while you were refunding it. Reload and try again." };
    throw e;
  }
  await qAudit(env, { hospitalId: orgId, ticketId: o.patientId || "", actor: actor || "cashier", action: "order_refund", meta: (o.name || "") + " " + amount + " " + why.slice(0, 60) });
  if (amount > 0) {
    // Recorded as given back the way it was paid; a split bill's refund comes from the drawer.
    const paidBy = (inv && inv.fields && inv.fields.paidMethod) || "cash";
    await toBooks(env, orgId, { kind: "refund", id: orderId, amountPaise: amount, date: today(), method: paidBy === "split" ? "cash" : paidBy, payer: "patient" }, actor);
    await toBooks(env, orgId, { kind: "credit_note", id: orderId, amountPaise: amount, date: today(), category: "consultation", payer: "patient" }, actor);
  }
  return { ok: true, orderId, refundAmount: amount };
}

// ---- tariff (price catalog, integer paise) ----
/* The WHOLE Price list. Every bill prices from it, so a partial list is never returned: past TARIFF_CAP rows this throws,
 * and the screens say the Price list could not be read rather than billing the missing rows as "no price set". */
export async function listTariff(env, orgId) {
  const { rows, truncated } = await readAll(env, "q_tariff", { field: "orgId", value: orgId }, TARIFF_CAP);
  if (truncated) throw Object.assign(new Error("tariff_too_large"), { status: 507, detail: `More than ${TARIFF_CAP} Price list rows.` });
  return asOrders(rows).filter((t) => t.orgId === orgId && t.active !== false);
}
export async function upsertTariff(env, orgId, item, actor) {
  const v = validateTariff(item); if (!v.ok) return v;
  const id = item.id || uid("trf_", 16);
  const existing = item.id ? await fsGet(env, "q_tariff/" + id).catch(() => null) : null;
  const fields = Object.assign({ orgId, active: item.active !== false, updatedBy: actor || "", updatedAt: Date.now() }, v.item);
  await fsCommit(env, [existing ? wUpdate(env, "q_tariff/" + id, fields) : wCreate(env, "q_tariff/" + id, fields)]);
  /* A PRICE CHANGE IS AUDITED. Every other money action in this file leaves an audit row - raising an
   * invoice, taking a payment, dispensing - and changing what the hospital charges did not, so a price
   * quietly altered and then altered back left no trace at all. The row names who changed it, and the
   * price it had before, because "what did we charge for this last month" is the question it answers. */
  const before = existing && existing.fields ? existing.fields.price : null;
  await qAudit(env, {
    hospitalId: orgId, ticketId: "", actor: actor || "admin",
    action: existing ? "tariff_update" : "tariff_create",
    meta: `${fields.name} ${before == null ? "" : before + " -> "}${fields.price}${fields.active === false ? " (withdrawn)" : ""}` +
      // The tax position is part of what is charged, so a change to it is recorded the same way.
      ["hsnSac", "gstRate", "intensiveCare", "intensiveCareClass", "unitHours", "nonHealthcare"].filter((k) => k in fields).map((k) => ` ${k} ${existing && existing.fields && existing.fields[k] !== undefined ? existing.fields[k] + " -> " : ""}${fields[k]}`).join(""),
  });
  return { ok: true, id };
}

// ---- invoices (build from a patient's ordered items; mark-paid) ----
export async function createInvoice(env, orgId, patientId, actor) {
  const orders = await ordersForPatient(env, orgId, patientId, "ordered");
  if (!orders.length) return { ok: false, error: "no_billable_orders" };
  const inv = buildInvoice(orders);
  const id = uid("inv_");
  const writes = [wCreate(env, "q_invoices/" + id, { orgId, patientId, encounterId: orders[0].encounterId || "", lines: JSON.stringify(inv.lines), subtotal: inv.subtotal, discount: 0, total: inv.total, status: "open", paidMethod: "", createdBy: actor || "", createdAt: Date.now(), paidAt: 0 })];
  orders.forEach((o) => { if (canOrderTransition(o.status, "billed")) writes.push(wUpdate(env, "q_orders/" + o.id, { status: "billed", invoiceId: id, updatedAt: Date.now() })); });
  await fsCommit(env, writes);
  await qAudit(env, { hospitalId: orgId, ticketId: patientId, actor: actor || "cashier", action: "invoice_create", meta: String(inv.total) });
  if (inv.total > 0) await toBooks(env, orgId, { kind: "invoice_posted", id, amountPaise: inv.total, date: today(), category: "consultation", payer: "patient" }, actor);
  return { ok: true, id, invoice: Object.assign({ id, status: "open" }, inv) };
}
/* A paid bill gets its receipt number in the SAME commit as the payment, guarded by both read versions: two cashiers
 * can neither take the same number nor pay the same bill twice, and a failed payment uses up no number. */
export async function payInvoice(env, orgId, invoiceId, method, actor, split) {
  for (let i = 0; i < 20; i++) {
    try { return await payInvoiceOnce(env, orgId, invoiceId, method, actor, split); }
    catch (e) {
      if (!e || e.code !== "precondition") throw e;
      await new Promise((r) => setTimeout(r, 3 + Math.floor(Math.random() * 10)));
    }
  }
  throw Object.assign(new Error("receipt_number_contention"), { status: 503 });
}
async function payInvoiceOnce(env, orgId, invoiceId, method, actor, split) {
  const d = await fsGet(env, "q_invoices/" + invoiceId);
  if (!d || !d.fields || d.fields.orgId !== orgId) return { ok: false, error: "not_found" };
  if (d.fields.status === "paid") return { ok: true, already: true, receiptNo: d.fields.receiptNo || "" };
  const lines = JSON.parse(d.fields.lines || "[]");
  const paidAt = Date.now();
  // Split tender (Cash + UPI): the two parts must add up to the invoice total to the paise, so the
  // day-end report can never disagree with what was billed. Anything else is refused, unpaid.
  let paidMethod = method || "cash", paidSplit = "";
  if (paidMethod === "split") {
    const cash = Math.round(Number((split && split.cash) || 0));
    const upi = Math.round(Number((split && split.upi) || 0));
    if (!isFinite(cash) || !isFinite(upi) || cash < 0 || upi < 0 || cash + upi !== (d.fields.total || 0))
      return { ok: false, error: "split_mismatch", message: "Cash + UPI must add up to the invoice total." };
    paidSplit = JSON.stringify({ cash, upi });
  }
  const fy = financialYearOf(new Date(paidAt).toISOString());
  const seriesPath = "q_receipt_seq/" + sanitize(orgId + "-" + fy);
  const series = await fsGet(env, seriesPath);
  const n = (((series && series.fields && series.fields.n) || 0) | 0) + 1;
  const receiptNo = "RCP/" + fy + "/" + String(n).padStart(6, "0");
  const writes = [
    wUpdate(env, "q_invoices/" + invoiceId, Object.assign({ status: "paid", paidMethod, paidAt, paidUtcDay: utcDay(paidAt), receiptNo }, paidSplit ? { paidSplit } : {}), { updateTime: d.updateTime }),
    series ? wUpdate(env, seriesPath, { n }, { updateTime: series.updateTime }) : wCreate(env, seriesPath, { orgId, fy, n })
  ];
  lines.forEach((l) => { if (l.orderId) writes.push(wUpdate(env, "q_orders/" + l.orderId, { status: "paid", updatedAt: Date.now() })); });
  await fsCommit(env, writes);
  await qAudit(env, { hospitalId: orgId, ticketId: d.fields.patientId, actor: actor || "cashier", action: "invoice_pay", meta: paidSplit ? ("split cash:" + JSON.parse(paidSplit).cash + " upi:" + JSON.parse(paidSplit).upi) : paidMethod });
  // A split payment is two entries: its cash went to the drawer, its UPI to the bank.
  const parts = paidSplit ? Object.entries(JSON.parse(paidSplit)).map(([m, amt]) => [invoiceId + "-" + m, m, amt]) : [[invoiceId, paidMethod, d.fields.total]];
  for (const [bid, m, amt] of parts) if (amt > 0) await toBooks(env, orgId, { kind: "payment", id: bid, amountPaise: amt, date: today(), method: m, payer: "patient" }, actor);
  // Tell the VISIT the money is in. The cashier deliberately holds no queue capability - taking payment
  // is not queue authority - so this is emitted by the payment itself, not by a person clicking twice.
  // Only possible for orders the doctor raised from the EMR, which carry ticketId/sessionId; an order
  // typed straight into the billing station has no thread back to a queue ticket, and is skipped.
  try {
    const seen = [];
    for (const l of lines) {
      if (!l.orderId) continue;
      const od = await fsGet(env, "q_orders/" + l.orderId).catch(() => null);
      const f = od && od.fields;
      if (!f || !f.ticketId || !f.sessionId || seen.indexOf(f.ticketId) > -1) continue;
      seen.push(f.ticketId);
      const [sess, tkt] = await Promise.all([getSession(env, f.sessionId), getTicket(env, f.ticketId)]);
      if (sess && tkt) await appendTimeline(env, sess, tkt, "status", "Payment received - " + (paidSplit ? ("split cash:" + JSON.parse(paidSplit).cash + " upi:" + JSON.parse(paidSplit).upi) : paidMethod), actor || "Billing desk");
    }
  } catch (e) { /* the payment is already recorded; the visit note is best-effort */ }
  return { ok: true, receiptNo };
}
const splitOf = (f) => { try { return f.paidSplit ? JSON.parse(f.paidSplit) : null; } catch (e) { return null; } };
/* A patient's paid bills, newest first, for reprinting. A failed read throws: "no bills" is only said when it was read. */
export async function paidInvoices(env, orgId, patientId) {
  if (!patientId) return [];
  const { rows, truncated } = await readAll(env, "q_invoices", [{ field: "patientId", value: patientId }, { field: "status", value: "paid" }], QUEUE_CAP);
  if (truncated) throw Object.assign(new Error("invoices_too_many"), { status: 507 });
  return rows.filter((r) => r.fields && r.fields.orgId === orgId && r.fields.status === "paid")
    .map((r) => ({ id: r.id, receiptNo: r.fields.receiptNo || "", total: r.fields.total || 0, paidAt: r.fields.paidAt || 0, paidMethod: r.fields.paidMethod || "" }))
    .sort((a, b) => b.paidAt - a.paidAt);
}
/* What the printed receipt shows. Only print:true counts as a print (a preview does not), and the server, not the desk,
 * decides that a copy is a DUPLICATE. A line refunded since is marked, and an unreadable line fails the receipt rather than hide a refund. */
export async function issueReceipt(env, orgId, invoiceId, actor, print) {
  for (let i = 0; i < 20; i++) {
    const d = await fsGet(env, "q_invoices/" + invoiceId);
    if (!d || !d.fields || d.fields.orgId !== orgId) return { ok: false, error: "not_found" };
    const f = d.fields;
    if (f.status !== "paid") return { ok: false, error: "not_paid", message: "Only a paid bill has a receipt." };
    const lines = await Promise.all(JSON.parse(f.lines || "[]").map(async (l) => {
      const o = l.orderId ? await fsGet(env, "q_orders/" + l.orderId) : null;
      const refunded = o && o.fields && o.fields.orgId === orgId && o.fields.status === "refunded" ? Math.max(0, Number(o.fields.refundAmount) || 0) : 0;
      return { name: l.name || "", qty: l.qty || 1, unitPrice: l.unitPrice || 0, amount: l.amount || 0, refunded };
    }));
    const p = await getPatient(env, orgId, f.patientId);
    const prints = (f.receiptPrints | 0) + 1;
    if (print) try { await fsCommit(env, [wUpdate(env, "q_invoices/" + invoiceId, { receiptPrints: prints }, { updateTime: d.updateTime })]); }
    catch (e) { if (!e || e.code !== "precondition") throw e; await new Promise((r) => setTimeout(r, 3 + Math.floor(Math.random() * 10))); continue; }
    if (print) await qAudit(env, { hospitalId: orgId, ticketId: f.patientId, actor: actor || "cashier", action: "receipt_print", meta: (f.receiptNo || invoiceId) + " copy " + prints });
    return { ok: true, receipt: { id: invoiceId, receiptNo: f.receiptNo || "", paidAt: f.paidAt || 0, paidMethod: f.paidMethod || "", split: splitOf(f), total: f.total || 0, lines,
      refunded: lines.reduce((s, l) => s + l.refunded, 0), duplicate: prints > 1, patient: { id: f.patientId || "", name: (p && p.name) || "" } } };
  }
  throw Object.assign(new Error("receipt_contention"), { status: 503 });
}
export async function getInvoice(env, orgId, invoiceId) {
  const d = await fsGet(env, "q_invoices/" + invoiceId);
  if (!d || !d.fields || d.fields.orgId !== orgId) return null;
  return Object.assign({ id: invoiceId }, d.fields, { lines: JSON.parse(d.fields.lines || "[]") });
}
/* Paid revenue for the hospital's TODAY across the org, in rupees + the count of invoices paid today. Returns null when
 * billing is off, so the analytics dashboard simply hides the tile. offsetMinutes is the hospital's clock (the caller
 * resolves wardsynq.timeZone / utcOffsetMinutes); IST (330) only when the hospital set none.
 * It used to read the org's first 1,000 invoices ever and filter in JS, so from invoice 1,001 on today's takings read
 * as zero. Paid invoices carry paidUtcDay (the UTC date of paidAt): the local day touches at most two UTC dates, each
 * asked for by orgId AND paidUtcDay (equality only, no composite index), every page read, paidAt then bounds the day.
 * Past REVENUE_CAP invoices paid in one UTC day it throws rather than show a short total. Invoices paid before
 * paidUtcDay existed have none and are not counted: only the deploy day itself can be short. */
export const REVENUE_CAP = 20000;
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const dayBounds = (offsetMinutes) => {
  const off = (Number.isFinite(offsetMinutes) ? offsetMinutes : 330) * 60000;
  const now = Date.now(), dayStart = now - ((((now + off) % 86400000) + 86400000) % 86400000);
  return { dayStart, dayEnd: dayStart + 86400000, date: new Date(dayStart + off).toISOString().slice(0, 10) };
};
export async function revenueToday(env, orgId, offsetMinutes) {
  if (!billingEnabled(env) || !orgId) return null;
  const off = (Number.isFinite(offsetMinutes) ? offsetMinutes : 330) * 60000;
  const now = Date.now(), dayStart = now - ((((now + off) % 86400000) + 86400000) % 86400000), dayEnd = dayStart + 86400000;
  const days = [...new Set([utcDay(dayStart), utcDay(dayEnd - 1)])];
  let paise = 0, count = 0;
  for (const day of days) {
    const { rows, truncated } = await readAll(env, "q_invoices", [{ field: "orgId", value: orgId }, { field: "paidUtcDay", value: day }], REVENUE_CAP);
    if (truncated) throw Object.assign(new Error("revenue_too_many_invoices"), { status: 507, detail: `More than ${REVENUE_CAP} invoices paid on ${day}.` });
    rows.forEach((r) => { const f = r.fields || {}; if (f.orgId === orgId && f.status === "paid" && (f.paidAt || 0) >= dayStart && f.paidAt < dayEnd) { paise += (f.total || 0); count++; } });
  }
  return { revenueToday: Math.round(paise / 100), invoicesPaidToday: count };
}
/* The cashier's day-end shift report: today's PAID invoices grouped by tender (Cash, UPI, Card, Split),
 * plus a per-invoice list for reconciliation. Same day bounds + paging discipline as revenueToday: past
 * REVENUE_CAP invoices paid in one UTC day it throws rather than show a short total. Invoice rows carry
 * no patient identity (suffix + amount + method + time is enough to reconcile the drawer). */
const SHIFT_METHODS = ["cash", "upi", "card", "split"];
export async function shiftReport(env, orgId, offsetMinutes) {
  if (!billingEnabled(env) || !orgId) return null;
  const { dayStart, dayEnd, date } = dayBounds(offsetMinutes);
  const days = [...new Set([utcDay(dayStart), utcDay(dayEnd - 1)])];
  const byMethod = { cash: 0, upi: 0, card: 0, split: 0, other: 0 };
  const byCount = { cash: 0, upi: 0, card: 0, split: 0, other: 0 };
  const invoices = [];
  const seen = new Set();
  let paise = 0, count = 0;
  for (const day of days) {
    const { rows, truncated } = await readAll(env, "q_invoices", [{ field: "orgId", value: orgId }, { field: "paidUtcDay", value: day }], REVENUE_CAP);
    if (truncated) throw Object.assign(new Error("revenue_too_many_invoices"), { status: 507, detail: `More than ${REVENUE_CAP} invoices paid on ${day}.` });
    rows.forEach((r) => {
      const f = r.fields || {};
      if (f.orgId !== orgId || f.status !== "paid" || (f.paidAt || 0) < dayStart || f.paidAt >= dayEnd) return;
      // One invoice, one paidUtcDay: a page overlap must never count the same bill twice in a money report.
      if (!r.id || seen.has(r.id)) return;
      seen.add(r.id);
      const m = String(f.paidMethod || "");
      const key = SHIFT_METHODS.indexOf(m) > -1 ? m : "other";
      const tot = f.total || 0;
      byMethod[key] += tot; byCount[key]++; paise += tot; count++;
      let split = null;
      try { split = f.paidSplit ? JSON.parse(f.paidSplit) : null; } catch (e) { split = null; }
      invoices.push({ id: r.id, receiptNo: f.receiptNo || "", shortId: String(r.id || "").slice(-6).toUpperCase(), total: tot, paidMethod: m || "other", paidAt: f.paidAt || 0, split });
    });
  }
  invoices.sort((a, b) => (b.paidAt || 0) - (a.paidAt || 0));
  /* OPD plan item 9: the day's REFUNDS, netted. A drawer that counts takings and not what was handed back
   * never balances, and the gap reads as missing cash. Found by the refundedUtcDay refundOrder writes. */
  let refundPaise = 0, refundCount = 0;
  const seenR = new Set();
  for (const day of days) {
    const { rows } = await readAll(env, "q_orders", [{ field: "orgId", value: orgId }, { field: "refundedUtcDay", value: day }], REVENUE_CAP);
    rows.forEach((r) => {
      const f = r.fields || {};
      if (f.orgId !== orgId || f.status !== "refunded" || (f.refundedAt || 0) < dayStart || f.refundedAt >= dayEnd || !r.id || seenR.has(r.id)) return;
      seenR.add(r.id); refundPaise += Math.max(0, Number(f.refundAmount) || 0); refundCount++;
    });
  }
  return { date, total: paise, count, byMethod, byCount, invoices, refunds: { total: refundPaise, count: refundCount }, net: paise - refundPaise };
}
