/* scripts/check-wardsynq-deploy.mjs - are wardsynq.com and stewardmd.in running the same code?
 *
 * Reads wardsynq.com/build.json (written by scripts/wardsynq-build-stamp.mjs), then for every script and style in it
 * asks stewardmd.in for the same path and compares the bytes. stewardmd.in refuses some files on purpose (its app
 * bundle is not public); those are compared with this checkout instead, and said so. Read only: GETs of public files.
 *
 *   node scripts/check-wardsynq-deploy.mjs
 * Exit 0 the same, 1 different, 2 could not tell (no stamp, or a site did not answer). Never deploys.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { sha } from "./wardsynq-build-stamp.mjs";

const ROOT = new URL("../", import.meta.url);
const local = (p) => { try { return sha(readFileSync(new URL("." + p, ROOT))); } catch (e) { return null; } };

export async function check({ site = "https://wardsynq.com", server = "https://stewardmd.in", get = fetch, localHash = local, bust = Date.now() } = {}) {
  let stamp = null;
  try {
    const r = await get(site + "/build.json?check=" + bust, { redirect: "manual" });
    // A build from before the stamp answers with the sign-in page, not a 404: only JSON with files counts.
    if (r.ok) stamp = JSON.parse(await r.text());
  } catch (e) { stamp = null; }
  if (!stamp || !stamp.files || !Object.keys(stamp.files).length) return { code: 2, stamp: null, different: [], unreachable: [], checkout: [] };
  const different = [], unreachable = [], checkout = [], paths = Object.keys(stamp.files);
  const one = async (p) => {
    try {
      const r = await get(server + p + "?check=" + bust, { redirect: "manual" });
      const type = (r.headers.get("content-type") || "").toLowerCase();
      if (r.status === 200 && !type.includes("text/html")) {
        if (sha(Buffer.from(await r.arrayBuffer())) !== stamp.files[p]) different.push(p);
      } else if (r.status === 404 || r.status === 200) {
        checkout.push(p);
        if (localHash(p) !== stamp.files[p]) different.push(p);
      } else unreachable.push(p);
    } catch (e) { unreachable.push(p); }
  };
  for (let i = 0; i < paths.length; i += 6) await Promise.all(paths.slice(i, i + 6).map(one));
  return { code: different.length ? 1 : unreachable.length ? 2 : 0, stamp, different: different.sort(), unreachable: unreachable.sort(), checkout: checkout.sort() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await check();
  if (!r.stamp) console.log("wardsynq.com has no build.json. It was published before the stamp existed, or did not answer. Publish it again, then re-run.");
  else {
    console.log("wardsynq.com build " + r.stamp.build + ", built " + r.stamp.builtAt + ", " + Object.keys(r.stamp.files).length + " scripts and styles");
    if (r.checkout.length) console.log(r.checkout.length + " not public on stewardmd.in, compared with this checkout instead");
    if (r.unreachable.length) console.log("Could not read from stewardmd.in: " + r.unreachable.join(", "));
    if (r.different.length) console.log("DIFFERENT, so wardsynq.com needs publishing again:\n  " + r.different.join("\n  "));
    if (r.code === 0) console.log("Same files on both sites.");
  }
  process.exit(r.code);
}
