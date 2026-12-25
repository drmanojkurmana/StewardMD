/* functions/_public_page.js - the clinic's public page (PURE).
 * Only what the admin types for this page lives here. Nothing is ever copied in from staff,
 * patients, tickets, ids, codes or emails, and the registration number is not shown in v1.
 * There is no online booking: small clinics have no appointments yet, so no booking button. */
export const ABOUT_MAX = 400;
export const DOCTORS_MAX = 20;
export const CONFIRM_TEXT = "Anyone on the internet can see this page.";

const RESERVED = new Set(["admin","api","app","assets","billing","blog","c","clinic","clinics","contact","dashboard","delete","edit","help","home","index","login","logout","mail","new","opd","privacy","public","queue","ref","robots","settings","sitemap","static","stewardmd","support","tele","terms","vendor","verify","wardsynq","www","add","followcare","subscribe","validation","opd-display","clinic-billing","realapp"]);
const MAP_HOSTS = new Set(["www.google.com","maps.google.com","maps.app.goo.gl","google.com"]);
const s = (v) => (v == null ? "" : String(v));
const trimLim = (v, n) => s(v).replace(/[\r\n\t]+/g, " ").trim().slice(0, n);

export function slugProblem(slug) {
  const v = s(slug);
  if (v.length < 3 || v.length > 60) return "Page address must be 3 to 60 characters.";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v)) return "Page address can use only small letters, numbers and single hyphens, and cannot start or end with a hyphen.";
  if (RESERVED.has(v)) return "That page address is reserved. Choose another.";
  return "";
}
export function mapUrlProblem(raw) {
  const v = s(raw).trim();
  if (!v) return "";
  let u;
  try { u = new URL(v); } catch (e) { return "Map link is not a web address."; }
  if (u.protocol !== "https:") return "Map link must start with https://.";
  if (!MAP_HOSTS.has(u.hostname.toLowerCase())) return "Map link must be a Google Maps link.";
  if (u.hostname.toLowerCase() === "www.google.com" || u.hostname.toLowerCase() === "google.com") {
    if (!u.pathname.startsWith("/maps")) return "Map link must be a Google Maps link.";
  }
  return "";
}
function phoneProblem(v) {
  const t = s(v).trim();
  if (!t) return "";
  return /^[+0-9][0-9 ()-]{5,31}$/.test(t) ? "" : "Enter a phone number with digits only, spaces or hyphens.";
}
export function normalizePublicPage(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const docs = Array.isArray(r.doctors) ? r.doctors.slice(0, DOCTORS_MAX) : [];
  return {
    published: r.published === true,
    slug: s(r.slug).trim().toLowerCase(),
    name: trimLim(r.name, 120),
    about: s(r.about == null ? "" : r.about).replace(/\r\n/g, "\n").trim().slice(0, ABOUT_MAX),
    address: trimLim(r.address, 300),
    mapUrl: s(r.mapUrl).trim().slice(0, 500),
    phone: trimLim(r.phone, 32),
    whatsapp: trimLim(r.whatsapp, 32),
    doctors: docs.map((d) => {
      const x = d && typeof d === "object" ? d : {};
      return { name: trimLim(x.name, 80), qualification: trimLim(x.qualification, 80), speciality: trimLim(x.speciality, 80), days: trimLim(x.days, 80), hours: trimLim(x.hours, 80) };
    }).filter((d) => d.name || d.qualification || d.speciality || d.days || d.hours),
  };
}
/* Strict save-time check. Returns { ok, value, errors } - nothing is saved when ok is false. */
export function validatePublicPage(raw) {
  const errors = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, value: null, errors: { page: "Send the public page details." } };
  if (raw.doctors !== undefined && !Array.isArray(raw.doctors)) errors.doctors = "Doctors must be a list.";
  if (Array.isArray(raw.doctors) && raw.doctors.length > DOCTORS_MAX) errors.doctors = "At most 20 doctors can be listed.";
  const v = normalizePublicPage(raw);
  // Length checks run on the typed value, not the trimmed copy, so an over-long field is refused, not cut.
  if (s(raw.about).length > ABOUT_MAX) errors.about = "About must be at most 400 characters.";
  if (s(raw.name).length > 120) errors.name = "Clinic name is too long.";
  if (s(raw.address).length > 300) errors.address = "Address is too long.";
  if (!v.name) errors.name = "Enter the clinic name for this page.";
  if (v.slug) { const p = slugProblem(v.slug); if (p) errors.slug = p; }
  const mp = mapUrlProblem(raw.mapUrl); if (mp) errors.mapUrl = mp;
  const pp = phoneProblem(raw.phone); if (pp) errors.phone = pp;
  const wp = phoneProblem(raw.whatsapp); if (wp) errors.whatsapp = wp;
  (Array.isArray(raw.doctors) ? raw.doctors : []).forEach((d, i) => {
    if (!d || typeof d !== "object") { errors.doctors = "Each doctor needs a name."; return; }
    if (!s(d.name).trim()) errors.doctors = "Each doctor needs a name.";
    for (const k of ["name","qualification","speciality","days","hours"]) if (s(d[k]).length > 80) errors.doctors = "Doctor details are too long (80 characters each).";
  });
  return { ok: !Object.keys(errors).length, value: v, errors };
}
export function esc(v) {
  return s(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
export function jsonLdSafe(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
/* wa.me needs the country code; a bare 10-digit Indian mobile gets 91. */
export function waNumber(v) { const d = s(v).replace(/\D/g, "").replace(/^0+/, ""); return /^[6-9]\d{9}$/.test(d) ? "91" + d : d; }
/* Off until the owner decides who may publish: any account could otherwise publish under a known hospital's name. */
export function publishingOn(env) { return !!env && String(env.PUBLIC_CLINIC_PAGES || "") === "1"; }
export function publicUrl(origin, slug) { return String(origin || "").replace(/\/+$/, "") + "/c/" + encodeURIComponent(slug); }

export function renderPublicPage(page, opts) {
  const p = normalizePublicPage(page);
  const o = opts || {};
  const title = p.name || "Clinic";
  const desc = p.about || p.name;
  const ld = { "@context": "https://schema.org", "@type": "MedicalClinic", name: p.name, description: p.about || undefined, address: p.address || undefined, telephone: p.phone || undefined, url: o.publicUrl || undefined };
  const tel = p.phone ? '<a class="btn" href="tel:' + esc(p.phone.replace(/\s/g, "")) + '">Call the clinic</a>' : "";
  const waNum = waNumber(p.whatsapp);
  const wa = waNum ? '<a class="btn alt" href="https://wa.me/' + esc(waNum) + '">WhatsApp</a>' : "";
  const map = p.mapUrl && !mapUrlProblem(p.mapUrl) ? '<a class="btn alt" href="' + esc(p.mapUrl) + '">Map and directions</a>' : "";
  const doctors = p.doctors.length ? '<section><h2>Doctors</h2>' + p.doctors.map((d) =>
    '<div class="doc"><div class="dn">' + esc(d.name) + (d.qualification ? ' <span>' + esc(d.qualification) + "</span>" : "") + "</div>" +
    (d.speciality ? '<div>' + esc(d.speciality) + "</div>" : "") +
    ((d.days || d.hours) ? '<div class="mut">' + esc([d.days, d.hours].filter(Boolean).join(", ")) + "</div>" : "") + "</div>").join("") + "</section>" : "";
  const logo = o.logoUrl ? '<img class="logo" src="' + esc(o.logoUrl) + '" alt="">' : "";
  return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    "<title>" + esc(title) + "</title>" +
    '<meta name="description" content="' + esc(desc) + '">' +
    '<script type="application/ld+json">' + jsonLdSafe(ld) + "</script>" +
    "<style>" + CSS + "</style></head><body><main class=\"wrap\">" +
    logo + "<h1>" + esc(p.name) + "</h1>" +
    (p.about ? '<p class="about">' + esc(p.about) + "</p>" : "") +
    (p.address ? '<p class="addr">' + esc(p.address) + "</p>" : "") +
    '<div class="actions">' + tel + wa + map + "</div>" +
    doctors +
    '<p class="note">Timings can change. Call before you travel.</p>' +
    "</main></body></html>";
}
const CSS = ":root{color-scheme:light dark;--bg:#f6f7f5;--card:#fff;--ink:#14202b;--mut:#5a7184;--line:#d7dee3;--acc:#0a7556;--on:#fff}" +
"@media(prefers-color-scheme:dark){:root{--bg:#0d1b26;--card:#132030;--ink:#e8edf2;--mut:#9bb0c2;--line:#2a3d4f;--acc:#3ecf9a;--on:#06281d}}" +
"*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;padding:20px 16px 48px;-webkit-tap-highlight-color:transparent}" +
".wrap{max-width:640px;margin:0 auto}.logo{max-height:56px;max-width:180px;object-fit:contain;display:block;margin-bottom:12px}" +
"h1{font-size:28px;line-height:1.2;margin:0 0 10px}h2{font-size:18px;margin:22px 0 8px}.about{white-space:pre-line}.addr,.mut{color:var(--mut)}" +
".actions{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 18px;border-radius:10px;background:var(--acc);color:var(--on);text-decoration:none;font-weight:600;touch-action:manipulation}.btn.alt{background:var(--card);color:var(--ink);border:1px solid var(--line)}.btn:focus-visible{outline:3px solid var(--acc);outline-offset:2px}" +
".doc{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:8px 0}.dn{font-weight:700}.dn span{font-weight:400;color:var(--mut)}.note{color:var(--mut);font-size:14px;margin-top:24px}";
export const RESERVED_SLUGS = RESERVED;
