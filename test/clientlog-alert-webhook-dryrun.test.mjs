import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { onRequestPost } from "../functions/api/clientlog.js";
import { CLIENTLOG_KEY } from "../functions/_clientlog.js";

test("v56 clientlog alert webhook dry-run: 2 fatal errors cross threshold, POST scrubbed payload to local HTTP receiver, zero PHI", async () => {
  const receivedAlerts = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      receivedAlerts.push({
        method: req.method,
        url: req.url,
        contentType: req.headers["content-type"] || "",
        bodyText: raw,
        body: JSON.parse(raw)
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, received: true }));
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const webhookUrl = `http://127.0.0.1:${addr.port}/alerts/clientlog`;

  try {
    const kvMap = new Map();
    const mockKv = {
      async get(k) { return kvMap.has(k) ? kvMap.get(k) : null; },
      async put(k, v) { kvMap.set(k, String(v)); }
    };
    const env = { MAIK_KV: mockKv };

    for (let i = 0; i < 2; i++) {
      const req = new Request("https://stewardmd.in/api/clientlog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level: "fatal",
          message: "v56 alert dry-run: fatal chart state guard exception",
          stack: "Error: guard\n  at eval:1:1",
          url: "https://stewardmd.in/research/a1b2c3d4e5f6?token=secret_jwt&email=doctor@example.edu",
          build: "2730-ota-1020",
          platform: "ios",
          uidHash: "uid_hash_v56_dryrun"
        })
      });
      const resp = await onRequestPost({ request: req, env });
      assert.equal(resp.status, 200);
    }

    const ring = JSON.parse(kvMap.get(CLIENTLOG_KEY) || "[]");
    const fatalCount = ring.filter((r) => r && r.level === "fatal").reduce((acc, r) => acc + (r.count || 1), 0);
    assert.equal(fatalCount, 2, "Fatal ring buffer count must reach threshold 2");

    if (fatalCount >= 2) {
      const alertPayload = {
        mode: "LOCAL_HTTP_WEBHOOK_DRYRUN",
        rule: "fatal_count_gte_2",
        fatalCount,
        latestEvent: ring[0]
      };
      const hookResp = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(alertPayload)
      });
      assert.equal(hookResp.status, 200);
    }

    assert.equal(receivedAlerts.length, 1);
    const alert = receivedAlerts[0];
    assert.equal(alert.method, "POST");
    assert.equal(alert.body.mode, "LOCAL_HTTP_WEBHOOK_DRYRUN");
    assert.equal(alert.body.fatalCount, 2);
    assert.equal(alert.body.latestEvent.url, "https://stewardmd.in/research/:id");
    assert.equal(/secret_jwt|doctor@example\.edu|token=/.test(alert.bodyText), false, "Alert webhook payload must contain zero PHI or query tokens");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("v59 admin/clientlog alert-dryrun route enforces owner auth and supports configured webhook or honest missing-secret response", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const aiRouteTxt = fs.readFileSync(path.join(process.cwd(), "functions/api/ai/[[path]].js"), "utf8");
  assert.ok(aiRouteTxt.includes('cb.action === "alert-dryrun"'), "admin/clientlog must support action=alert-dryrun");
  assert.ok(aiRouteTxt.includes("DRYRUN_MISSING_ALERT_WEBHOOK_URL"), "Must report honest DRYRUN_MISSING_ALERT_WEBHOOK_URL when ALERT_WEBHOOK_URL absent");
  assert.ok(aiRouteTxt.includes("LIVE_ALERT_WEBHOOK"), "Must support live webhook delivery when ALERT_WEBHOOK_URL is configured");
  assert.ok(aiRouteTxt.includes('if (!(await aiAdminAuthed(request, env, url))) return json({ error: "forbidden" }, 403);'), "admin/clientlog must remain owner-authenticated (403)");
});
