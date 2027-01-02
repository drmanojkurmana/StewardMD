/* test/wardsynq-site-build.test.mjs - the wardsynq.com build holds every file its pages ask for.
 *
 * Runs the REAL scripts/build-wardsynq-site.sh (--deploy only with a stand-in for npx, so nothing is published) in a throwaway root whose entries link to this
 * checkout, then reads the output. Fonts and oncology templates are stood in for when this checkout does not have
 * them (sparse worktrees). Found 2026-12-28: the barcode, QR, NFC and scanner scripts opd.html loads were not in the
 * build, and Pages answers a missing path with the sign-in page, so nothing reported it.
 *
 * node --test test/wardsynq-site-build.test.mjs
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync, copyFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { check } from "../scripts/check-wardsynq-deploy.mjs";
import { sha } from "../scripts/wardsynq-build-stamp.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const tmp = mkdtempSync(path.join(tmpdir(), "wsq-build-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const STAND_IN = new Set(["assets", "kb", "scripts", "dist-wardsynq", ".git", "node_modules"]);
for (const n of readdirSync(REPO)) if (!STAND_IN.has(n)) symlinkSync(path.join(REPO, n), path.join(tmp, n));
mkdirSync(path.join(tmp, "scripts"));
for (const f of ["build-wardsynq-site.sh", "wardsynq-build-stamp.mjs"]) copyFileSync(path.join(REPO, "scripts", f), path.join(tmp, "scripts", f));
mkdirSync(path.join(tmp, "assets/fonts"), { recursive: true }); mkdirSync(path.join(tmp, "kb/protocols"), { recursive: true });
const FONTS = ["source-sans-3", "source-sans-3-ext", "inter-variable", "material-symbols-rounded"];
const realFonts = path.join(REPO, "assets/fonts");
const fontNames = existsSync(realFonts) ? readdirSync(realFonts).filter((f) => f.endsWith(".woff2")) : FONTS.map((f) => f + ".woff2");
for (const f of fontNames) writeFileSync(path.join(tmp, "assets/fonts", f), "font");
writeFileSync(path.join(tmp, "kb/protocols/index.json"), "{}");

execFileSync("bash", [path.join(tmp, "scripts/build-wardsynq-site.sh")], { stdio: "pipe" });
const OUT = path.join(tmp, "dist-wardsynq");
const files = readdirSync(OUT, { recursive: true }).map((f) => String(f).split(path.sep).join("/"));
const read = (f) => readFileSync(path.join(OUT, f), "utf8");
const ASSET = /\.(js|mjs|css|png|svg|webp|ico|woff2|webmanifest|json|html)$/;

/** Does Pages have this path? /name is served from name.html, and / from index.html. */
function served(p) {
  const f = decodeURIComponent(p).replace(/^\//, "");
  if (f === "") return true;
  return files.includes(f) && ASSET.test(f) || files.includes(f + ".html");
}
/** Local references in one file, resolved against its own place in the site. */
function refs(f) {
  const s = read(f), found = [];
  const add = (r) => { if (r && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(r) && !/['"+<>${}]/.test(r)) found.push(new URL(r, "https://x/" + f).pathname); };
  const each = (re) => { for (const m of s.matchAll(re)) add(m[1].trim()); };
  if (f.endsWith(".html")) { each(/<script\b[^>]*?\bsrc="([^"]+)"/g); each(/<link\b[^>]*?\bhref="([^"]+)"/g); each(/<img\b[^>]*?\bsrc="([^"]+)"/g); each(/<a\b[^>]*?\bhref="([^"]+)"/g); }
  if (/\.(html|css)$/.test(f)) { each(/url\(["']?([^"')]+)["']?\)/g); each(/@import\s+["']([^"']+)["']/g); }
  if (/\.(html|js)$/.test(f)) { each(/\.src\s*=\s*"(\/[^"]+\.js)(?:\?[^"]*)?"/g); each(/^\s*(?:import|export)\b[^'"]*from\s*["'](\.[^"']+)["']/gm); each(/\bimport\(\s*["'](\.[^"']+)["']/g); }
  return [...new Set(found)].filter((p) => !p.startsWith("/api/") && !p.startsWith("/c/"));
}

test("every local file a built page, style or script asks for is in the build", () => {
  const missing = [];
  let n = 0;
  for (const f of files.filter((x) => /\.(html|css|js)$/.test(x) && x !== "_worker.js")) for (const p of refs(f)) { n++; if (!served(p)) missing.push(f + " asks for " + p); }
  assert.ok(n > 100, "the reader finds the references (" + n + ")");
  // Three adapters in the copied folder import server modules and run only on the server. Nothing else may be missing,
  // and none of them may be reached from a page.
  const reached = new Set(files.filter((f) => f.endsWith(".html")));
  for (const f of reached) for (const p of refs(f)) { const g = p.replace(/^\//, ""); if (files.includes(g) && /\.(html|css|js)$/.test(g)) reached.add(g); }
  const SERVER_ONLY = ["wardsynq/adapters/wardsynq-rules-stewardmd.js", "wardsynq/adapters/wardsynq-sccm-adapter.js", "wardsynq/adapters/wardsynq-sms-channel.js"];
  assert.ok(reached.has("ward.js") && reached.has("smd-identity-scanner.js"));
  assert.deepEqual(SERVER_ONLY.filter((f) => reached.has(f)), [], "a page reaches a server-only adapter");
  assert.deepEqual(missing.filter((m) => !SERVER_ONLY.some((f) => m.startsWith(f + " "))), []);
  // The reader itself: it sees the files that were missing before, and says no to one that is not there.
  assert.ok(refs("opd.html").includes("/smd-identity-scanner.js") && refs("opd.html").includes("/logo.png"));
  assert.equal(served("/not-there.js"), false);
});

test("/privacy, /terms and /support are the published pages, and the address offered for patient links is the portal", () => {
  for (const f of ["privacy.html", "terms.html", "support.html"]) assert.equal(read(f), readFileSync(path.join(REPO, f), "utf8"), f);
  assert.equal(read("wardsynq/site/portal.html"), read("portal.html"));
  assert.ok(readFileSync(path.join(REPO, "wardsynq/site/pages/engage.js"), "utf8").includes('"/wardsynq/site/portal.html"'), "Admin still offers that address");
});

test("the output holds no worker source twice, no test and no server file", () => {
  assert.ok(files.includes("_worker.js") && !files.includes("wardsynq/site/_worker.js"));
  assert.deepEqual(files.filter((f) => /\.test\.|^functions\/|^test\//.test(f)), []);
});

/** The Cache-Control a path ends up with, by Cloudflare's rules: every matching block applies in order, and
 *  "! Header" drops what earlier blocks set. */
function cacheControl(p) {
  let cur = null, vals = [];
  for (const line of read("_headers").split("\n")) {
    if (/^\S/.test(line)) { cur = new RegExp("^" + line.trim().split("*").map((x) => x.replace(/[.\\/+?]/g, "\\$&")).join(".*") + "$"); continue; }
    if (!cur || !cur.test(p)) continue;
    if (/^\s+! Cache-Control$/.test(line)) vals = [];
    const m = /^\s+Cache-Control: (.+)$/.exec(line); if (m) vals.push(m[1]);
  }
  return vals.join(", ");
}

test("caching: pages and data are never kept, scripts and styles are kept but checked every time, none is long-cached", () => {
  for (const p of ["/", "/index.html", "/portal", "/opd", "/privacy", "/build.json", "/data/interaction-rules.json", "/some/unknown/page"]) assert.equal(cacheControl(p), "no-store", p);
  for (const p of ["/ward.js", "/wardsynq/site/shell.js", "/wardsynq/site/i18n/hi.js", "/ward.css", "/wardsynq/ui/wardsynq-sw.js"]) assert.equal(cacheControl(p), "no-cache", p);
  assert.equal(cacheControl("/assets/fonts/inter-variable.woff2"), "public, max-age=604800");
});

test("build.json names every script and style with its real hash, and no commit", () => {
  const s = JSON.parse(read("build.json"));
  assert.deepEqual(Object.keys(s).sort(), ["build", "builtAt", "files", "site"]);
  const want = files.filter((f) => /\.(js|css)$/.test(f) && f !== "_worker.js").map((f) => "/" + f).sort();
  assert.deepEqual(Object.keys(s.files), want);
  assert.equal(s.files["/ward.js"], sha(readFileSync(path.join(REPO, "ward.js"))));
});

test("the deploy check: same, different, cannot tell", async () => {
  const s = JSON.stringify({ builtAt: "2026-12-28T00:00:00Z", build: "b", files: { "/a.js": sha("A"), "/hidden.js": sha("H") } });
  const net = (map) => async (u) => { const x = new URL(u), v = map[x.origin + x.pathname]; if (v === undefined) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } }); if (v === "throw") throw new Error("down"); return new Response(v, { headers: { "content-type": /^</.test(v) ? "text/html" : "text/javascript" } }); };
  const run = (map, h) => check({ get: net(map), localHash: h || (() => sha("H")) });
  const base = { "https://wardsynq.com/build.json": s, "https://stewardmd.in/a.js": "A" };
  let r = await run(base);
  assert.deepEqual([r.code, r.checkout], [0, ["/hidden.js"]]);
  r = await run({ ...base, "https://stewardmd.in/a.js": "newer" });
  assert.deepEqual([r.code, r.different], [1, ["/a.js"]]);
  r = await run(base, () => sha("other"));
  assert.deepEqual([r.code, r.different], [1, ["/hidden.js"]]);
  r = await run({ ...base, "https://stewardmd.in/a.js": "throw" });
  assert.deepEqual([r.code, r.unreachable], [2, ["/a.js"]], "a site that did not answer is never called the same");
  assert.equal((await run({ "https://wardsynq.com/build.json": "<!doctype html>" })).code, 2, "the sign-in page is not a stamp");
});

/* --deploy: where Wrangler is started, and which config it would find there. Run from inside dist-wardsynq/ it found the
 * repo's wrangler.toml, and the wardsynq project got StewardMD's databases and storage (seen 2027-01-02). */
const CONFIGS = ["wrangler.json", "wrangler.jsonc", "wrangler.toml", ".wrangler/deploy/config.json"];
function deploy(tmpDir, npxExit = 0) {
  const bin = mkdtempSync(path.join(tmp, "bin-")), log = path.join(bin, "log.json");
  // Records what Wrangler would see: its folder, its arguments, and every config from there up to the root.
  writeFileSync(path.join(bin, "npx"), `#!${process.execPath}
const fs = require("fs"), path = require("path"), found = [];
for (let d = process.cwd(); ; d = path.dirname(d)) { for (const f of ${JSON.stringify(CONFIGS)}) if (fs.existsSync(path.join(d, f))) found.push(path.join(d, f)); if (d === path.dirname(d)) break; }
const own = path.join(process.cwd(), "wrangler.json");
fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2), found, config: fs.existsSync(own) ? JSON.parse(fs.readFileSync(own, "utf8")) : null, site: fs.existsSync("site") ? fs.readdirSync("site") : [] }));
process.exit(${npxExit});
`, { mode: 0o755 });
  const r = spawnSync("bash", [path.join(tmp, "scripts/build-wardsynq-site.sh"), "--deploy"], { encoding: "utf8", env: { ...process.env, TMPDIR: tmpDir, PATH: bin + path.delimiter + process.env.PATH } });
  return { ...r, call: existsSync(log) ? JSON.parse(readFileSync(log, "utf8")) : null };
}

test("--deploy publishes from a folder outside the repo, where the only config is the site's own and has no bindings", () => {
  const away = mkdtempSync(path.join(tmpdir(), "wsq-pub-"));
  try {
    const { status, call, stderr } = deploy(away);
    assert.equal(status, 0, stderr);
    assert.ok(!call.cwd.startsWith(realpathSync(tmp) + path.sep), "not under the repo: " + call.cwd);
    assert.deepEqual(call.found, [path.join(call.cwd, "wrangler.json")], "StewardMD's config is not reachable");
    assert.deepEqual(Object.keys(call.config).sort(), ["compatibility_date", "name", "pages_build_output_dir"], "a binding here would be linked to the project");
    assert.equal(call.config.name, "wardsynq");
    const a = call.args.join(" ");
    assert.match(a, /wrangler pages deploy site --project-name wardsynq --branch main/);
    assert.ok(call.site.includes("index.html") && call.site.includes("_worker.js") && call.site.includes("_headers"));
    assert.ok(!call.site.some((f) => f.startsWith("wrangler")), "a config inside the site would be a public page");
    assert.deepEqual(readdirSync(away), [], "the publish folder is removed");
    assert.ok(existsSync(path.join(OUT, "index.html")), "dist-wardsynq/ is still there");
  } finally { rmSync(away, { recursive: true, force: true }); }
});

test("--deploy stops before publishing when another Wrangler config sits above the publish folder", () => {
  for (const f of CONFIGS) {
    const away = mkdtempSync(path.join(tmpdir(), "wsq-pub-")), inner = path.join(away, "a/b");
    try {
      mkdirSync(inner, { recursive: true }); mkdirSync(path.dirname(path.join(away, f)), { recursive: true }); writeFileSync(path.join(away, f), "");
      const { status, call, stderr } = deploy(inner);
      assert.notEqual(status, 0, f); assert.equal(call, null, f + ": Wrangler is never started");
      assert.match(stderr, /NOT PUBLISHED/); assert.ok(stderr.includes(f));
      assert.deepEqual(readdirSync(inner), []);
    } finally { rmSync(away, { recursive: true, force: true }); }
  }
});

test("--deploy fails, and cleans up, when Wrangler fails", () => {
  const away = mkdtempSync(path.join(tmpdir(), "wsq-pub-"));
  try {
    const { status, stdout } = deploy(away, 3);
    assert.equal(status, 3); assert.doesNotMatch(stdout, /Now run/);
    assert.deepEqual(readdirSync(away), []);
  } finally { rmSync(away, { recursive: true, force: true }); }
});
