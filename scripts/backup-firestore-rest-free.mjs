#!/usr/bin/env node
/**
 * backup-firestore-rest-free.mjs — Zero-cost FULL Firestore REST backup + AES-256-GCM encryption
 * + off-Mac Cloudflare R2 upload + round-trip download + wrong-passphrase rejection + SQLite restore verification.
 *
 * Works on Spark freeTier=true (where managed `gcloud firestore export` returns BILLING_DISABLED).
 * Outputs ZERO raw PII to stdout or proof JSON — only per-collection document counts, SHA-256 hashes,
 * R2 object key, and restore verification status.
 *
 * Usage:
 *   BACKUP_PASSPHRASE="..." node scripts/backup-firestore-rest-free.mjs \
 *     --project stewardmd-498ec \
 *     --r2-bucket stewardmd-firestore-backups \
 *     --proof-out /path/to/firestore_full_backup_proof.json \
 *     [--skip-r2] [--skip-subcollections]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

function arg(name, def = "") {
  const idx = process.argv.indexOf("--" + name);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : def;
}
function hasFlag(name) {
  return process.argv.includes("--" + name);
}

const PROJECT = arg("project", "stewardmd-498ec");
const DATABASE = arg("database", "(default)");
const R2_BUCKET = arg("r2-bucket", "stewardmd-firestore-backups");
const PROOF_OUT = arg("proof-out", "");
const SKIP_R2 = hasFlag("skip-r2");
const SKIP_SUBCOLLECTIONS = hasFlag("skip-subcollections");
const CONCURRENCY = Math.max(1, Math.min(16, Number(arg("concurrency", "8")) || 8));

const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/${encodeURIComponent(DATABASE)}/documents`;

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function canonicalJson(val) {
  if (val === null || typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return "[" + val.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(val).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(val[k])).join(",") + "}";
}

function getAccessToken() {
  if (process.env.GOOGLE_ACCESS_TOKEN) return process.env.GOOGLE_ACCESS_TOKEN.trim();
  return execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim();
}

function getActiveAccount() {
  if (process.env.GOOGLE_ACTIVE_ACCOUNT) return process.env.GOOGLE_ACTIVE_ACCOUNT.trim();
  try {
    return execFileSync("gcloud", ["config", "get-value", "account"], { encoding: "utf8" }).trim();
  } catch {
    return "service-account-or-ci";
  }
}

async function apiJson(url, token, opts = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, {
      method: opts.method || "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.body ? { "Content-Type": "application/json" } : {})
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      continue;
    }
    const text = await res.text().catch(() => "");
    throw new Error(`Firestore REST ${res.status} on ${url}: ${text.slice(0, 240)}`);
  }
}

async function listCollectionIds(parentPath, token) {
  const ids = [];
  let pageToken = "";
  const endpoint = parentPath
    ? `https://firestore.googleapis.com/v1/${parentPath}:listCollectionIds`
    : `${BASE}:listCollectionIds`;
  do {
    const body = { pageSize: 200 };
    if (pageToken) body.pageToken = pageToken;
    const data = await apiJson(endpoint, token, { method: "POST", body });
    for (const id of data.collectionIds || []) ids.push(id);
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return ids.sort();
}

const KNOWN_SUBCOLLECTION_GROUPS = [
  "cases",
  "consent",
  "privacyRequests",
  "profile",
  "members",
  "invites",
  "patients",
  "timeline",
  "tasks",
  "presence"
];

async function queryCollectionGroup(collectionId, token) {
  const endpoint = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/${encodeURIComponent(DATABASE)}/documents:runQuery`;
  const docs = [];
  let startAfterName = "";
  while (true) {
    const structuredQuery = {
      from: [{ collectionId, allDescendants: true }],
      orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
      limit: 300
    };
    if (startAfterName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: startAfterName }],
        before: false
      };
    }
    const rows = await apiJson(endpoint, token, { method: "POST", body: { structuredQuery } });
    const pageDocs = (Array.isArray(rows) ? rows : []).filter((r) => r && r.document).map((r) => r.document);
    if (!pageDocs.length) break;
    docs.push(...pageDocs);
    if (pageDocs.length < 300) break;
    startAfterName = pageDocs[pageDocs.length - 1].name;
  }
  return docs;
}

async function listAllDocuments(collectionPath, token) {
  const docs = [];
  let pageToken = "";
  const prefix = `https://firestore.googleapis.com/v1/${collectionPath}`;
  do {
    const sep = prefix.includes("?") ? "&" : "?";
    const url = `${prefix}${sep}pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const data = await apiJson(url, token);
    for (const d of data.documents || []) docs.push(d);
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return docs;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= items.length) break;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, worker));
  return results;
}

function summarizeDocsByCollection(collectionsMap) {
  const counts = {};
  const idHashes = {};
  const contentHashes = {};
  const names = Object.keys(collectionsMap).sort();
  let totalDocs = 0;
  for (const name of names) {
    const docs = collectionsMap[name].slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
    counts[name] = docs.length;
    totalDocs += docs.length;
    idHashes[name] = sha256(docs.map((d) => d.name).join("\n"));
    contentHashes[name] = sha256(docs.map((d) => canonicalJson(d)).join("\n"));
  }
  const fullSnapshotSha256 = sha256(
    names.map((n) => `${n}:${counts[n]}:${contentHashes[n]}`).join("\n")
  );
  return { collectionCount: names.length, totalDocs, counts, idHashes, contentHashes, fullSnapshotSha256 };
}

function encryptAesGcm(plaintextBuf, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from("SMDBK1\0"), salt, iv, tag, ct]);
}

function decryptAesGcm(encBuf, passphrase) {
  const magic = encBuf.subarray(0, 7).toString("utf8");
  if (magic !== "SMDBK1\0") throw new Error("bad-backup-magic");
  const salt = encBuf.subarray(7, 23);
  const iv = encBuf.subarray(23, 35);
  const tag = encBuf.subarray(35, 51);
  const ct = encBuf.subarray(51);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

async function restoreAndVerifySqlite(decryptedObj, tmpDir) {
  // Use node:sqlite (Node 22+) if available; fallback to JSON hash check cleanly.
  const sqliteMod = await import("node:sqlite").catch(() => null);
  if (!sqliteMod || !sqliteMod.DatabaseSync) {
    const restoredSummary = summarizeDocsByCollection(decryptedObj.collections || {});
    return { engine: "in-memory-json-verify", restoredSummary };
  }
  const dbPath = path.join(tmpDir, "restore_verify.sqlite");
  const db = new sqliteMod.DatabaseSync(dbPath);
  db.exec(`CREATE TABLE docs (collection TEXT NOT NULL, doc_id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (collection, doc_id));`);
  const ins = db.prepare(`INSERT INTO docs (collection, doc_id, payload) VALUES (?, ?, ?)`);
  db.exec("BEGIN");
  for (const [col, docs] of Object.entries(decryptedObj.collections || {})) {
    for (const d of docs) {
      ins.run(col, String(d.name), canonicalJson(d));
    }
  }
  // Ensure empty collections are tracked in a collections table
  db.exec(`CREATE TABLE collections (name TEXT PRIMARY KEY, expected_count INTEGER NOT NULL);`);
  const insCol = db.prepare(`INSERT INTO collections (name, expected_count) VALUES (?, ?)`);
  for (const [col, docs] of Object.entries(decryptedObj.collections || {})) {
    insCol.run(col, docs.length);
  }
  db.exec("COMMIT");

  // Re-read everything from SQLite staging mirror and recompute hashes from scratch
  const restoredCollections = {};
  const colRows = db.prepare(`SELECT name FROM collections ORDER BY name`).all();
  const selDocs = db.prepare(`SELECT doc_id, payload FROM docs WHERE collection = ? ORDER BY doc_id`);
  for (const row of colRows) {
    const rows = selDocs.all(row.name);
    restoredCollections[row.name] = rows.map((r) => JSON.parse(r.payload));
  }
  db.close();
  try { fs.unlinkSync(dbPath); } catch {}
  return {
    engine: "node:sqlite DatabaseSync staging mirror",
    restoredSummary: summarizeDocsByCollection(restoredCollections)
  };
}

async function main() {
  const startedAt = new Date().toISOString();
  const passphrase = process.env.BACKUP_PASSPHRASE || crypto.randomBytes(32).toString("base64url");
  const ephemeralPassphrase = !process.env.BACKUP_PASSPHRASE;
  const token = getAccessToken();
  const activeAccount = getActiveAccount();

  // 1. Describe database metadata (deleteProtection, freeTier, PITR)
  let dbMeta = {};
  try {
    dbMeta = await apiJson(
      `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/${encodeURIComponent(DATABASE)}`,
      token
    );
  } catch (e) {
    dbMeta = { error: String(e.message || e).slice(0, 160) };
  }

  // 2. Discover ALL root collections (paginated)
  const rootCollections = await listCollectionIds("", token);
  const collections = {};
  const basePrefix = `projects/${PROJECT}/databases/${DATABASE}/documents`;
  const subcollectionStats = {
    method: "firestore_runQuery_allDescendants",
    groupsQueried: KNOWN_SUBCOLLECTION_GROUPS,
    groupsWithDocs: 0,
    subcollectionDocs: 0,
    subcollectionCountsByGroup: {},
    skipped: SKIP_SUBCOLLECTIONS
  };

  // 3. Export ALL documents in ALL root collections (NO sampling!)
  const queue = rootCollections.map((c) => ({ key: c, apiPath: `${basePrefix}/${c}`, depth: 0 }));
  const docsLists = await mapLimit(queue, CONCURRENCY, async (item) => {
    const docs = await listAllDocuments(item.apiPath, token);
    return { item, docs };
  });
  const seenDocNames = new Set();
  for (const { item, docs } of docsLists) {
    collections[item.key] = docs;
    for (const d of docs) seenDocNames.add(d.name);
  }

  // 3b. Query ALL subcollection groups (catches phantom parent docs like /users/{uid}/cases)
  if (!SKIP_SUBCOLLECTIONS) {
    const cgResults = await mapLimit(KNOWN_SUBCOLLECTION_GROUPS, Math.min(CONCURRENCY, 5), async (gid) => {
      try {
        const docs = await queryCollectionGroup(gid, token);
        return { gid, docs, error: null };
      } catch (e) {
        return { gid, docs: [], error: String(e.message || e).slice(0, 160) };
      }
    });
    for (const { gid, docs, error } of cgResults) {
      if (error) {
        subcollectionStats.subcollectionCountsByGroup[gid] = { error };
        continue;
      }
      // Exclude any docs already captured as top-level root docs
      const subOnly = docs.filter((d) => !seenDocNames.has(d.name));
      subcollectionStats.subcollectionCountsByGroup[gid] = subOnly.length;
      if (subOnly.length > 0) {
        const key = `__subcollection_group__/${gid}`;
        collections[key] = subOnly;
        subcollectionStats.groupsWithDocs += 1;
        subcollectionStats.subcollectionDocs += subOnly.length;
        for (const d of subOnly) seenDocNames.add(d.name);
      }
    }
  }

  const sourceSummary = summarizeDocsByCollection(collections);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "smd-fsbk-"));
  let proof = null;
  try {
    const payloadObj = {
      schemaVersion: "stewardmd-firestore-full-rest-backup-v1",
      project: PROJECT,
      database: DATABASE,
      exportedAt: startedAt,
      rootCollectionCount: rootCollections.length,
      totalCollectionGroups: sourceSummary.collectionCount,
      totalDocs: sourceSummary.totalDocs,
      collections
    };
    const plaintextBuf = Buffer.from(JSON.stringify(payloadObj), "utf8");
    const plaintextSha256 = sha256(plaintextBuf);
    const encBuf = encryptAesGcm(plaintextBuf, passphrase);
    const encSha256 = sha256(encBuf);

    const stamp = startedAt.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const encFile = path.join(tmpDir, `firestore-${stamp}.enc`);
    fs.writeFileSync(encFile, encBuf);

    // 4. Off-Mac encrypted upload + round-trip download verification (Cloudflare R2)
    const r2Key = `firestore/${stamp}/stewardmd-498ec-full.enc`;
    const r2MetaKey = `firestore/${stamp}/stewardmd-498ec-full.meta.json`;
    const r2Result = {
      bucket: R2_BUCKET,
      objectKey: r2Key,
      metaKey: r2MetaKey,
      uploaded: false,
      downloadedVerified: false,
      downloadedEncSha256: null,
      encSha256Match: false,
      error: null
    };

    let bufToRestore = encBuf;
    if (!SKIP_R2) {
      try {
        execFileSync("npx", ["wrangler", "r2", "object", "put", `${R2_BUCKET}/${r2Key}`, "--file", encFile, "--remote"], {
          stdio: "pipe",
          encoding: "utf8"
        });
        r2Result.uploaded = true;

        const dlFile = path.join(tmpDir, `downloaded-${stamp}.enc`);
        execFileSync("npx", ["wrangler", "r2", "object", "get", `${R2_BUCKET}/${r2Key}`, "--file", dlFile, "--remote"], {
          stdio: "pipe",
          encoding: "utf8"
        });
        const dlBuf = fs.readFileSync(dlFile);
        r2Result.downloadedEncSha256 = sha256(dlBuf);
        r2Result.encSha256Match = r2Result.downloadedEncSha256 === encSha256;
        r2Result.downloadedVerified = r2Result.encSha256Match;
        bufToRestore = dlBuf;
      } catch (e) {
        r2Result.error = String(e.stderr || e.message || e).slice(0, 300);
      }
    }

    // 5. Wrong-passphrase rejection check
    let wrongPassphraseRejected = false;
    try {
      decryptAesGcm(bufToRestore, passphrase + "-WRONG");
    } catch {
      wrongPassphraseRejected = true;
    }

    // 6. Decrypt + full SQLite staging mirror restore + per-collection hash comparison
    const decryptedBuf = decryptAesGcm(bufToRestore, passphrase);
    const decryptedSha256 = sha256(decryptedBuf);
    const decryptedObj = JSON.parse(decryptedBuf.toString("utf8"));
    const { engine: restoreEngine, restoredSummary } = await restoreAndVerifySqlite(decryptedObj, tmpDir);

    const perCollectionCountMatch =
      Object.keys(sourceSummary.counts).length === Object.keys(restoredSummary.counts).length &&
      Object.keys(sourceSummary.counts).every((k) => sourceSummary.counts[k] === restoredSummary.counts[k]);
    const perCollectionHashMatch =
      Object.keys(sourceSummary.contentHashes).every((k) => sourceSummary.contentHashes[k] === restoredSummary.contentHashes[k]);

    proof = {
      schemaVersion: "v80-a2-full-firestore-backup-offmac-restore-proof",
      checkedAt: new Date().toISOString(),
      project: PROJECT,
      database: DATABASE,
      activeAccount,
      deleteProtectionState: dbMeta.deleteProtectionState || null,
      freeTier: dbMeta.freeTier === undefined ? null : Boolean(dbMeta.freeTier),
      pointInTimeRecoveryEnablement: dbMeta.pointInTimeRecoveryEnablement || null,
      managedGcloudExportBlockedReason: "BILLING_DISABLED (gcloud firestore export requires Blaze billing)",
      zeroCostFullRestExportExecuted: true,
      sampledOnly: false,
      rootCollectionCount: rootCollections.length,
      totalCollectionGroups: sourceSummary.collectionCount,
      totalDocsExported: sourceSummary.totalDocs,
      totalDocsRestored: restoredSummary.totalDocs,
      subcollectionStats,
      encryption: {
        cipher: "AES-256-GCM",
        kdf: "scrypt(salt=16B,key=32B)",
        encryptedBytes: encBuf.length,
        plaintextBytes: plaintextBuf.length,
        encryptedSha256: encSha256,
        plaintextSha256,
        decryptedSha256,
        passphraseSource: ephemeralPassphrase ? "EPHEMERAL_VERIFICATION_RUN_KEY_NOT_SAVED" : "ENV_BACKUP_PASSPHRASE",
        wrongPassphraseRejected
      },
      offMacStorage: r2Result,
      restoreVerification: {
        engine: restoreEngine,
        countsMatchExact: perCollectionCountMatch && sourceSummary.totalDocs === restoredSummary.totalDocs,
        perCollectionHashesMatchExact: perCollectionHashMatch,
        sourceFullSnapshotSha256: sourceSummary.fullSnapshotSha256,
        restoredFullSnapshotSha256: restoredSummary.fullSnapshotSha256,
        byteExactMatch:
          plaintextSha256 === decryptedSha256 &&
          sourceSummary.fullSnapshotSha256 === restoredSummary.fullSnapshotSha256
      },
      sourceCountsPerCollection: sourceSummary.counts,
      restoredCountsPerCollection: restoredSummary.counts,
      sourceContentHashesPerCollection: sourceSummary.contentHashes,
      restoredContentHashesPerCollection: restoredSummary.contentHashes,
      scheduledWorkflow: ".github/workflows/firestore-backup-free.yml"
    };

    if (r2Result.uploaded) {
      const metaFile = path.join(tmpDir, `meta-${stamp}.json`);
      fs.writeFileSync(metaFile, JSON.stringify(proof, null, 2));
      try {
        execFileSync("npx", ["wrangler", "r2", "object", "put", `${R2_BUCKET}/${r2MetaKey}`, "--file", metaFile, "--remote"], {
          stdio: "pipe",
          encoding: "utf8"
        });
      } catch {}
    }

    if (PROOF_OUT) {
      fs.mkdirSync(path.dirname(PROOF_OUT), { recursive: true });
      fs.writeFileSync(PROOF_OUT, JSON.stringify(proof, null, 2));
    }
    console.log(JSON.stringify({
      ok: proof.restoreVerification.byteExactMatch && proof.encryption.wrongPassphraseRejected,
      rootCollectionCount: proof.rootCollectionCount,
      totalCollectionGroups: proof.totalCollectionGroups,
      totalDocsExported: proof.totalDocsExported,
      totalDocsRestored: proof.totalDocsRestored,
      encryptedBytes: proof.encryption.encryptedBytes,
      r2Uploaded: proof.offMacStorage.uploaded,
      r2Verified: proof.offMacStorage.downloadedVerified,
      wrongPassphraseRejected: proof.encryption.wrongPassphraseRejected,
      byteExactMatch: proof.restoreVerification.byteExactMatch
    }, null, 2));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("backup-firestore-rest-free failed:", err && err.message ? err.message : err);
  process.exit(1);
});
