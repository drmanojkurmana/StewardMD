/* native-binary-fetch.test.mjs — the DOI -> PDF fetch on the phone.
 *
 * Two CapacitorHttp rules the papercard's Get PDF depends on:
 *  1. http.rs: iOS CapacitorUrlRequest.setRequestBody only sets an HTTP body when the request has a
 *     Content-Type header. A POST without one goes out empty -> the server answers 400 invalid_body
 *     ("Invalid PDF payload"). So fetchPdfBinary must send Content-Type: application/json.
 *  2. The server answers application/pdf. CapacitorHttp's default responseType ("text") UTF-8 decodes
 *     the bytes and corrupts the file, so the request asks for responseType arraybuffer (base64 on
 *     iOS/Android) and nativeApiFetch must hand the Response the decoded bytes.
 *
 * Run: node --test test/native-binary-fetch.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BRIDGE = fs.readFileSync(path.join(ROOT, "native-bridge.js"), "utf8");
const PAPERCARD = fs.readFileSync(path.join(ROOT, "research-screen-papercard.js"), "utf8");

/* Evaluate the real bridge helpers + nativeApiFetch with a fake CapacitorHttp. */
function loadBridge(response) {
  const src = BRIDGE.slice(BRIDGE.indexOf("function capHttp()"), BRIDGE.indexOf('if (typeof window.fetch === "function") {'));
  const calls = [];
  const Http = {
    request(opts) {
      calls.push(opts);
      return Promise.resolve(typeof response === "function" ? response(opts) : response);
    },
  };
  const window = { Capacitor: { getPlatform: () => "ios", Plugins: { CapacitorHttp: Http } } };
  const ctx = vm.createContext({ window, Response, Uint8Array, atob, btoa, Promise, JSON, String, Object, Math, setTimeout, clearTimeout });
  vm.runInContext(src + "\nthis.__nativeApiFetch = nativeApiFetch;", ctx);
  return { nativeApiFetch: ctx.__nativeApiFetch, calls };
}

const PDF_BYTES = Buffer.concat([Buffer.from("%PDF-1.4\nbinary", "latin1"), Buffer.from([0x00, 0xff]), Buffer.from("bytes", "latin1")]);
const B64 = PDF_BYTES.toString("base64");

test("a JSON POST body is handed to CapacitorHttp as an object (and carries the app header)", async () => {
  const { nativeApiFetch, calls } = loadBridge({ status: 200, headers: { "content-type": "application/json" }, data: { ok: true } });
  await nativeApiFetch("https://stewardmd.in/api/research/v1/projects/p1/papers/fetch-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/pdf" },
    body: JSON.stringify({ doi: "10.1016/j.asoc.2023.111154" }),
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].data, { doi: "10.1016/j.asoc.2023.111154" }, "Content-Type json -> data parsed to an object");
  assert.equal(calls[0].headers["X-SMD-App"], "smdapp_ddc578ad04b399a332e53e04706433d96803e91c2d373b7d");
  assert.equal(calls[0].responseType, undefined, "default stays text");
});

test("without a Content-Type the body stays a string (the iOS bridge then sends nothing)", async () => {
  const { nativeApiFetch, calls } = loadBridge({ status: 200, headers: {}, data: "" });
  await nativeApiFetch("https://stewardmd.in/api/research/x", {
    method: "POST",
    headers: { Accept: "application/pdf" },
    body: JSON.stringify({ doi: "10.1/x" }),
  });
  assert.equal(typeof calls[0].data, "string");
  assert.equal(calls[0].headers["Content-Type"], undefined, "no Content-Type was sent -> iOS drops the body");
});

test("responseType arraybuffer: the base64 body becomes the real bytes", async () => {
  const { nativeApiFetch, calls } = loadBridge({ status: 200, headers: { "content-type": "application/pdf", "x-rmd-source": "cache" }, data: B64 });
  const res = await nativeApiFetch("https://stewardmd.in/api/research/v1/projects/p1/papers/fetch-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/pdf" },
    body: JSON.stringify({ doi: "10.1016/j.asoc.2023.111154" }),
    responseType: "arraybuffer",
  });
  assert.equal(calls[0].responseType, "arraybuffer", "asked CapacitorHttp for base64 bytes, not text");
  assert.equal(res.headers.get("x-rmd-source"), "cache");
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.ok(Buffer.from(bytes).equals(PDF_BYTES), "the bytes must round-trip exactly");
});

test("arraybuffer + a JSON error still surfaces the server error (status + json body)", async () => {
  const { nativeApiFetch } = loadBridge({ status: 404, headers: { "content-type": "application/json" }, data: { error: { code: "no_pdf", message: "No PDF found for this DOI yet." } } });
  const res = await nativeApiFetch("https://stewardmd.in/api/research/v1/projects/p1/papers/fetch-pdf", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", responseType: "arraybuffer",
  });
  assert.equal(res.status, 404);
  const body = JSON.parse(await res.text());
  assert.equal(body.error.code, "no_pdf");
});

test("arraybuffer + a plain-text error page falls back to text instead of throwing", async () => {
  const { nativeApiFetch } = loadBridge({ status: 502, headers: { "content-type": "text/plain" }, data: "Bad gateway" });
  const res = await nativeApiFetch("https://stewardmd.in/api/x", { method: "POST", headers: {}, body: "{}", responseType: "arraybuffer" });
  assert.equal(res.status, 502);
  assert.equal(await res.text(), "Bad gateway");
});

test("readTimeout is passed through to CapacitorHttp", async () => {
  const { nativeApiFetch, calls } = loadBridge({ status: 200, headers: {}, data: "" });
  await nativeApiFetch("https://stewardmd.in/api/x", { method: "POST", headers: {}, body: "{}", readTimeout: 120000 });
  assert.equal(calls[0].readTimeout, 120000);
});

test("the papercard sends Content-Type: application/json and asks for a binary response", () => {
  const fn = PAPERCARD.slice(PAPERCARD.indexOf("function fetchPdfBinary"), PAPERCARD.indexOf("function saveBlob"));
  assert.match(fn, /"Content-Type": "application\/json"/, "CapacitorHttp iOS drops a body with no Content-Type");
  assert.match(fn, /responseType: "arraybuffer"/, "ask for base64 bytes, not a UTF-8 decoded PDF");
  assert.match(fn, /"Accept": "application\/pdf"/);
  assert.match(fn, /papers\/fetch-pdf/);
  assert.match(fn, /x-rmd-filename|filename: fn/);
});

test("the papercard saves through SMD.p2.saveFile (the share sheet) when it exists", () => {
  const fn = PAPERCARD.slice(PAPERCARD.indexOf("function saveBlob"), PAPERCARD.indexOf("SMD.paperCard = {"));
  assert.match(fn, /SMD\.p2\.saveFile\(/);
});
