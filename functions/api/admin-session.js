/* Admin page session: exchange a verified owner Firebase ID token for an HttpOnly
 * cookie the Pages middleware checks before serving ANY /admin/* file. The token
 * itself expires in ~1h; the admin page re-posts a fresh one while signed in. */
import { ownerOK } from "../_adminauth.js";
const COOKIE = "smd_admin";
export async function onRequestPost({ request, env }) {
  let tok = "";
  try { tok = String((await request.json()).idToken || ""); } catch (e) {}
  if (!tok) return Response.json({ ok: false }, { status: 400 });
  const probe = new Request(request.url, { headers: { Authorization: "Bearer " + tok } });
  if (!(await ownerOK(probe, env))) return Response.json({ ok: false }, { status: 403 });
  return Response.json({ ok: true }, { headers: {
    "cache-control": "no-store",
    "Set-Cookie": COOKIE + "=" + encodeURIComponent(tok) + "; Path=/admin; Max-Age=3300; HttpOnly; Secure; SameSite=Strict",
  }});
}
export async function onRequestDelete() {
  return Response.json({ ok: true }, { headers: {
    "cache-control": "no-store",
    "Set-Cookie": COOKIE + "=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict",
  }});
}
