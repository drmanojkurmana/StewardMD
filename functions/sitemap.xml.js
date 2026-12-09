/* functions/sitemap.xml.js — Dynamic sitemap.xml when SEO_PAGES_ON === "1".
 * ==============================================================================
 * When SEO_PAGES_ON !== "1", falls through to context.next() so the static
 * root sitemap.xml is served completely unchanged.
 */
import { REF_CALCULATORS, REF_DRUGS, REF_ANTIBIOGRAM } from "./_ref_data.js";
import { CANONICAL_ORIGIN, isSeoPagesEnabled, isPreviewHost } from "./_ref_page.js";

const CORE_URLS = [
  { path: "/", lastmod: "2026-08-15", changefreq: "weekly", priority: "1.0" },
  { path: "/privacy", lastmod: "2026-08-15", changefreq: "monthly", priority: "0.5" },
  { path: "/terms", lastmod: "2026-08-15", changefreq: "monthly", priority: "0.5" },
  { path: "/disclaimer", lastmod: "2026-08-15", changefreq: "monthly", priority: "0.4" },
  { path: "/support", lastmod: "2026-08-15", changefreq: "monthly", priority: "0.4" },
  { path: "/refunds", lastmod: "2026-08-15", changefreq: "monthly", priority: "0.4" },
];

function xmlEsc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function urlNode(loc, lastmod, changefreq, priority) {
  return (
    `  <url>\n` +
    `    <loc>${xmlEsc(loc)}</loc>\n` +
    `    <lastmod>${xmlEsc(lastmod)}</lastmod>\n` +
    `    <changefreq>${xmlEsc(changefreq)}</changefreq>\n` +
    `    <priority>${xmlEsc(priority)}</priority>\n` +
    `  </url>`
  );
}

export function buildSitemapXml() {
  const nodes = [];
  for (const u of CORE_URLS) {
    nodes.push(urlNode(CANONICAL_ORIGIN + u.path, u.lastmod, u.changefreq, u.priority));
  }
  for (const c of Object.values(REF_CALCULATORS)) {
    nodes.push(urlNode(`${CANONICAL_ORIGIN}/ref/calculators/${c.id}`, c.lastReviewed, "monthly", "0.7"));
  }
  for (const d of Object.values(REF_DRUGS)) {
    nodes.push(urlNode(`${CANONICAL_ORIGIN}/ref/drugs/${d.slug}`, d.lastReviewed, "monthly", "0.7"));
  }
  for (const a of Object.values(REF_ANTIBIOGRAM)) {
    nodes.push(urlNode(`${CANONICAL_ORIGIN}/ref/antibiogram/${a.slug}`, a.lastReviewed, "monthly", "0.8"));
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    nodes.join("\n") +
    `\n</urlset>\n`
  );
}

export async function onRequest(context) {
  const { request, env, next } = context;
  if (!isSeoPagesEnabled(env)) {
    return next();
  }
  const method = request.method;
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { "content-type": "text/plain; charset=utf-8", allow: "GET, HEAD", "cache-control": "no-store" },
    });
  }
  const preview = isPreviewHost(new URL(request.url));
  const xml = buildSitemapXml();
  const headers = {
    "content-type": "application/xml; charset=utf-8",
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff",
  };
  if (preview) headers["x-robots-tag"] = "noindex, nofollow";
  return new Response(method === "HEAD" ? null : xml, { status: 200, headers });
}
