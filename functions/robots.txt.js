/* functions/robots.txt.js — Dynamic robots.txt when SEO_PAGES_ON === "1".
 * ==============================================================================
 * When SEO_PAGES_ON !== "1", falls through to context.next() so the static
 * root robots.txt is served completely unchanged.
 */
import { CANONICAL_ORIGIN, isSeoPagesEnabled, isPreviewHost } from "./_ref_page.js";

export function buildRobotsTxt({ preview = false } = {}) {
  if (preview) {
    return "User-agent: *\nDisallow: /\n";
  }
  return (
    "User-agent: *\n" +
    "Allow: /\n" +
    "Allow: /ref/calculators/\n" +
    "Allow: /ref/drugs/\n" +
    "Allow: /ref/antibiogram/\n\n" +
    `Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml\n`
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
  const body = buildRobotsTxt({ preview });
  const headers = {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff",
  };
  if (preview) headers["x-robots-tag"] = "noindex, nofollow";
  return new Response(method === "HEAD" ? null : body, { status: 200, headers });
}
