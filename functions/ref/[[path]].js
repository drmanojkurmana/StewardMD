/* functions/ref/[[path]].js — Public reference pages route handler.
 * ==============================================================================
 * Serves GET/HEAD for:
 *   /ref/calculators/<id>
 *   /ref/drugs/<slug>
 *   /ref/antibiogram/<state>
 * ONLY when env.SEO_PAGES_ON === "1". When off (or unknown path), returns 404.
 */
import {
  isSeoPagesEnabled,
  isPreviewHost,
  parseRefPath,
  resolveRefEntry,
  renderRefResponse,
} from "../_ref_page.js";

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  if (!isSeoPagesEnabled(env)) {
    return notFound();
  }

  const method = request.method;
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        allow: "GET, HEAD",
        "cache-control": "no-store",
      },
    });
  }

  const url = new URL(request.url);
  const parsed = parseRefPath(url.pathname);
  if (!parsed) return notFound();

  const entry = resolveRefEntry(parsed.kind, parsed.slug);
  if (!entry) return notFound();

  return renderRefResponse(entry, {
    preview: isPreviewHost(url),
    headOnly: method === "HEAD",
  });
}
