/* Submits WA_TEMPLATES (functions/_followcare_whatsapp.js) to Meta for approval, or lists their status.
 *   node scripts/wa-templates.mjs                 print what would be submitted (no network)
 *   node scripts/wa-templates.mjs --status        list each template's review status
 *   node scripts/wa-templates.mjs --submit        submit the ones Meta does not have yet
 * Needs META_WA_TOKEN (whatsapp_business_management) and WABA_ID (WhatsApp Business account id) in the environment.
 * Templates marked existing (smd_otp, already APPROVED) are never resubmitted. smd_staff_ambulance was
 * deleted in Meta for carrying patient data; the generic case-reference version is smd_staff_ambulance_alert
 * (deleted-name cooldown), already submitted and PENDING. */
import { WA_TEMPLATES, META_API_VERSION } from "../functions/_followcare_whatsapp.js";

export function templateBody(t) {
  if (t.auth) return { name: t.name, language: "en", category: "AUTHENTICATION", components: [
    { type: "BODY", add_security_recommendation: true }, { type: "FOOTER", code_expiration_minutes: 10 },
    { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE" }] }] };
  const body = { type: "BODY", text: t.text };
  if (t.eg.length) body.example = { body_text: [t.eg] };
  return { name: t.name, language: "en", category: "UTILITY", components: [body] };
}

async function main(mode) {
  const all = Object.values(WA_TEMPLATES);
  if (mode !== "--status" && mode !== "--submit") { console.log(JSON.stringify(all.map(templateBody), null, 2)); return; }
  const { META_WA_TOKEN, WABA_ID } = process.env;
  if (!META_WA_TOKEN || !/^\d+$/.test(WABA_ID || "")) throw new Error("Set META_WA_TOKEN and WABA_ID first.");
  const url = `https://graph.facebook.com/${META_API_VERSION}/${WABA_ID}/message_templates`;
  const call = async (u, init) => {
    const r = await fetch(u, { ...init, headers: { Authorization: `Bearer ${META_WA_TOKEN}`, "Content-Type": "application/json" } });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ? `${j.error.code} ${j.error.error_user_msg || j.error.message}` : `HTTP ${r.status}`);
    return j;
  };
  const have = {};
  for (const t of (await call(`${url}?fields=name,status,language,rejected_reason&limit=200`)).data) if (t.language === "en") have[t.name] = t;
  for (const t of all) {
    if (t.existing && mode === "--submit") { console.log(t.name, "already in Meta, skipped"); continue; }
    const h = have[t.name];
    if (h || mode === "--status") { console.log(t.name, h ? h.status : "NOT SUBMITTED", h && h.status === "REJECTED" ? h.rejected_reason : ""); continue; }
    try { console.log(t.name, "submitted:", (await call(url, { method: "POST", body: JSON.stringify(templateBody(t)) })).status); }
    catch (e) { console.log(t.name, "FAILED:", e.message); process.exitCode = 1; }
  }
}
if (import.meta.url === new URL(process.argv[1], "file:").href) main(process.argv[2]).catch((e) => { console.error(e.message); process.exitCode = 1; });
