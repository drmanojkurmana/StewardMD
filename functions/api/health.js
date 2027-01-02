/* GET /api/health — unauthenticated deploy probe. Minimised (secfix 2026-12-21): no version. */
export async function onRequestGet() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
