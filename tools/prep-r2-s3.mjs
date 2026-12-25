import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
async function sha256Hex(data) { return hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data)); }
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(msg));
}
function amzNow() { return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
function encodeSegment(s) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
async function signV4({ method, host, path, query = "", headers, payloadHash, amzDate, region, service, accessKeyId, secretAccessKey }) {
  const date = amzDate.slice(0, 8);
  const all = { ...(headers || {}), host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
  const names = Object.keys(all).map((n) => n.toLowerCase()).sort();
  const lower = {}; for (const [k, v] of Object.entries(all)) lower[k.toLowerCase()] = String(v).trim();
  const canonicalHeaders = names.map((n) => n + ":" + lower[n] + "\n").join("");
  const signedHeaders = names.join(";");
  const canonicalRequest = [method, path, query, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
  let key = await hmac("AWS4" + secretAccessKey, date);
  key = await hmac(key, region); key = await hmac(key, service); key = await hmac(key, "aws4_request");
  const signature = hex(await hmac(key, stringToSign));
  return { ...all, authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` };
}

export function getR2Config() {
  const envFile = path.join(os.homedir(), ".stewardmd-secrets/r2-s3.env");
  if (!fs.existsSync(envFile)) return null;
  const env = {};
  for (const l of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = /^\s*(?:export\s+)?([A-Za-z0-9_]+)=["']?(.*?)["']?\s*$/.exec(l);
    if (m) env[m[1]] = m[2];
  }
  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) return null;
  return {
    endpoint: process.env.SMD_R2_ENDPOINT || "https://5476a757e49205bd1cce40b144eb59a9.r2.cloudflarestorage.com",   // override: tests only
    bucket: "stewardmd-offline",
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY
  };
}

export async function putR2Object(key, filePathOrBytes, contentType, cacheControl) {
  const cfg = getR2Config();
  if (!cfg) throw new Error("No R2 S3 credentials found");
  const bytes = typeof filePathOrBytes === "string" ? fs.readFileSync(filePathOrBytes) : filePathOrBytes;
  const base = new URL(cfg.endpoint);
  const path = "/" + [cfg.bucket, ...key.split("/")].map(encodeSegment).join("/");
  const payloadHash = await sha256Hex(bytes);
  const extra = { "content-type": contentType || "application/json" };
  if (cacheControl) extra["cache-control"] = cacheControl;
  const headers = await signV4({
    method: "PUT", host: base.host, path, headers: extra,
    payloadHash, amzDate: amzNow(), region: "auto", service: "s3",
    accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey
  });
  delete headers.host;
  const res = await fetch(base.origin + path, { method: "PUT", headers, body: bytes });
  if (!res.ok) throw new Error(`R2 PUT ${key} failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
}

/* S3 GET helper (signed). key "" with a query lists the bucket. */
async function s3Get(cfg, key, params, fetchFn) {
  const base = new URL(cfg.endpoint);
  const p = "/" + [cfg.bucket, ...(key ? key.split("/") : [])].map(encodeSegment).join("/");
  const query = Object.keys(params || {}).sort().map((k) => encodeSegment(k) + "=" + encodeSegment(params[k])).join("&");
  const payloadHash = await sha256Hex("");
  const headers = await signV4({ method: "GET", host: base.host, path: p, query, headers: {}, payloadHash, amzDate: amzNow(), region: "auto", service: "s3", accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey });
  delete headers.host;
  return (fetchFn || fetch)(base.origin + p + (query ? "?" + query : ""), { method: "GET", headers });
}
const xmlAll = (xml, tag) => [...String(xml).matchAll(new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">", "g"))].map((m) => m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
/* listR2(prefix) -> [{ key, size }] for every object under prefix (ListObjectsV2, paged). */
export async function listR2(prefix, opts = {}) {
  const cfg = opts.cfg || getR2Config();
  if (!cfg) throw new Error("No R2 S3 credentials found");
  const out = [];
  let token = "";
  for (;;) {
    const params = { "list-type": "2", prefix, "max-keys": "1000" };
    if (token) params["continuation-token"] = token;
    const res = await s3Get(cfg, "", params, opts.fetch);
    const xml = await res.text();
    if (!res.ok) throw new Error(`R2 LIST ${prefix} failed (${res.status}): ${xml.slice(0, 200)}`);
    const keys = xmlAll(xml, "Key"), sizes = xmlAll(xml, "Size");
    keys.forEach((k, i) => out.push({ key: k, size: Number(sizes[i]) || 0 }));
    const next = xmlAll(xml, "NextContinuationToken")[0];
    if (!/<IsTruncated>true<\/IsTruncated>/.test(xml) || !next) return out;
    token = next;
  }
}
/* getR2Object(key) -> Buffer, or null on 404. */
export async function getR2Object(key, opts = {}) {
  const cfg = opts.cfg || getR2Config();
  if (!cfg) throw new Error("No R2 S3 credentials found");
  const res = await s3Get(cfg, key, null, opts.fetch);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 GET ${key} failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}
/* putR2File(key, file, contentType): any size. Files over one part go up in parts, each with its own retries, so a slow or
 * dropping home connection resends 16 MB and not the whole file (the OTA zip is about 365 MB, and one long PUT is cut by
 * fetch after 5 minutes). Nothing appears at `key` until the last step, so a stopped upload never leaves a broken file. */
export async function putR2File(key, file, contentType, opts = {}) {
  const PART = opts.partSize || 16 * 1024 * 1024;
  const size = fs.statSync(file).size;
  if (size <= PART) return putR2Object(key, file, contentType);
  const cfg = getR2Config();
  if (!cfg) throw new Error("No R2 S3 credentials found");
  const base = new URL(cfg.endpoint);
  const p = "/" + [cfg.bucket, ...key.split("/")].map(encodeSegment).join("/");
  const call = async (method, params, body, extra) => {
    const query = Object.keys(params).sort().map((k) => encodeSegment(k) + "=" + encodeSegment(String(params[k]))).join("&");
    const payloadHash = await sha256Hex(body || "");
    for (let t = 1; ; t++) {
      let why;
      try {
        const headers = await signV4({ method, host: base.host, path: p, query, headers: extra || {}, payloadHash, amzDate: amzNow(), region: "auto", service: "s3", accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey });
        delete headers.host;
        const res = await fetch(base.origin + p + "?" + query, { method, headers, body: body || undefined });
        const text = await res.text();
        if (res.ok && !/<Error>/.test(text)) return { res, text };
        why = `HTTP ${res.status} ${text.slice(0, 200)}`;
        if (res.status < 500 && res.status !== 429 && res.status !== 408 && !res.ok) t = 99;   // refused: a retry cannot help
      } catch (e) { why = String((e && e.cause && e.cause.code) || (e && e.message) || e); }
      if (t >= 6) throw new Error(`R2 ${method} ${key} failed: ${why}`);
      await new Promise((r) => setTimeout(r, opts.retryMs || 2000 * t));
    }
  };
  const uploadId = xmlAll((await call("POST", { uploads: "" }, null, { "content-type": contentType || "application/octet-stream" })).text, "UploadId")[0];
  if (!uploadId) throw new Error(`R2 upload of ${key} did not start`);
  const count = Math.ceil(size / PART), etags = new Array(count);
  const fd = fs.openSync(file, "r");
  try {
    let next = 0, done = 0;
    await Promise.all(Array.from({ length: Math.min(4, count) }, async () => {
      while (next < count) {
        const i = next++, buf = Buffer.alloc(Math.min(PART, size - i * PART));
        fs.readSync(fd, buf, 0, buf.length, i * PART);
        const { res } = await call("PUT", { partNumber: i + 1, uploadId }, buf);
        etags[i] = res.headers.get("etag");
        if (opts.onPart) opts.onPart(++done, count);
      }
    }));
    const xml = "<CompleteMultipartUpload>" + etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e}</ETag></Part>`).join("") + "</CompleteMultipartUpload>";
    await call("POST", { uploadId }, xml, { "content-type": "application/xml" });
  } catch (e) {
    await call("DELETE", { uploadId }).catch(() => {});   // no half upload left behind to pay storage for
    throw e;
  } finally { fs.closeSync(fd); }
}
