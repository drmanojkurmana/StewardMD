/* functions/c/[slug].js - GET /c/<slug>, the clinic's public page.
 * Server-rendered, no script, no cookies, no tracking. Only org.publicPage is shown: nothing is
 * copied from staff, patients, tickets, ids, codes or emails. Unpublished and unknown slugs get
 * the identical 404. This path must stay allowed in functions/_middleware.js. No booking in v1. */
import { fsGet } from "../_fbfirestore.js";
import * as M from "../_opd_org.js";
import { brandingFor } from "../_clinic_branding.js";
import { renderPublicPage, normalizePublicPage, publishingOn } from "../_public_page.js";

const NOT_FOUND = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex,nofollow\"><title>Not found</title></head><body><p>Not found</p></body></html>";
function notFound() {
  return new Response(NOT_FOUND, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" } });
}
export async function onRequest(context) {
  const { request, env, params } = context;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { "content-type": "text/plain", allow: "GET, HEAD", "cache-control": "no-store" } });
  if (!publishingOn(env)) return notFound();
  let slug = "";
  try { slug = decodeURIComponent(String((params && params.slug) || "")).trim().toLowerCase(); } catch (e) { return notFound(); }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 60) return notFound();
  try {
    const reg = await fsGet(env, "q_public_slugs/" + slug);
    const orgId = reg && reg.fields && reg.fields.orgId ? String(reg.fields.orgId) : "";
    if (!orgId) return notFound();
    const d = await fsGet(env, "q_orgs/" + orgId);
    if (!d || (d.fields && d.fields.deleted)) return notFound();
    const org = M.org(Object.assign({ id: orgId }, d.fields));
    const page = normalizePublicPage(org.publicPage);
    if (!page.published || page.slug !== slug) return notFound();
    let logoUrl = "";
    try { const b = await brandingFor(env, orgId); if (b && b.clinicLogo) logoUrl = b.clinicLogo; } catch (e) {}
    const url = new URL(request.url);
    const html = renderPublicPage(page, { logoUrl, publicUrl: url.origin + "/c/" + slug });
    return new Response(request.method === "HEAD" ? null : html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "index, follow", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" } });
  } catch (e) { return notFound(); }
}
