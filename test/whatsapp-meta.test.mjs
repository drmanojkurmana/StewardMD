/* The Meta Cloud API sender: approved templates only, never free text, and a refusal reads as a failure so SMS can take over.
 * node --test --experimental-test-module-mocks test/whatsapp-meta.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";

import { sendWhatsApp, waConfigured, WA_TEMPLATES, META_PHONE_ID } from "../functions/_followcare_whatsapp.js";
import { waSpec } from "../functions/_queue_notify.js";
import { deliverOtp } from "../functions/_phone_otp.js";
import { sendPatientMessage } from "../functions/_followcare_dispatch.js";
import { templateBody } from "../scripts/wa-templates.mjs";

const ENV = { FOLLOWCARE_WA_PROVIDER: "meta", META_WA_TOKEN: "test-token" };
const ACCEPTED = { messages: [{ id: "wamid.1", message_status: "accepted" }] };
const REFUSED = { error: { code: 132001, message: "Template name does not exist" } };
async function withFetch(answer, fn) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); const [status, j] = answer(String(url)); return new Response(JSON.stringify(j), { status }); };
  try { return { r: await fn(), calls }; } finally { globalThis.fetch = real; }
}
const meta = (calls) => calls.filter((c) => c.url.includes("graph.facebook.com")).map((c) => JSON.parse(c.init.body));

test("not configured without the token", () => {
  assert.equal(waConfigured({ FOLLOWCARE_WA_PROVIDER: "meta" }), false);
  assert.equal(waConfigured(ENV), true);
});

test("a sign-in code goes as the authentication template, with the code in the body and on the button", async () => {
  const { r, calls } = await withFetch(() => [200, ACCEPTED], () => deliverOtp(ENV, { phone: "919876543210", code: "123456" }));
  assert.deepEqual(r, { ok: true, channel: "whatsapp" });
  assert.equal(calls[0].url, `https://graph.facebook.com/v26.0/${META_PHONE_ID}/messages`);
  assert.equal(calls[0].init.headers.Authorization, "Bearer test-token");
  const b = meta(calls)[0];
  assert.equal(b.to, "919876543210");
  assert.deepEqual(b.template, { name: "smd_otp", language: { code: "en" }, components: [
    { type: "body", parameters: [{ type: "text", text: "123456" }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "123456" }] }] });
});

test("a refused code falls back to SMS", async () => {
  const env = { ...ENV, FOLLOWCARE_SMS_PROVIDER: "twofactor", TWOFACTOR_API_KEY: "k" };
  const { r } = await withFetch((u) => (u.includes("graph.facebook.com") ? [400, REFUSED] : [200, { Status: "Success", Details: "1" }]),
    () => deliverOtp(env, { phone: "919876543210", code: "123456" }));
  assert.deepEqual(r, { ok: true, channel: "sms", fellBack: true });
});

test("no template, a blank slot or a wrong count is never sent", async () => {
  for (const [wa, reason] of [[undefined, "no_wa_template"], [{ key: "q_next", slots: ["OPD", "", "https://x"] }, "template_mismatch"], [{ key: "q_next", slots: ["OPD"] }, "template_mismatch"]]) {
    const { r, calls } = await withFetch(() => [200, ACCEPTED], () => sendWhatsApp(ENV, { toE164: "9876543210", body: "free text", wa }));
    assert.equal(r.reason, reason); assert.equal(calls.length, 0);
  }
});

test("newlines and runs of spaces are flattened (the day close has several lines)", async () => {
  const { r, calls } = await withFetch(() => [200, ACCEPTED], () => sendWhatsApp(ENV, { toE164: "9876543210", wa: { key: "day_close", slots: ["A\nB\t C     D"] } }));
  assert.equal(r.ok, true);
  assert.equal(meta(calls)[0].template.components[0].parameters[0].text, "A B C D");
});

test("every queue event fills its template, with or without a token or an estimate", async () => {
  for (const ev of ["registered", "ahead5", "ahead2", "next", "delayed", "complete"]) {
    const { r } = await withFetch(() => [200, ACCEPTED], () => sendWhatsApp(ENV, { toE164: "9876543210", wa: waSpec(ev, "OPD", "", 0, "", "https://stewardmd.in/queue?t=x") }));
    assert.equal(r.ok, true, ev);
  }
});

test("FollowCare: a WhatsApp refusal with no SMS set up reports WhatsApp's failure, not a send", async () => {
  const { r, calls } = await withFetch(() => [400, REFUSED],
    () => sendPatientMessage({ ...ENV, FOLLOWCARE_MSG_CHANNEL: "whatsapp" }, { episodeId: "e", hospitalId: "h", _phi: {} }, "x", { phone: "919876543210", link: "https://l", wa: { key: "fc_checkin", slots: ["https://l"] } }));
  assert.equal(r.ok, false); assert.equal(r.reason, "PROVIDER_REFUSED"); assert.equal(meta(calls).length, 1);
});

test("no template carries patient data, and the OTP template is the one approved in Meta", () => {
  assert.equal(WA_TEMPLATES.otp.name, "smd_otp");
  assert.equal(WA_TEMPLATES.otp.existing, true);
  assert.equal(WA_TEMPLATES.staff_ambulance.eg.length, 2);   // case reference + time only
  assert.equal(WA_TEMPLATES.staff_ambulance.name, "smd_staff_ambulance_alert");   // deleted-name cooldown in Meta
  assert.equal(WA_TEMPLATES.day_close.eg.length, 1);          // date only, no counts/collections
  const all = JSON.stringify(WA_TEMPLATES);
  for (const phi of ["Breathlessness", "Sample Patient", "919800000000", "Rs 21,000", "Collected:"]) assert.ok(!all.includes(phi), phi);
});

test("the table obeys Meta's template rules", () => {
  const names = Object.values(WA_TEMPLATES).map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const t of Object.values(WA_TEMPLATES)) {
    if (t.auth) { assert.equal(templateBody(t).category, "AUTHENTICATION"); continue; }
    const slots = [...t.text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => +m[1]);
    assert.deepEqual(slots, t.eg.map((_, i) => i + 1), t.name);
    assert.ok(!/^\{\{|\}\}$/.test(t.text), t.name + " starts or ends with a slot");
  }
});
