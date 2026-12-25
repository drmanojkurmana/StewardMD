/* test/ota-mac.test.mjs: phone updates from the owner's Mac (scripts/ota-mac.sh) without GitHub Actions.
 * Runs the real ota-stage / ota-publish / ota-mac-status scripts in direct R2 mode against a fake S3 server. The checks
 * that matter: staging never touches the live channel; the wrong commit is never published; and a failed read of the live
 * channel stops the publish instead of restarting the version count at 1. */
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const store = new Map(), uploads = new Map(), seen = [];
let broken = () => 0, server, home, env;
const A = "a".repeat(40), B = "b".repeat(40);

before(async () => {
  server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c)).on("end", () => {
      const body = Buffer.concat(chunks), u = new URL(req.url, "http://x"), key = decodeURIComponent(u.pathname).replace("/stewardmd-offline/", "");
      seen.push(req.method + " " + key + (u.searchParams.has("partNumber") ? " part" : ""));
      const send = (code, text = "", h = {}) => { res.writeHead(code, h); res.end(text); };
      const code = broken(req, key, u); if (code) return send(code, "<Error/>");
      if (!/^AWS4-HMAC-SHA256 Credential=fake-id\//.test(req.headers.authorization || "")) return send(403);
      if (createHash("sha256").update(body).digest("hex") !== req.headers["x-amz-content-sha256"]) return send(400);
      const id = u.searchParams.get("uploadId");
      if (req.method === "GET") return store.has(key) ? send(200, store.get(key)) : send(404);
      if (req.method === "POST" && u.searchParams.has("uploads")) { const n = "u" + uploads.size; uploads.set(n, []); return send(200, `<UploadId>${n}</UploadId>`); }
      if (req.method === "PUT" && id) { uploads.get(id)[u.searchParams.get("partNumber") - 1] = body; return send(200, "", { etag: `"${body.length}"` }); }
      if (req.method === "POST" && id) { store.set(key, Buffer.concat(uploads.get(id))); return send(200, "<CompleteMultipartUploadResult/>"); }
      if (req.method === "PUT") { store.set(key, body); return send(200); }
      send(req.method === "DELETE" ? 204 : 405);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  home = fs.mkdtempSync(path.join(os.tmpdir(), "ota-mac-"));
  fs.mkdirSync(path.join(home, ".stewardmd-secrets"));
  fs.writeFileSync(path.join(home, ".stewardmd-secrets/r2-s3.env"), "R2_ACCESS_KEY_ID=fake-id\nR2_SECRET_ACCESS_KEY=fake-secret\n");
  fs.mkdirSync(path.join(home, "www/kb"), { recursive: true });
  fs.writeFileSync(path.join(home, "www/index.html"), "<p>hello</p>");
  fs.writeFileSync(path.join(home, "www/kb/a.json"), "{}");
  env = { PATH: process.env.PATH, HOME: home, USER: "tester", SMD_R2_ENDPOINT: `http://127.0.0.1:${server.address().port}`, NO_PROXY: "127.0.0.1" };
});
after(() => { server.close(); fs.rmSync(home, { recursive: true, force: true }); });
beforeEach(() => {
  store.clear(); seen.length = 0; broken = () => 0;
  store.set("ota/channels/stable.json", JSON.stringify({ version: 41, commit: A, manifestKey: `ota/manifests/${A}.json`, minNativeBuild: 3, publishedAt: "x" }));
  store.set("ota/history.json", JSON.stringify([{ version: 41 }]));
});

const run = (script, ...args) => new Promise((res) => execFile(process.execPath, [path.join(ROOT, "scripts", script), ...args], { env }, (e, out, err) => res({ code: e ? e.code : 0, out: out + err })));
const json = (k) => JSON.parse(store.get(k).toString());
const stage = () => run("ota-stage.mjs", "--www", path.join(home, "www"), "--commit", B, "--message", "m");

test("staging uploads the files, the zip and the candidate, and leaves the live channel alone", async () => {
  const live = store.get("ota/channels/stable.json");
  const r = await stage();
  assert.equal(r.code, 0, r.out);
  assert.equal(json("ota/candidate.json").commit, B);
  const m = json(`ota/manifests/${B}.json`);
  assert.deepEqual(m.files.map((f) => f.path).sort(), ["index.html", "kb/a.json"]);
  for (const h of [...m.files.map((f) => f.hash), m.zipHash]) assert.equal(createHash("sha256").update(store.get("ota/files/" + h)).digest("hex"), h);
  assert.equal(store.get("ota/channels/stable.json"), live);
  assert.ok(!seen.some((s) => /^PUT ota\/(channels|history)/.test(s)));
});

test("a second staging run uploads nothing that is already there", async () => {
  await stage(); seen.length = 0;
  assert.equal((await stage()).code, 0);
  for (const f of json(`ota/manifests/${B}.json`).files) assert.ok(!seen.includes("PUT ota/files/" + f.hash));
});

test("staging stops when the list of uploaded files cannot be read, and names no new candidate", async () => {
  broken = (req, key) => (req.method === "GET" && key === "ota/known-hashes.json" ? 500 : 0);
  assert.notEqual((await stage()).code, 0);
  assert.ok(!store.has("ota/candidate.json"));
});

test("publish raises the version by one, keeps the native floor and writes the history", async () => {
  await stage();
  const r = await run("ota-publish.mjs", "--expect", B.slice(0, 9));
  assert.equal(r.code, 0, r.out);
  const c = json("ota/channels/stable.json");
  assert.equal(c.version, 42); assert.equal(c.commit, B); assert.equal(c.minNativeBuild, 3);
  assert.deepEqual(json("ota/history.json").map((h) => h.version), [42, 41]);
});

test("publish refuses another commit than the staged one, and an empty one", async () => {
  await stage();
  for (const bad of [[A], [""], []]) assert.notEqual((await run("ota-publish.mjs", "--expect", ...bad)).code, 0);
  assert.equal((await run("ota-mac-status.mjs", "--expect", A)).code, 1);
  assert.equal(json("ota/channels/stable.json").version, 41);
});

test("publish writes nothing when the live channel or the history cannot be read, or the channel is gone", async () => {
  await stage();
  const before = store.get("ota/channels/stable.json");
  for (const k of ["ota/channels/stable.json", "ota/history.json"]) {
    broken = (req, key) => (req.method === "GET" && key === k ? 500 : 0);
    assert.notEqual((await run("ota-publish.mjs", "--expect", B)).code, 0);
    assert.equal(store.get("ota/channels/stable.json"), before);
  }
  broken = () => 0; store.delete("ota/channels/stable.json");
  assert.notEqual((await run("ota-publish.mjs", "--expect", B)).code, 0);
  assert.ok(!store.has("ota/channels/stable.json"));
});

test("a big file goes up in parts, a dropped part is sent again, and the bytes match", async () => {
  Object.assign(process.env, { HOME: home, SMD_R2_ENDPOINT: env.SMD_R2_ENDPOINT });
  const { putR2File } = await import("../tools/prep-r2-s3.mjs");
  const f = path.join(home, "big.bin"), bytes = Buffer.from(Array.from({ length: 2500 }, (_, i) => i % 251));
  fs.writeFileSync(f, bytes);
  let drops = 2;
  broken = (req, key, u) => (u.searchParams.get("partNumber") === "2" && drops-- > 0 ? 503 : 0);
  await putR2File("ota/files/big", f, "application/zip", { partSize: 1000, retryMs: 1 });
  assert.ok(bytes.equals(store.get("ota/files/big")));
  assert.equal(seen.filter((s) => s.endsWith("part")).length, 5);
  broken = (req, key, u) => (u.searchParams.has("partNumber") ? 403 : 0);
  await assert.rejects(putR2File("ota/files/big2", f, "application/zip", { partSize: 1000, retryMs: 1 }), /403/);
  assert.ok(!store.has("ota/files/big2") && seen.includes("DELETE ota/files/big2"));
});

test("GitHub's own run is unchanged: with CLOUDFLARE_API_TOKEN set the scripts use wrangler, never the direct keys", async () => {
  const bin = path.join(home, "bin"); fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "wrangler"), `#!/bin/sh\necho "$@" >> ${home}/wrangler.log\ncase "$3" in get) exit 1;; esac\n`, { mode: 0o755 });
  const r = await new Promise((res) => execFile(process.execPath, [path.join(ROOT, "scripts/ota-stage.mjs"), "--www", path.join(home, "www"), "--commit", B],
    { env: { ...env, PATH: bin + ":" + env.PATH, CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a" } }, (e, out, err) => res({ code: e ? e.code : 0, out: out + err })));
  assert.equal(r.code, 0, r.out);
  assert.equal(seen.length, 0);
  assert.match(fs.readFileSync(path.join(home, "wrangler.log"), "utf8"), /put stewardmd-offline\/ota\/candidate\.json/);
});
