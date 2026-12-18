import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { onRequestGet, onRequestPost } from "../functions/api/clientlog.js";
import { CLIENTLOG_KEY } from "../functions/_clientlog.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("v54 Firestore rules guard: zero open public write rules, strict owner uid isolation, catch-all deny", () => {
  const rules = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
  assert.equal(/allow\s+(?:read,\s*)?write\s*:\s*if\s+true\b/.test(rules), false, "No open public write rules permitted");
  assert.match(rules, /match \/users\/\{userId\}\/cases\/\{caseId\}[\s\S]*?allow read, write: if request\.auth != null && request\.auth\.uid == userId;/);
  assert.match(rules, /match \/users\/\{userId\}\/consent\/\{doc\}[\s\S]*?allow read, write: if request\.auth != null && request\.auth\.uid == userId;/);
  assert.match(rules, /match \/entitlements\/\{uid\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test("v54 clientlog endpoint: synthetic crash report scrubbed, stored in KV ring buffer, and threshold-alertable", async () => {
  const kvMap = new Map();
  const mockKv = {
    async get(k) { return kvMap.has(k) ? kvMap.get(k) : null; },
    async put(k, v) { kvMap.set(k, String(v)); },
  };
  const env = { MAIK_KV: mockKv };

  const getRes = await onRequestGet();
  assert.equal(getRes.status, 200);
  assert.deepEqual(await getRes.json(), { ok: true, endpoint: "clientlog" });

  for (let i = 0; i < 2; i++) {
    const postReq = new Request("https://stewardmd.in/api/clientlog", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        level: "fatal",
        message: "Synthetic v54 watchdog probe: uncaught state error",
        stack: "Error: probe\n  at eval:1:1",
        url: "https://stewardmd.in/research/abcdef123456?token=secret_phi",
        build: "2727-ota-1016",
        platform: "ios",
        uidHash: "hash_uid_redacted_01",
      }),
    });
    const res = await onRequestPost({ request: postReq, env });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  }

  const stored = JSON.parse(kvMap.get(CLIENTLOG_KEY) || "[]");
  assert.equal(stored.length, 1, "Identical crash signature must dedup into ring buffer entry");
  assert.equal(stored[0].count, 2);
  assert.equal(stored[0].level, "fatal");
  assert.equal(stored[0].url, "https://stewardmd.in/research/:id", "Query string and hex ID must be scrubbed");
});
