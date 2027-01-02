/* StewardMD ResearchMD "Read Any Paper" (admin only) — POST /api/research/read-any-paper
 *
 * Specific Pages Function route; it takes precedence over the research
 * catch-all ([[path]].js) for this exact path. Admin gate is the real one:
 * ownerOK from functions/_adminauth.js (verified owner Firebase login or
 * legacy admin token). Rate limited with the shared limiter. SCI-Bot free
 * search/browse proxy logic lives in ./_scibot.js.
 */
import { ownerOK } from "../../_adminauth.js";
import { hitLimit, clientIp } from "../../_ratelimit.js";
import { makeScibotHandler } from "./_scibot.js";

const handle = makeScibotHandler({ ownerOK, hitLimit, clientIp });

export async function onRequest(context) {
  return handle(context);
}
