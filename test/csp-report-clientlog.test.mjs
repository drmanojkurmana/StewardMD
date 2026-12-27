/* test/csp-report-clientlog.test.mjs — CSP Report-Only monitoring wired to /api/clientlog.
 * The enforced CSP is unchanged (unsafe-inline/unsafe-eval stay until the inline scripts and
 * new Function loaders are gone); the Report-Only line mirrors it minus 'unsafe-eval' and
 * posts violations to the existing clientlog, where they land as deduped warn rows.
 * node --test test/csp-report-clientlog.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cspReportToClientLog, CLIENTLOG_KEY } from "../functions/_clientlog.js";
import { onRequestPost } from "../functions/api/clientlog.js";

const headers = readFileSync(new URL("../_headers", import.meta.url), "utf8");
const lineFor = (name) => headers.split("\n").find((l) => l.trim().startsWith(name + ":"));

test("_headers: enforced CSP unchanged, Report-Only drops unsafe-eval and reports to clientlog", () => {
  const enforced = lineFor("Content-Security-Policy");
  const reportOnly = lineFor("Content-Security-Policy-Report-Only");
  assert.ok(enforced && reportOnly);
  // No behaviour change for the app: the enforced policy still allows inline + eval.
  assert.match(enforced, /'unsafe-inline'/);
  assert.match(enforced, /'unsafe-eval'/);
  // The monitoring policy is the enforced script-src minus eval, plus wasm-unsafe-eval
  // so WASM instantiation does not drown the eval signal.
  assert.doesNotMatch(reportOnly, /'unsafe-eval'/);
  assert.match(reportOnly, /'wasm-unsafe-eval'/);
  assert.match(reportOnly, /'unsafe-inline'/);
  const origins = (line) => line.split("script-src ")[1].split(";")[0].split(" ")
    .filter((s) => s && !["'unsafe-eval'", "'wasm-unsafe-eval'"].includes(s)).sort();
  assert.deepEqual(origins(reportOnly), origins(enforced));
  assert.match(reportOnly, /report-uri \/api\/clientlog/);
  assert.match(reportOnly, /report-to csp/);
  assert.match(lineFor("Reporting-Endpoints"), /csp="\/api\/clientlog"/);
});

test("adapter: legacy csp-report eval violation becomes a scrubbed warn row", () => {
  const [rec] = cspReportToClientLog({
    "csp-report": {
      "effective-directive": "script-src",
      "blocked-uri": "eval",
      "document-uri": "https://stewardmd.in/research/abcdef123456?token=secret",
      "source-file": "https://stewardmd.in/prep-motion.js?v=1",
      "line-number": 42,
    },
  });
  assert.equal(rec.level, "warn");
  assert.equal(rec.message, "csp_violation:script-src:eval");
  assert.equal(rec.stack, "https://stewardmd.in/prep-motion.js:42");
  assert.equal(rec.platform, "web-csp");
});

test("adapter: Reporting API shape, extension noise normalised, batch capped at 5", () => {
  const ext = cspReportToClientLog([{
    type: "csp-violation",
    body: { effectiveDirective: "script-src", blockedURL: "chrome-extension://abc123/inject.js", documentURL: "https://stewardmd.in/" },
  }]);
  assert.equal(ext[0].message, "csp_violation:script-src:chrome-extension:");
  const batch = cspReportToClientLog(Array.from({ length: 9 }, () => ({
    type: "csp-violation",
    body: { effectiveDirective: "script-src", blockedURL: "https://evil.example/x.js?y=1" },
  })));
  assert.equal(batch.length, 5);
  assert.equal(batch[0].message, "csp_violation:script-src:https://evil.example/x.js");
  assert.deepEqual(cspReportToClientLog({ level: "error", message: "boom" }), []);
  assert.deepEqual(cspReportToClientLog(null), []);
});

function mockEnv() {
  const kv = new Map();
  return {
    kv,
    env: { MAIK_KV: {
      get: async (k) => (kv.has(k) ? kv.get(k) : null),
      put: async (k, v) => { kv.set(k, String(v)); },
    } },
  };
}

test("handler: CSP report is stored deduped and scrubbed; normal clientlog still works", async () => {
  const { kv, env } = mockEnv();
  const cspPost = () => onRequestPost({
    request: new Request("https://stewardmd.in/api/clientlog", {
      method: "POST",
      headers: { "Content-Type": "application/csp-report" },
      body: JSON.stringify({ "csp-report": {
        "effective-directive": "script-src",
        "blocked-uri": "eval",
        "document-uri": "https://stewardmd.in/research/abcdef123456?token=secret",
        "source-file": "https://stewardmd.in/otos-labs.js",
        "line-number": 7,
      } }),
    }),
    env,
  });
  assert.equal((await cspPost()).status, 200);
  assert.equal((await cspPost()).status, 200);
  let ring = JSON.parse(kv.get(CLIENTLOG_KEY) || "[]");
  assert.equal(ring.length, 1, "identical violations dedupe into one counted row");
  assert.equal(ring[0].count, 2);
  assert.equal(ring[0].message, "csp_violation:script-src:eval");
  assert.ok(!JSON.stringify(ring).includes("secret"), "query string / token never stored");

  const crash = await onRequestPost({
    request: new Request("https://stewardmd.in/api/clientlog", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level: "error", message: "boom", url: "https://stewardmd.in/" }),
    }),
    env,
  });
  assert.equal(crash.status, 200);
  ring = JSON.parse(kv.get(CLIENTLOG_KEY) || "[]");
  assert.equal(ring[0].message, "boom");
  assert.equal(ring.length, 2);
});
